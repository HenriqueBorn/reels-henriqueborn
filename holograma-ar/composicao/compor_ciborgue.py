"""Ciborgue: cards atrás da pessoa, tecnologia sobre rosto e terno, contorno por varredura. Áudio original copiado."""
import argparse, glob, json, os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
import cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compor import RAIZ, borrar, lin, srgb
T0 = RAIZ + "/trabalho/ciborgue"; G = {}
def preparar(o): cv2.setNumThreads(1); G.update(o)

def media(p, i, S):
    ac = 0
    for k in range(S):
        im = cv2.imread(G["seq"][p][i * S + k]); im = im if im.shape[0] == G["H"] else cv2.resize(im, (G["W"], G["H"])); ac = ac + lin(im)
    return ac / S

def escurecer(P, m, cen, hc, X):
    """Noite no escritório: fundo mais fechado que a pessoa, sombras frias e vinheta em volta dela."""
    H, W = m.shape; a = cv2.GaussianBlur(m, (0, 0), max(1, hc * .05))[..., None]; y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    v = np.clip(np.hypot((x - cen[0]) / (W * .95), (y - cen[1] - H * .08) / (H * .72)), 0, 1)[..., None] ** 2 * X["vinheta"]
    led = np.clip((P[..., 2] - P[..., 0] - .22) / .25, 0, 1) * np.clip((P[..., 1] - .42) / .2, 0, 1); led = cv2.GaussianBlur(led, (0, 0), max(1, H / 640))[..., None]  # fitas de LED seguem acesas
    q = np.power(np.maximum(P, 0), X["contraste"]) * (X["fundo"] * (1 - a) * (1 - v) * (1 + X["leds"] * led) + X["pessoa"] * a); l = (q * np.float32([.0722, .7152, .2126])).sum(2, keepdims=True)
    q = l + (q - l) * X["saturacao"]; frio = np.exp(-l * 9); return np.maximum(q * (1 + frio * np.float32([.16, .02, -.10])), 0).astype(np.float32)

