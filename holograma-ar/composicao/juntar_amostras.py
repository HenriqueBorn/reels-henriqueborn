"""Média das subamostras em luz linear (borrão de movimento). uso: juntar_amostras.py pasta amostras fps saida.mp4"""
import glob, subprocess, sys
import cv2, numpy as np
pasta, S, fps, saida = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
arqs = sorted(glob.glob(pasta + "/*.jpeg"), key=lambda a: int(a.rsplit("/", 1)[1].split(".")[0])); assert arqs and len(arqs) % S == 0, len(arqs)
lin = ((np.arange(256) / 255) ** 2.2).astype(np.float32); h, w = cv2.imread(arqs[0]).shape[:2]; rg = np.random.default_rng(1); grao = rg.normal(0, .55, (h, w, 1)).astype(np.float32)
p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", fps, "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "15", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", saida], stdin=subprocess.PIPE)
for i in range(0, len(arqs), S):
    m = sum(lin[cv2.imread(a)] for a in arqs[i:i + S]) / S; q = m ** (1 / 2.2) * 255 + np.roll(grao, (i * 37, i * 91), (0, 1)); p.stdin.write(np.clip(q + .5, 0, 255).astype(np.uint8).tobytes())  # grão mínimo evita faixas no degradê escuro
p.stdin.close(); sys.exit(p.wait())
