"""Valida o modo 'plano' com movimento sintético conhecido (gabarito exato), ruído, borrão e dedo cobrindo o objeto."""
import os, sys
import cv2, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rastreamento"))
from rastrear import rastrear_plano
rng = np.random.default_rng(3); W, H, N = 540, 960, 60
fundo = cv2.GaussianBlur(rng.integers(40, 110, (H, W), np.uint8), (0, 0), 6)
cartao = np.full((130, 220), 150, np.uint8)
for t, y in (("HB 2041", 45), ("OBJETO", 85), ("x7 k9 #", 120)): cv2.putText(cartao, t, (12, y), 0, 1.1, 30, 3)
for _ in range(25): cv2.circle(cartao, tuple(int(v) for v in rng.integers(5, 125, 2) * [1.7, 1]), 3, int(rng.integers(0, 255)), -1)
o = np.float32([[0, 0], [219, 0], [219, 129], [0, 129]]); quadros, gab = [], []
for i in range(N):
    t = i / N * 2 * np.pi; a = .35 * np.sin(t); c = np.array([270 + 90 * np.sin(t), 480 + 60 * np.sin(2 * t)]); s = 1 + .25 * np.sin(t)
    q = (o - [110, 65]) * s @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]) + c
    q[1] += [0, 14 * np.sin(t)]; q[2] -= [0, 14 * np.sin(t)]  # perspectiva
    M = cv2.getPerspectiveTransform(o, np.float32(q)); im = cv2.warpPerspective(cartao, M, (W, H), fundo.copy(), borderMode=cv2.BORDER_TRANSPARENT)
    d = c + [30 * np.sin(3 * t), 60]; cv2.ellipse(im, tuple(int(v) for v in d), (22, 60), 0, 0, 360, 170, -1)  # dedo
    im = cv2.GaussianBlur(im, (0, 0), .9); im = np.clip(im + rng.normal(0, 4, im.shape), 0, 255).astype(np.uint8)
    quadros.append(im); gab.append(q)
quads, conf = rastrear_plano(quadros, np.float32(gab[0]), 0)
perd = sum(q is None for q in quads); e = np.array([np.abs(q - g).max() for q, g in zip(quads, gab) if q is not None])
print(f"quadros perdidos {perd}/{N} | erro de canto: mediano {np.median(e):.2f}px, máximo {e.max():.2f}px")
assert perd == 0 and np.median(e) < 1.5 and e.max() < 6
