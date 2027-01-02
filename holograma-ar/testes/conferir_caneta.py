"""Procura restos de repintura nas letras: algo na faixa do título que existe em um quadro e não nos dois vizinhos.
Cada aba do navegador renderiza um quadro em cada quatro, então a sujeira aparece isolada. uso: conferir_caneta.py [--plantar]"""
import glob, sys
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np
fs = sorted(glob.glob("trabalho/caneta/quadros/*.jpeg")); n = len(fs)
def faixa(f): q = cv2.imread(f, 0); h = q.shape[0]; return cv2.resize(q[int(h * .1):int(h * .262)], (1080, 311), interpolation=cv2.INTER_AREA).astype(np.int16)
with ThreadPoolExecutor(4) as ex: p = list(ex.map(faixa, fs))
if "--plantar" in sys.argv: p[n // 2] = p[n // 2].copy(); cv2.putText(p[n // 2], "Reco", (60, 260), 0, 1.5, 200, 3)
ruim = []
for i in range(1, n - 1):
    d = np.minimum(abs(p[i] - p[i - 1]), abs(p[i] - p[i + 1])) - abs(p[i - 1] - p[i + 1]); m = cv2.erode((d > 50).astype(np.uint8), np.ones((3, 3))).sum()
    if m > 15: ruim.append((i, int(m)))
print(f"{n} quadros;", f"{len(ruim)} suspeitos: {ruim[:40]}" if ruim else "nenhum resto"); sys.exit(bool(ruim))
