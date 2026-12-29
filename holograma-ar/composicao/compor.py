"""Composição em luz linear: filmagem original + holograma, com oclusão, luz indireta, reflexo e motion blur.
Quadros sem holograma passam intactos. Áudio original copiado sem recodificar.
"""
import argparse, glob, json, os, subprocess
from concurrent.futures import ProcessPoolExecutor
import cv2
import numpy as np

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cv2.setNumThreads(1)
LIN = np.where(np.arange(256) / 255 <= .04045, np.arange(256) / 255 / 12.92, ((np.arange(256) / 255 + .055) / 1.055) ** 2.4).astype(np.float32)
lin = lambda im: cv2.LUT(im, LIN)
def srgb(x):
    x = np.clip(x, 0, 1); return np.where(x <= .0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - .055)
def borrar(im, s):
    """Gaussiana larga em resolução reduzida (rápida e suave)."""
    k = max(1, int(s / 4)); h, w = im.shape[:2]
    p = cv2.resize(im, (max(8, w // k), max(8, h // k)), interpolation=cv2.INTER_AREA)
    return cv2.resize(cv2.GaussianBlur(p, (0, 0), s / k, borderType=cv2.BORDER_CONSTANT), (w, h), interpolation=cv2.INTER_CUBIC)

G = {}
def preparar(o):
    e = o["escala"]; cv2.setNumThreads(1)
    bg = cv2.imread(o["trabalho"] + "/fundo.png"); bg = cv2.resize(bg, None, fx=e, fy=e, interpolation=cv2.INTER_AREA) if e != 1 else bg
    B = lin(bg); m = int(round(o["mesa"] * e)); H, W = B.shape[:2]
    # refletância do tampo medida na própria filmagem: tampo / parede espelhada, por distância da borda
    n = min(H - m, m) - 1; a, b = int(.12 * W), int(.66 * W)
    r = np.array([np.median(B[m + d, a:b].mean(1)) / max(1e-4, np.median(B[m - d, a:b].mean(1))) for d in range(n)], np.float32)
    r = cv2.GaussianBlur(r.reshape(-1, 1), (0, 0), sigmaX=1, sigmaY=22 * e).ravel(); r = np.minimum(np.minimum.accumulate(np.maximum(r, 0)), .85)
    refl = np.zeros((H, 1, 1), np.float32); refl[m:m + n, 0, 0] = r
    fino = B.mean(2); granito = np.clip(fino / (cv2.GaussianBlur(fino, (0, 0), 14 * e) + 1e-4), .55, 1.6)[..., None]
    G.update(o=o, refl=refl, granito=granito, m=m, vidro=cv2.GaussianBlur(B, (0, 0), 7 * e), H=H, W=W,
             tinta=lin(np.uint8([[o["vidro_bgr"]]]))[0, 0])

def media(pasta, i, S, H, W):
    ac = 0
    for k in range(S):
        im = cv2.imread(G["o"]["seq"][pasta][i * S + k])
        if im.shape[:2] != (H, W): im = cv2.resize(im, (W, H), interpolation=cv2.INTER_LINEAR)
        ac = ac + lin(im)
    return ac / S

def quadro(i):
    o, e, H, W, m, K = G["o"], G["o"]["escala"], G["H"], G["W"], G["m"], G["o"]["luz"]
    orig = cv2.imread(o["arqs"][i])
    if e != 1: orig = cv2.resize(orig, (W, H), interpolation=cv2.INTER_AREA)
    dest = f'{o["saida_quadros"]}/{i:04d}.png'
    # motion blur: média dos subquadros dentro do obturador, em luz linear
    L = media("luz", i, o["S"], H, W)
    T = media("mesa", i, o["S"], H, W) * K["teclado"]
    if L.max() < 1e-4 and T.max() < 1e-4: cv2.imwrite(dest, orig, [cv2.IMWRITE_PNG_COMPRESSION, 1]); return 0
    D = media("densidade", i, 1, H, W)[..., :1] * K["vidro"]
    M = cv2.imread(f'{o["trabalho"]}/mascara/{os.path.basename(o["arqs"][i])}', 0)
    if e != 1: M = cv2.resize(M, (W, H), interpolation=cv2.INTER_AREA)
    a = (M.astype(np.float32) / 255)[..., None]; livre = 1 - a; P = lin(orig)
    L = cv2.GaussianBlur(L, (0, 0), max(.35, .75 * e)) * K["holograma"]  # nitidez igual à da lente
    brilho = (borrar(L, 7 * e) * .55 + borrar(L, 26 * e) * .55 + borrar(L, 80 * e) * .7) * K["brilho"]
    # vidro: desfoca o que está atrás e escurece para dar leitura
    atras = G["vidro"] * (1 - D * .8) + G["tinta"] * D * .8
    base = P * (1 - D * livre) + (P * a + atras * livre) * D * livre
    acima = np.zeros((H, 1, 1), np.float32); acima[:m] = 1
    out = base * acima + P * (1 - acima)
    out += (L + brilho) * livre * acima + brilho * a * acima * .22  # véu óptico leve sobre a mão
    # luz indireta: multiplica o que já existe na cena, então respeita cor e textura
    amb = borrar(L, 210 * e) * 26; perto = borrar(L, 95 * e) * 13
    out += P * amb * K["parede"] * livre * acima
    pele = P * np.float32([1.0, .85, .7]) + .012
    out += pele * (amb * .9 + perto * .5) * K["mao"] * a
    # contorno: bordas da mão voltadas para o holograma pegam luz
    ma = cv2.GaussianBlur(a[..., 0], (0, 0), 11 * e); I = perto.mean(2)
    if I.max() > 1e-5:
        gx, gy = cv2.Sobel(ma, 5, 1, 0) * 11 * e, cv2.Sobel(ma, 5, 0, 1) * 11 * e
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); w = L.mean(2)[:m]; s = w.sum() + 1e-6
        cx, cy = float((w * xx[:m]).sum() / s), float((w * yy[:m]).sum() / s); dx, dy = xx - cx, yy - cy; d = np.sqrt(dx * dx + dy * dy) + 1
        borda = np.clip((gx * dx + gy * dy) / d, 0, 1)
        espelho = np.arange(H); borda[m:] = borda[np.clip(2 * m - espelho[m:], 0, H - 1)] * .35
        out += (borda * a[..., 0])[..., None] * perto * np.float32([1, .72, .5]) * .55 * K["contorno_mao"]
    # teclado: está sobre o tampo, então cobre o reflexo da mão e só o dedo que toca passa na frente
    if T.max() > 1e-4:
        T = cv2.GaussianBlur(T, (0, 0), max(.35, .8 * e)); d = np.clip((np.arange(H) - (m + 10 * e)) / (14 * e), 0, 1).astype(np.float32).reshape(-1, 1, 1)
        frente = 1 - a * (1 - d); bt = borrar(T, 6 * e) * .5 + borrar(T, 30 * e) * .7
        out += (T * 1.15 + bt * K["brilho"]) * frente + pele * borrar(T, 70 * e) * 9 * K["mao"] * a * acima
    # reflexo no tampo: espelha em torno da borda, espalha com a distância, usa a refletância medida
    n = min(H - m, m) - 1; esp = np.zeros_like(L); esp[m:m + n] = ((L + brilho * .8) * livre)[m - n + 1:m + 1][::-1]
    q = K["dispersao"]; r1 = cv2.GaussianBlur(esp, (0, 0), sigmaX=1.5 * e * q, sigmaY=4 * e * q); r2 = cv2.GaussianBlur(esp, (0, 0), sigmaX=6 * e * q, sigmaY=24 * e * q)
    t = np.zeros((H, 1, 1), np.float32); t[m:, 0, 0] = np.clip(np.arange(H - m) / (520 * e), 0, 1) ** .7
    out += (r1 * (1 - t) + r2 * t + amb * .012) * G["refl"] * G["granito"] * K["reflexo_mesa"] * livre
    # grão semelhante ao da câmera só onde há efeito
    f = np.clip(np.abs(out - P).max(2, keepdims=True) * 12, 0, 1); rng = np.random.default_rng(i)
    ruido = cv2.GaussianBlur(rng.normal(0, 1, (H, W, 1)).astype(np.float32), (0, 0), max(.4, .9 * e))[..., None]
    s8 = srgb(out) * 255 + ruido * f * 2.2 * K["grao"] + (rng.random((H, W, 1)) - .5) * (f > 0)
    fin = np.where(np.abs(out - P) < 2e-5, orig, np.clip(np.round(s8), 0, 255)).astype(np.uint8)
    cv2.imwrite(dest, fin, [cv2.IMWRITE_PNG_COMPRESSION, 1]); return 1

def principal():
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("saida"); ap.add_argument("--escala", type=float, default=1); ap.add_argument("--amostras", type=int, default=1)
    ap.add_argument("--trabalho", default=RAIZ + "/trabalho"); ap.add_argument("--so", help="quadros a compor, ex.: 40,90"); ap.add_argument("--crf", default="15"); ap.add_argument("--diagnostico", action="store_true")
    a = ap.parse_args(); cfg = json.load(open(RAIZ + "/config/holograma.json")); mov = json.load(open(RAIZ + "/public/movimento.json"))
    hexa = cfg["cores"]["vidro"].lstrip("#"); q = f"{a.trabalho}/final_{a.escala}"; os.makedirs(q, exist_ok=True)
    arqs = sorted(glob.glob(a.trabalho + "/quadros/*.png"))
    o = dict(escala=a.escala, trabalho=a.trabalho, mesa=mov["linha_mesa_y"], luz=cfg["luz"], S=a.amostras, arqs=arqs, saida_quadros=q, vidro_bgr=[int(hexa[k:k+2], 16) for k in (4, 2, 0)])
    o["seq"] = {p: sorted(glob.glob(f"{a.trabalho}/{p}/*.png")) for p in ("luz", "densidade", "mesa")}
    for p, S in (("luz", a.amostras), ("densidade", 1), ("mesa", a.amostras)):
        if len(o["seq"][p]) != len(arqs) * S: raise SystemExit(f"{p}: {len(o['seq'][p])} quadros, esperados {len(arqs) * S}")
    idx = [int(x) for x in a.so.split(",")] if a.so else range(len(arqs))
    with ProcessPoolExecutor(4, initializer=preparar, initargs=(o,)) as ex: r = list(ex.map(quadro, idx))
    print(f"compostos: {sum(r)} com efeito, {len(r) - sum(r)} intactos")
    if a.so: return
    if a.diagnostico:
        for i, k in enumerate(mov["quadros"]):
            im = cv2.imread(f"{q}/{i:04d}.png"); e = a.escala
            if k["visivel"]:
                cor = (80, 255, 80) if k["confianca"] >= .35 else (0, 200, 255); cv2.polylines(im, [np.int32(np.float32(k["cantos"]) * e)], 1, cor, 2, cv2.LINE_AA); cv2.circle(im, (int(k["x"] * e), int(k["y"] * e)), 4, cor, -1)
            tq = any(0 <= i + 1 - t["quadro"] < 3 for t in mov["toques"])
            cv2.putText(im, f'q{i+1} x{k["x"]:.0f} y{k["y"]:.0f} esc{k["escala"]:.2f} rot{k["rotacao"]:.1f} conf{k["confianca"]:.2f}' + (" TOQUE" if tq else ""), (10, 24), 0, .5, (255, 255, 255), 1, cv2.LINE_AA)
            cv2.imwrite(f"{q}/{i:04d}.png", im, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(mov["fps"]), "-i", f"{q}/%04d.png", "-i", a.video, "-map", "0:v", "-map", "1:a:0?", "-c:a", "copy",
        "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "slow" if a.escala == 1 else "fast", "-crf", a.crf, "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-movflags", "+faststart", a.saida], check=True)
    print("pronto:", a.saida)

if __name__ == "__main__": principal()