def quadro(i):
    e, H, W, S, c = G["e"], G["H"], G["W"], G["S"], G["cfg"]; K, T = c["luz"], c["tempo"]; t = i / c["fps"]
    im = cv2.imread(G["arqs"][i]); im = cv2.resize(im, (W, H), interpolation=cv2.INTER_AREA) if e != 1 else im; dest = f'{G["saida"]}/{i:04d}.png'
    L, C = media("luz", i, S) * K["holograma"], media("corpo", i, S) * K["corpo"]; D = media("densidade", i, 1)[..., :1] * K["vidro"]
    P = lin(im); m = cv2.resize(cv2.imread(f'{T0}/mascara/{os.path.basename(G["arqs"][i])}'), (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    B = np.float32(G["pes"]["corpo"][i])[:, :2] * e; F = np.float32(G["pes"]["rosto"][i])[:, :2] * e; hc = float(np.linalg.norm(F[10] - F[152])); cen = (F[10] + F[152]) / 2
    # couro marrom da cadeira não é pessoa: tons quentes só valem no tronco, nas mãos e na cabeça
    pode = np.zeros((H, W), np.uint8); cv2.fillConvexPoly(pode, cv2.convexHull(np.int32(np.vstack([B[[11, 12]], B[[23, 24]]]))), 255); cv2.circle(pode, tuple(np.int32(cen)), int(hc * 1.1), 255, -1)
    for a_, b_ in ((15, 19), (16, 20)): cv2.line(pode, tuple(np.int32(B[a_] + (B[a_] - B[b_]) * .3)), tuple(np.int32(B[b_] + (B[b_] - B[a_]) * .6)), 255, max(2, int(hc * .95)))
    ib = cv2.GaussianBlur(im, (0, 0), 2.5 * e).astype(np.float32); quente = np.clip((ib[..., 2] - ib[..., 0] - 14) / 14, 0, 1) * (pode == 0)
    quente = cv2.dilate(cv2.morphologyEx(quente, cv2.MORPH_OPEN, np.ones((int(9 * e) | 1,) * 2)), np.ones((int(7 * e) | 1,) * 2)); m[..., 0] *= 1 - cv2.GaussianBlur(quente, (0, 0), 1.5 * e)
    # furos do recorte na camisa: o miolo do tronco é sempre pessoa
    tr = np.zeros((H, W), np.uint8); cv2.fillConvexPoly(tr, cv2.convexHull(np.int32(np.vstack([B[[11, 12]], B[[23, 24]]]))), 255); tr = cv2.erode(tr, np.ones((3, 3), np.uint8), iterations=max(1, int(hc * .07)), borderValue=0)
    m[..., 0] = np.maximum(m[..., 0], cv2.GaussianBlur(tr, (0, 0), max(1, hc * .025)).astype(np.float32) / 255)
    P = escurecer(P, m[..., 0], cen, hc, c["escuro"])
    # só o que está perto do esqueleto conta como pessoa (tira pedaços de cadeira)
    z = np.zeros((H, W), np.uint8)
    for a, b, g in ((11, 12, .9), (11, 13, .72), (13, 15, .8), (12, 14, .72), (14, 16, .72), (11, 23, 1.05), (12, 24, 1.05), (23, 24, 1.05), (23, 25, 1.5), (24, 26, 1.5), (25, 27, 1.2), (26, 28, 1.2)): cv2.line(z, tuple(np.int32(B[a])), tuple(np.int32(B[b])), 255, max(2, int(g * hc)))
    cv2.fillConvexPoly(z, cv2.convexHull(np.int32(np.vstack([B[[11, 12]], B[[23, 24]] + [0, .5 * hc]]))), 255); cv2.circle(z, tuple(np.int32(cen)), int(hc * 1.25), 255, -1)
    z = cv2.dilate(z, np.ones((3, 3), np.uint8), iterations=max(1, int(.06 * hc))); perto = cv2.GaussianBlur(z, (0, 0), 10 * e).astype(np.float32) / 255
    a = (m[..., 0] * (cv2.GaussianBlur(z, (0, 0), 4 * e) / np.float32(255)))[..., None].astype(np.float32); livre = 1 - a
    L = cv2.GaussianBlur(L, (0, 0), max(.3, .55 * e)); C = cv2.GaussianBlur(C, (0, 0), max(.3, .55 * e))
    bl = (borrar(L, 6 * e) * .5 + borrar(L, 24 * e) * .5 + borrar(L, 70 * e) * .5) * K["brilho"]
    # fundo claro: vidro escuro nos cards e um leve escurecimento em volta das linhas, senão a luz some no teto branco
    halo = np.clip(cv2.GaussianBlur(L, (0, 0), 3.2 * e).max(2, keepdims=True) * 2.6, 0, .72) * (1 - D)
    fundo = cv2.GaussianBlur(P, (0, 0), 9 * e); D = D * livre; out = P * (1 - D) + fundo * D * .10 + G["tinta"] * D * .9
    out *= 1 - halo * livre * .85
    out += (L + bl) * livre + bl * a * .22
    # luz dos cards caindo sobre a pessoa, de cima para baixo
    ma = cv2.GaussianBlur(a[..., 0], (0, 0), 6 * e); topo = np.clip(cv2.Sobel(ma, 5, 0, 1) * 6 * e, 0, 1)[..., None] * a
    forca = float(np.clip(L[: int(cen[1])].mean() * 40, 0, 1)); alt = np.clip(1 - (np.arange(H).reshape(-1, 1, 1) - cen[1]) / (hc * 5), 0, 1).astype(np.float32)
    out += (P * np.float32([1.0, .62, .32]) * .5 + topo * np.float32([.55, .30, .08]) * .8) * a * alt * forca * K["ambiente"]
    # tecnologia no corpo: no rosto respeita celular e mão; no terno, a silhueta
    d = np.sqrt(((np.indices((H, W)).transpose(1, 2, 0)[..., ::-1] - cen) ** 2).sum(2)) / hc; r = np.clip((1.02 - d) / .1, 0, 1)
    pele = cv2.GaussianBlur(m[..., 1], (0, 0), 1.2 * e); mc = (pele * r + a[..., 0] * (1 - r))[..., None]
    bc = borrar(C, 4 * e) * .55 + borrar(C, 14 * e) * .5
    out *= 1 - np.clip(cv2.GaussianBlur(C, (0, 0), 1.6 * e).max(2, keepdims=True) * 1.2, 0, .5) * mc * r[..., None]
    out += C * mc + bc * (.25 + .75 * mc)
    # varredura: linha de luz desce pela silhueta e deixa o contorno aceso
    k = np.clip((t - T["varredura_inicio"]) / T["varredura_duracao"], 0, 1); k = 2 * k * k if k < .5 else 1 - 2 * (1 - k) ** 2; vida = np.clip((T["saida_inicio"] + .6 - t) / .35, 0, 1) * (t >= T["varredura_inicio"])
    y0, y1 = cen[1] - hc * .95, min(H, B[25][1] + hc); ys = y0 + (y1 - y0) * k; yy = np.arange(H, dtype=np.float32).reshape(-1, 1)
    b2 = cv2.GaussianBlur(m[..., 0], (0, 0), max(.8, 2.2 * e)); cont = np.clip(4 * b2 * (1 - b2), 0, 1) ** 2 * perto ** 2; b3 = cv2.GaussianBlur(m[..., 0], (0, 0), 11 * e); hal = np.clip(4 * b3 * (1 - b3), 0, 1) ** 2 * perto ** 2
    passou = np.clip((ys - yy) / (30 * e) + .5, 0, 1); rastro = np.exp(-np.maximum(0, ys - yy) / (150 * e)) * passou * (1 if k < 1 else 0)
    az = np.float32([1., .48, .06]); w = (cont * (.42 + 1.1 * rastro) * passou + hal * (.05 + .35 * rastro) * passou) * vida * K["contorno"]
    lim = np.clip(w * 1.1, 0, .6)[..., None]; out = out * (1 - lim * .7) + w[..., None] * az
    if 0 < k < 1:
        linha = np.exp(-((yy - ys) / (2.4 * e)) ** 2) + .28 * np.exp(-((yy - ys) / (16 * e)) ** 2); grade = (np.sin(yy / e * 1.05) * .5 + .5) * rastro
        out += ((linha * 1.5 + grade * .16) * a[..., 0])[..., None] * np.float32([1., .75, .35]) * vida
    f = np.clip(np.abs(out - P).max(2, keepdims=True) * 14, 0, 1); rg = np.random.default_rng(i)
    x = srgb(out) * 255 + (rg.normal(0, 1.2 * K["grao"], (H, W, 1)) + rg.random((H, W, 1)) - .5) * np.maximum(f, .6)
    cv2.imwrite(dest, np.clip(np.round(x), 0, 255).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1]); return 1

def principal():
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("saida"); ap.add_argument("--escala", type=float, default=1.0); ap.add_argument("--amostras", type=int, default=1); a = ap.parse_args()
    cfg = json.load(open(RAIZ + "/config/ciborgue.json")); pes = json.load(open(RAIZ + "/public/pessoa.json")); arqs = sorted(glob.glob(T0 + "/quadros/*.png")); seq = {p: sorted(glob.glob(f"{T0}/{p}/*.png")) for p in ("luz", "corpo", "densidade")}
    for p, S in (("luz", a.amostras), ("corpo", a.amostras), ("densidade", 1)):
        if len(seq[p]) != len(arqs) * S: raise SystemExit(f"{p}: {len(seq[p])} quadros, esperados {len(arqs) * S}")
    q = f"{T0}/final_{a.escala}"; os.makedirs(q, exist_ok=True); h = cfg["cores"]["vidro"].lstrip("#"); tinta = lin(np.uint8([[[int(h[k:k+2], 16) for k in (4, 2, 0)]]]))[0, 0]
    with ProcessPoolExecutor(4, initializer=preparar, initargs=(dict(e=a.escala, H=int(pes["altura"] * a.escala), W=int(pes["largura"] * a.escala), S=a.amostras, cfg=cfg, pes=pes, arqs=arqs, seq=seq, saida=q, tinta=tinta),)) as ex: r = list(ex.map(quadro, range(len(arqs)), chunksize=4))
    print(f"compostos: {len(r)} quadros")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(cfg["fps"]), "-i", q + "/%04d.png", "-i", a.video, "-map", "0:v", "-map", "1:a:0?", "-c:a", "copy", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "medium" if a.escala == 1 else "fast", "-crf", "16", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-movflags", "+faststart", a.saida], check=True); print("pronto:", a.saida)
if __name__ == "__main__": principal()
