"""Procura restos de repintura: compara dois renders da montagem feitos com número diferente de abas.
O resto depende do que a aba desenhou antes, então não se repete; render limpo sai igual nos dois. uso: conferir_caneta.py [--plantar]"""
import glob, json, sys
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np
a, b = (sorted(glob.glob(f"trabalho/caneta/{d}/*.jpeg")) for d in ("quadros", "quadros_b")); n = len(a); C = json.load(open("config/caneta.json"))
if n != round(C["duracao"] * C["fps"]) or len(b) != n: sys.exit(f"faltam quadros: {n} e {len(b)}")
def difere(i):
    p, q = cv2.imread(a[i]), cv2.imread(b[i])
    if "--plantar" in sys.argv and i == n // 2: cv2.putText(p, "Reco", (60, 400), 0, 1.5, (200, 200, 200), 3)
    return int((cv2.absdiff(p, q).max(2) > 24).sum())
with ThreadPoolExecutor(4) as ex: d = list(ex.map(difere, range(n)))
ruim = [(i, v) for i, v in enumerate(d) if v > 15]
print(f"{n} quadros;", f"{len(ruim)} com resto: {ruim[:40]}" if ruim else f"nenhum resto (maior diferença: {max(d)} pixels)"); sys.exit(bool(ruim))
