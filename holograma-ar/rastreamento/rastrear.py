"""Rastreamento quadro a quadro: posição, escala, rotação e perspectiva -> movimento.json

uso: python3 rastreamento/rastrear.py trabalho/quadros [--config config/cena.json]
Gera: trabalho/mascara/*.png (oclusão), trabalho/fundo.png, public/movimento.json
"""
import argparse, glob, json, os
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import cv2
import numpy as np
from scipy.signal import savgol_filter

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
L, A = 1080, 1920
cv2.setNumThreads(1)


# ---------- máscara de oclusão ----------
def fundo_limpo(arqs, intervalos):
    idx = [i for a, b in intervalos for i in range(a, b + 1) if i <= len(arqs)]
    return np.median(np.stack([cv2.imread(arqs[i - 1]) for i in idx]), 0).astype(np.uint8)


def _mascara(t):
    arq, fundo, saida, (lo, hi) = t
    im = cv2.imread(arq).astype(np.float32)
    bg = cv2.imread(fundo).astype(np.float32)
    dif = cv2.GaussianBlur(im - bg, (0, 0), 1.6)
    croma = cv2.GaussianBlur((im[..., 2] - im[..., 1]) - (bg[..., 2] - bg[..., 1]), (0, 0), 2.2)
    croma *= np.clip((cv2.GaussianBlur(bg, (0, 0), 4).mean(2) - 45) / 40, 0, 1)  # no escuro o croma é só ruído
    d = np.sqrt((dif ** 2).sum(2) + (3.2 * croma) ** 2)  # pele tem brilho parecido com a parede, mas é mais vermelha
    a = np.clip((d - lo) / (hi - lo), 0, 1)
    solido = (a > .5).astype(np.uint8)
    solido = cv2.morphologyEx(solido, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    # descarta ilhas pequenas (ruído) e fecha furos internos (pele parecida com o fundo)
    n, rot, est, _ = cv2.connectedComponentsWithStats(solido)
    bom = np.isin(rot, [k for k in range(1, n) if est[k, 4] > 2500]).astype(np.uint8)
    inv = 1 - bom
    n, rot, est, _ = cv2.connectedComponentsWithStats(inv)
    furos = np.isin(rot, [k for k in range(1, n) if est[k, 4] < 1500]).astype(np.uint8)
    bom |= furos
    perto = cv2.dilate(bom, np.ones((25, 25), np.uint8))  # preserva a borda borrada
    fecha = cv2.morphologyEx(bom, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
    dentro = cv2.erode(fecha, np.ones((5, 5), np.uint8))
    a = np.maximum(a * perto, dentro)
    cv2.imwrite(os.path.join(saida, os.path.basename(arq)), (cv2.GaussianBlur(a, (0, 0), 1) * 255).astype(np.uint8))


# ---------- movimento ----------
GAMA = (np.power(np.arange(256) / 255., .6) * 255).astype(np.uint8)


def _cinza(arq):
    """Abre sombras e reduz o ruído de ISO alto antes do fluxo óptico."""
    return cv2.LUT(cv2.GaussianBlur(cv2.imread(arq, 0), (0, 0), 1.8), GAMA)


def silhueta(m, mesa):
    """Centro, ponta e inclinação da mão: os 260 px mais à esquerda da silhueta."""
    s = (m[:mesa - 12] > 128)
    s[:, :25] = False
    col = s.sum(0)
    xs = np.where(col > 12)[0]
    if len(xs) < 40:
        return None
    x0 = int(xs[0])
    if x0 > 780:  # mão praticamente fora de quadro
        return None
    ys, xx = np.where(s[:, x0:x0 + 260])
    if len(ys) < 6000:
        return None
    c = np.cov(np.stack([xx, ys]))
    ang = .5 * np.degrees(np.arctan2(2 * c[0, 1], c[0, 0] - c[1, 1]))
    ponta = ys[xx < 45]
    return dict(x0=x0, cx=float(xx.mean() + x0), cy=float(ys.mean()), area=len(ys),
                ponta_y=float(np.median(ponta)), topo=float(np.percentile(ys, 5)), ang=float(ang))


def fluxo(a, b, masc):
    """Homografia entre quadros vizinhos: LK piramidal + verificação ida-volta + RANSAC."""
    p = cv2.goodFeaturesToTrack(a, 400, .01, 7, mask=masc)
    if p is None or len(p) < 12:
        return None, None, 0
    k = dict(winSize=(31, 31), maxLevel=4)
    q, s1, _ = cv2.calcOpticalFlowPyrLK(a, b, p, None, **k)
    r, s2, _ = cv2.calcOpticalFlowPyrLK(b, a, q, None, **k)
    ok = (s1.ravel() == 1) & (s2.ravel() == 1) & (np.linalg.norm((p - r).reshape(-1, 2), axis=1) < 1.2)
    p, q = p[ok].reshape(-1, 2), q[ok].reshape(-1, 2)
    if len(p) < 10:
        return None, None, 0
    S, i1 = cv2.estimateAffinePartial2D(p, q, method=cv2.RANSAC, ransacReprojThreshold=4)
    H, _ = cv2.findHomography(p, q, cv2.RANSAC, 4)
    return S, H, float(i1.mean()) if i1 is not None else 0


def pose_quad(quad, lado):
    """Perspectiva: orientação 3D do plano a partir dos 4 cantos (PnP)."""
    w, h = lado
    obj = np.float32([[-w/2, -h/2, 0], [w/2, -h/2, 0], [w/2, h/2, 0], [-w/2, h/2, 0]])
    f = 1.4 * A / 2
    K = np.float32([[f, 0, L/2], [0, f, A/2], [0, 0, 1]])
    ok, r, _ = cv2.solvePnP(obj, np.float32(quad), K, None, flags=cv2.SOLVEPNP_IPPE)
    if not ok:
        return 0, 0, 0
    R, _ = cv2.Rodrigues(r)
    return tuple(float(v) for v in cv2.RQDecomp3x3(R)[0])


def rastrear_plano(cinzas, quad, ref):
    """Objeto plano: registro SIFT direto contra a referência, refinado por LK. Sem deriva."""
    sift = cv2.SIFT_create(1500)
    m = np.zeros_like(cinzas[0]); cv2.fillConvexPoly(m, np.int32(quad), 255)
    k0, d0 = sift.detectAndCompute(cinzas[ref], m)
    p0 = cv2.goodFeaturesToTrack(cinzas[ref], 500, .005, 5, mask=m)
    n = len(cinzas); Hs = [None] * n; conf = np.zeros(n); Hs[ref] = np.eye(3); conf[ref] = 1

    def passo(i, Hant):
        cand = [Hant] if Hant is not None else []
        k, d = sift.detectAndCompute(cinzas[i], None)
        if d is not None and d0 is not None and len(d) > 8:
            par = [a for a, b in (x for x in cv2.BFMatcher().knnMatch(d0, d, k=2) if len(x) == 2) if a.distance < .72 * b.distance]
            if len(par) >= 10:
                H, inl = cv2.findHomography(np.float32([k0[x.queryIdx].pt for x in par]), np.float32([k[x.trainIdx].pt for x in par]), cv2.RANSAC, 3)
                if H is not None and inl.sum() >= 10:
                    cand.append(H)
        melhor = (None, 0)
        for H in cand:  # refina: compara a referência deformada com o quadro atual
            ref_w = cv2.warpPerspective(cinzas[ref], H, (cinzas[i].shape[1], cinzas[i].shape[0]))
            pw = cv2.perspectiveTransform(p0, H).astype(np.float32)
            q, s, _ = cv2.calcOpticalFlowPyrLK(ref_w, cinzas[i], pw, None, winSize=(21, 21), maxLevel=3)
            r, s2, _ = cv2.calcOpticalFlowPyrLK(cinzas[i], ref_w, q, None, winSize=(21, 21), maxLevel=3)
            ok = (s.ravel() == 1) & (s2.ravel() == 1) & (np.linalg.norm((pw - r).reshape(-1, 2), axis=1) < 1)
            if ok.sum() < 10: continue
            Hf, inl = cv2.findHomography(p0[ok], q[ok], cv2.RANSAC, 2)
            c = 0 if Hf is None else inl.sum() / len(p0)
            if c > melhor[1]: melhor = (Hf, float(c))
        return melhor
    for seq in (range(ref + 1, n), range(ref - 1, -1, -1)):
        H = np.eye(3)
        for i in seq:
            Hn, c = passo(i, H)
            if Hn is not None and c > .08: Hs[i], conf[i], H = Hn, c, Hn
    quads = [None if H is None else cv2.perspectiveTransform(np.float32(quad).reshape(-1, 1, 2), H).reshape(-1, 2) for H in Hs]
    return quads, conf


def suavizar(v, vis, janela, ordem):
    """Savitzky-Golay por trecho visível: remove tremor sem atrasar o movimento."""
    v = np.array(v, float); i = 0
    while i < len(v):
        if not vis[i]: i += 1; continue
        j = i
        while j < len(v) and vis[j]: j += 1
        w = min(janela, (j - i) - (1 - (j - i) % 2))
        if w > ordem + 1: v[i:j] = savgol_filter(v[i:j], w, ordem, mode="nearest")
        i = j
    return v


def corrigir(canais, itens):
    for c in itens:
        i, raio = c["quadro"] - 1, c.get("raio", 6)
        k = np.arange(len(canais["x"]))
        w = np.clip(1 - np.abs(k - i) / (raio + 1), 0, 1); w = w * w * (3 - 2 * w)
        for ch in ("x", "y", "escala", "rotacao"):
            if ch in c: canais[ch] = canais[ch] + w * (c[ch] - canais[ch][i])


def principal():
    ap = argparse.ArgumentParser()
    ap.add_argument("quadros"); ap.add_argument("--config", default=f"{RAIZ}/config/cena.json")
    ap.add_argument("--correcoes", default=f"{RAIZ}/config/correcoes.json")
    ap.add_argument("--trabalho", default=f"{RAIZ}/trabalho"); ap.add_argument("--saida", default=f"{RAIZ}/public/movimento.json")
    ap.add_argument("--reusar-mascara", action="store_true")
    o = ap.parse_args(); cfg = json.load(open(o.config))
    arqs = sorted(glob.glob(o.quadros + "/*.png")); n = len(arqs)
    pm = o.trabalho + "/mascara"; os.makedirs(pm, exist_ok=True); fundo = o.trabalho + "/fundo.png"
    if not o.reusar_mascara:
        cv2.imwrite(fundo, fundo_limpo(arqs, cfg["quadros_sem_mao"]))
        with ProcessPoolExecutor(4) as e:
            list(e.map(_mascara, [(a, fundo, pm, cfg["limiar_mascara"]) for a in arqs], chunksize=8))
    with ThreadPoolExecutor(4) as e:
        masc = list(e.map(lambda a: cv2.imread(f"{pm}/{os.path.basename(a)}", 0), arqs))
        cinzas = list(e.map(_cinza, arqs))
    mesa = cfg["linha_mesa_y"]; quad0 = np.float32(cfg["quad_referencia"]); ref = cfg["quadro_referencia"] - 1
    lado = (np.linalg.norm(quad0[1] - quad0[0]), np.linalg.norm(quad0[3] - quad0[0]))
    sil = [None] * n

    if cfg["modo"] == "plano":
        quads, conf = rastrear_plano(cinzas, quad0, ref)
        vis = np.array([q is not None for q in quads])
        ult = quad0
        for i in range(n): ult = quads[i] = quads[i] if vis[i] else ult
        quads = np.array(quads)
    else:
        sil = [silhueta(m, mesa) for m in masc]
        vis = np.array([s is not None for s in sil]); conf = np.zeros(n)
        b = cfg["suavizacao"]["peso_silhueta"]; quads = np.zeros((n, 4, 2), np.float32); q = None
        cx0, cy0 = quad0.mean(0); base = quad0 - [cx0, cy0]
        for i in range(n):
            if not vis[i]: q = None; quads[i] = quads[i - 1] if i else quad0; continue
            s = sil[i]; alvo = np.float32([s["cx"], s["cy"]])
            if q is None: q = base + alvo; conf[i] = .5
            else:
                roi = np.zeros_like(masc[i]); y0 = max(0, int(s["topo"]) - 60)
                roi[y0:mesa - 12, max(0, sil[i-1]["x0"]):sil[i-1]["x0"] + 420] = 255
                S, H, c = fluxo(cinzas[i-1], cinzas[i], cv2.bitwise_and(roi, (masc[i-1] > 128).astype(np.uint8) * 255))
                ant = q.copy()
                if S is not None and c > .35:
                    q = cv2.transform(q.reshape(-1, 1, 2), S).reshape(-1, 2)
                    if H is not None:  # perspectiva: só a parte não rígida, limitada
                        qh = cv2.perspectiveTransform(ant.reshape(-1, 1, 2).astype(np.float32), H).reshape(-1, 2)
                        q = q + np.clip(qh - q, -3, 3) * .35
                    conf[i] = c
                # correção de deriva: a silhueta não acumula erro
                d = alvo - q.mean(0); g = b if conf[i] > 0 else .8
                if np.linalg.norm(d) > 70: g = max(g, .5)
                q = q + d * g
                forma = q - q.mean(0); q = q.mean(0) + forma * .94 + base * .06
            quads[i] = q
    # canais
    c = quads.mean(1); v = quads[:, 1] - quads[:, 0]
    canais = dict(x=c[:, 0], y=c[:, 1], escala=np.linalg.norm(v, axis=1) / lado[0], rotacao=np.degrees(np.arctan2(v[:, 1], v[:, 0])))
    pose = np.array([pose_quad(q, lado) for q in quads])
    canais["inclinacao_x"], canais["inclinacao_y"] = pose[:, 0], pose[:, 1]
    if cfg["modo"] == "mao":  # lateral da mão = ponto de projeção
        canais["lateral_x"] = np.array([s["x0"] if s else np.nan for s in sil], float)
        canais["lateral_y"] = np.array([s["ponta_y"] if s else np.nan for s in sil], float)
    else:
        e = (quads[:, 0] + quads[:, 3]) / 2; canais["lateral_x"], canais["lateral_y"] = e[:, 0], e[:, 1]
    for ch in ("lateral_x", "lateral_y"):
        w = canais[ch]; ok = ~np.isnan(w); canais[ch] = np.interp(np.arange(n), np.where(ok)[0], w[ok])
    bruto = {k: v.copy() for k, v in canais.items()}
    sv = cfg["suavizacao"]; canais = {k: suavizar(v, vis, sv["janela"], sv["ordem"]) for k, v in canais.items()}
    x0, y0 = canais["x"].copy(), canais["y"].copy()
    corrigir(canais, json.load(open(o.correcoes))["correcoes"])
    canais["lateral_x"] += canais["x"] - x0; canais["lateral_y"] += canais["y"] - y0
    # toques: dedo cobrindo a parede logo acima da borda da mesa
    za, zb = cfg["zona_toque_x"]
    ocup = np.array([(m[mesa-14:mesa-6, za:zb] > 150).mean(0).__gt__(.6).sum() for m in masc])
    vel = np.hypot(np.gradient(canais["x"]), np.gradient(canais["y"])) * cfg["fps"]; vel[~vis] = 0
    contato = (ocup > 14) & vis & (vel < 1400); toques = []; xa = None
    for i in range(1, n):
        if not contato[i]: xa = None; continue
        x = za + float(np.median(np.where((masc[i][mesa-14:mesa-6, za:zb] > 150).mean(0) > .6)[0]))
        novo = xa is None or abs(x - xa) > 45  # outro dedo assumiu o contato
        if novo and (not toques or i + 1 - toques[-1]["quadro"] >= 4): toques.append(dict(quadro=i + 1, x=int(x), y=mesa))
        xa = x
    # estabilidade: energia de alta frequência (2ª diferença) antes/depois
    tr = lambda w: float(np.median(np.abs(np.diff(w, 2)[vis[2:] & vis[1:-1] & vis[:-2]])))
    problemas = [i + 1 for i in range(n) if vis[i] and conf[i] < .35]
    dados = dict(largura=L, altura=A, fps=cfg["fps"], total=n, modo=cfg["modo"], linha_mesa_y=mesa, toques=toques,
        resumo=dict(quadros_visiveis=int(vis.sum()), confianca_media=round(float(conf[vis].mean()), 3), tremor_x_bruto=round(tr(bruto["x"]), 2), tremor_x_suave=round(tr(canais["x"]), 2),
                    tremor_y_bruto=round(tr(bruto["y"]), 2), tremor_y_suave=round(tr(canais["y"]), 2), revisar=problemas),
        quadros=[dict(quadro=i + 1, visivel=bool(vis[i]), confianca=round(float(conf[i]), 3), velocidade=round(float(vel[i]), 1),
                      **{k: round(float(v[i]), 3) for k, v in canais.items()}, cantos=np.round(quads[i], 1).tolist()) for i in range(n)])
    os.makedirs(os.path.dirname(o.saida), exist_ok=True); json.dump(dados, open(o.saida, "w"))
    print(json.dumps(dados["resumo"], ensure_ascii=False)); print("toques:", [t["quadro"] for t in toques])


if __name__ == "__main__":
    principal()
