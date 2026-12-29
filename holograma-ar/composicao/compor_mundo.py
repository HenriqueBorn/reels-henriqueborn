"""Mundo na mão: mistura em luz linear, sombra projetada no plano da palma, contato e luz azul rebatida. Áudio original copiado."""
import argparse, glob, json, os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
import cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compor import RAIZ, lin, srgb
T0 = RAIZ + "/trabalho/mundo"; G = {}
CADEIAS = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [0, 9, 10, 11, 12], [0, 13, 14, 15, 16], [0, 17, 18, 19, 20], [1, 5, 9, 13, 17]]

def preparar(o): cv2.setNumThreads(1); G.update(o)

def mascara_mao(im, pts, e):
    """Pele perto do esqueleto da mão; suave o bastante para receber sombra sem recorte duro."""
    h, w = im.shape[:2]; p = np.int32(pts * e); z = np.zeros((h, w), np.uint8); g = np.linalg.norm(pts[5] - pts[17]) * e
    for c in CADEIAS: cv2.polylines(z, [p[c]], False, 255, max(2, int(g * .36)), cv2.LINE_AA)
    cv2.fillConvexPoly(z, cv2.convexHull(p[[0, 1, 2, 5, 9, 13, 17]]), 255)
    v = pts[0] - pts[9]; cv2.line(z, tuple(p[0]), tuple(np.int32((pts[0] + v * 1.6) * e)), 255, int(g * .85))
    b = cv2.GaussianBlur(im, (0, 0), 1.5 * max(e, .5)).astype(np.float32); cr = (b[..., 2] - b[..., 1]) / (b.sum(2) + 1) * 3
    return cv2.GaussianBlur(np.clip((cr - .13) / .12, 0, 1) * (z / 255), (0, 0), 2.5 * e)[..., None]

def ler(i, H, W):
    """Média dos subquadros (motion blur) em luz linear pré-multiplicada."""
    C = np.zeros((H, W, 3), np.float32); A = np.zeros((H, W, 1), np.float32)
    S, ini = G['estados'][i]['amostras'], G['inicio'][i]
    for k in range(S):
        x = cv2.imread(G["seq"][ini + k], cv2.IMREAD_UNCHANGED); a = x[..., 3:].astype(np.float32) / 255; C += lin(x[..., :3]) * a; A += a
    return C / S, A / S

def quadro(i):
    e, H, W, cfg, mao = G["e"], G["H"], G["W"], G["cfg"], G["mao"]; K = cfg["luz"]
    im = cv2.imread(G["arqs"][i]); im = cv2.resize(im, (W, H), interpolation=cv2.INTER_AREA) if e != 1 else im
    C, A = ler(i, H, W); dest = f'{G["saida"]}/{i:04d}.png'
    if A.max() < 1e-3: cv2.imwrite(dest, im, [cv2.IMWRITE_PNG_COMPRESSION, 1]); return 0
    P = lin(im); est = G["estados"][i]; R = est["raio"]; O = np.float32(est["centro"]); T = np.float32(mao["posicao"][i]); N = np.float32(mao["normal"][i]); f = mao["foco"] * e
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); D = np.stack([(xx - W / 2) / f, (yy - H / 2) / f, np.ones_like(xx)], 2)
    den = D @ N; den = np.where(np.abs(den) < .12, -.12, den); X = D * np.clip((T @ N) / den, .1, 1.2)[..., None]  # ponto da palma visto em cada pixel
    luz = np.float32(K["direcao"]) * [1, -1, -1]; luz = (luz / np.linalg.norm(luz)).astype(np.float32)
    v = O - X; dist = np.linalg.norm(v, axis=2) + 1e-6; along = v @ luz; perp = np.sqrt(np.maximum(dist ** 2 - along ** 2, 0)); alt = max(0., float((O - T) @ N) - R)
    pen = R * .28 + alt * .55  # a penumbra abre com a altura
    som = np.clip((R + pen - perp) / (2 * pen), 0, 1); som = som * som * (3 - 2 * som) * (along > 0) * K["sombra"] * R / (R + alt * 1.1)
    ao = np.clip((v @ N) / dist, 0, 1) * np.minimum(1, (R / dist) ** 2) * K["contato"]
    m = mascara_mao(im, np.float32(mao["pontos"][i]), e); s = (1 - (1 - som) * (1 - ao))[..., None] * m * est["surge"]
    mult = 1 - s * np.float32([.96, 1.0, .93])  # sombra levemente quente na pele
    az = (np.minimum(1, (R / dist) ** 2) * .5)[..., None] * m * np.float32([1., .62, .30]) * K["brilho_na_mao"] * (.35 + .65 * est["surge"]) * est["tamanho"]
    fundo = P * mult + P * az * 1.2 + az * .02
    C = cv2.GaussianBlur(C, (0, 0), max(.3, .65 * e)); A = cv2.GaussianBlur(A, (0, 0), max(.3, .65 * e)).reshape(H, W, 1)
    out = fundo * (1 - A) + C
    brilho = max(0, 1 - est["surge"]); 
    if brilho > 0: out += cv2.GaussianBlur(C, (0, 0), 22 * e) * brilho * .9
    r = np.random.default_rng(i); dif = np.clip(np.abs(out - P).max(2, keepdims=True) * 20, 0, 1)
    x = srgb(out) * 255 + r.normal(0, 1.1, (H, W, 1)) * A + (r.random((H, W, 1)) - .5) * (dif > 0)
    cv2.imwrite(dest, np.where(np.abs(out - P) < 2e-5, im, np.clip(np.round(x), 0, 255)).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1]); return 1

def principal():
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("saida"); ap.add_argument("--escala", type=float, default=1); a = ap.parse_args()
    cfg = json.load(open(RAIZ + "/config/mundo.json")); mao = json.load(open(RAIZ + "/public/mao3d.json")); arqs = sorted(glob.glob(T0 + "/quadros/*.png")); seq = sorted(glob.glob(T0 + "/globo/*.png")); H, W = int(mao["altura"] * a.escala), int(mao["largura"] * a.escala)
    q = f"{T0}/final_{a.escala}"; os.makedirs(q, exist_ok=True); est = json.load(open(T0 + "/estados.json")); inicio = np.cumsum([0] + [x["amostras"] for x in est]).tolist()
    if len(seq) != inicio[-1]: raise SystemExit(f"globo: {len(seq)} quadros, esperados {inicio[-1]}")
    with ProcessPoolExecutor(4, initializer=preparar, initargs=(dict(e=a.escala, H=H, W=W, inicio=inicio, cfg=cfg, mao=mao, arqs=arqs, seq=seq, saida=q, estados=est),)) as ex: r = list(ex.map(quadro, range(len(arqs)), chunksize=4))
    print(f"compostos: {sum(r)} com o mundo, {len(r) - sum(r)} intactos")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(cfg["fps"]), "-i", q + "/%04d.png", "-i", a.video, "-map", "0:v", "-map", "1:a:0?", "-c:a", "copy", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "medium" if a.escala == 1 else "fast", "-crf", "16",
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-movflags", "+faststart", a.saida], check=True); print("pronto:", a.saida)
if __name__ == "__main__": principal()
