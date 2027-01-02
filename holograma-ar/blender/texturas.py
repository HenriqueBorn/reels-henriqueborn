"""Gera as superfícies da mesa como imagens (muito mais rápido que calcular em cada raio). uso: texturas.py pasta"""
import sys
import cv2, numpy as np
from scipy.spatial import cKDTree
P = sys.argv[1]; rg = np.random.default_rng(11)
def ruido(h, w, px, oit=4, rug=.55):
    """Ruído suave; px é o tamanho da mancha maior, em pixels."""
    s = np.zeros((h, w), np.float32); a = 1.; tot = 0
    for _ in range(oit):
        if px < 1.2: break
        q = rg.random((int(h / px) + 4, int(w / px) + 4), np.float32); s += a * cv2.resize(q, None, fx=px, fy=px, interpolation=cv2.INTER_CUBIC)[int(px):int(px) + h, int(px):int(px) + w]; tot += a; a *= rug; px /= 2.1
    return s / tot
norma = lambda x: np.clip((x - np.percentile(x, .5)) / (np.percentile(x, 99.5) - np.percentile(x, .5)), 0, 1)
def salva(nome, x): cv2.imwrite(f"{P}/{nome}.png", (np.clip(x, 0, 1) * 65535).astype(np.uint16) if x.ndim == 2 else (np.clip(x, 0, 1) * 255 + .5).astype(np.uint8))

# --- couro: 24 x 24 cm, 170 px/cm, repetido em espelho ---
n = 4080; k = 170; y, x = np.mgrid[0:n, 0:n].astype(np.float32); x += (ruido(n, n, 120, 3) - .5) * 60; y += (ruido(n, n, 120, 3) - .5) * 60; pts = np.stack([y.ravel(), x.ravel()], 1)
def celulas(por_cm, larg):
    t = k / por_cm; g = np.mgrid[-2:n / t + 2, -2:n / t + 2].reshape(2, -1).T; c = (g + rg.uniform(-.46, .46, g.shape)) * t; d, _ = cKDTree(c).query(pts, k=2, workers=-1); return np.clip((d[:, 1] - d[:, 0]).reshape(n, n) / (t * larg), 0, 1).astype(np.float32)
a, b = celulas(8.5, .42), celulas(17, .5); arred = lambda v: 1 - (1 - v) ** 2.2
alt = arred(a) * .7 + arred(b) * .22 * a + .10 * ruido(n, n, 5, 2) ; poros = np.zeros((n, n), np.float32)
for cy, cx in rg.integers(6, n - 6, (5200, 2)): cv2.circle(poros, (int(cx), int(cy)), int(rg.integers(1, 4)), 1, -1)
alt -= .35 * cv2.GaussianBlur(poros, (0, 0), 1.2); salva("couro_alt", norma(alt)); salva("couro_rug", .40 + .24 * (1 - norma(a)) + .10 * (ruido(n, n, 260, 5) - .5))

# --- papel: 20 x 32 cm, 130 px/cm, centrado em (0, 0) ---
k = 130; w, h = 20 * k, 32 * k; X = (np.arange(w) + .5) / k - 10; Y = 16 - (np.arange(h) + .5) / k
fib = np.zeros((h, w), np.float32)
for _ in range(26000):
    cx, cy, ang, c = rg.uniform(0, w), rg.uniform(0, h), rg.uniform(0, np.pi), rg.uniform(8, 42); t = np.linspace(-1, 1, 6); cur = rg.uniform(-.5, .5); pt = np.stack([cx + t * c * np.cos(ang + cur * t), cy + t * c * np.sin(ang + cur * t)], 1)
    cv2.polylines(fib, [np.int32(pt * 8)], False, float(rg.uniform(.3, 1)), 1, cv2.LINE_AA, 3)
salva("papel_alt", norma(.6 * ruido(h, w, 7, 4, .8) + .3 * cv2.GaussianBlur(fib, (0, 0), .8) + .1 * ruido(h, w, 60, 2)))
falha = np.clip(.55 + (ruido(h, w, 6, 3) - .35) * 1.6, .35, 1); tremor = (ruido(h, w, 220, 2) - .5) * .02
linha = lambda u, meia: np.clip((meia * 1.35 - np.abs(u)) / (meia * .7), 0, 1)
u = (Y[:, None] + .15 + tremor + .4) % .8 - .4; azul = linha(u, .017) * falha; verm = linha(X[None, :] + 6.15 + tremor, .02) * falha
cor = np.array([.915, .935, .945], np.float32) - .035 * ruido(h, w, 300, 6, .7)[..., None] * np.array([1.5, 1.1, 1.]) - .03 * np.clip(fib, 0, 1)[..., None] * (rg.random() > 2)
cor = cor * (1 - .78 * azul[..., None]) + .78 * azul[..., None] * np.array([.80, .62, .42]); cor = cor * (1 - .72 * verm[..., None]) + .72 * verm[..., None] * np.array([.50, .42, .86]); salva("papel_cor", cor)
