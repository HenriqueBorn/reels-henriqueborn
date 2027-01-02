"""Rosto (478 pontos), corpo (33 pontos) e recorte da pessoa, quadro a quadro -> public/pessoa.json + trabalho/ciborgue/mascara

uso: python3 rastreamento/pessoa.py trabalho/ciborgue/quadros
Máscara PNG: B = pessoa inteira, G = rosto e cabelo livres (sem celular nem mão), R = reserva.
"""
import argparse, glob, json, os
from concurrent.futures import ProcessPoolExecutor
import cv2
import numpy as np
from scipy.signal import medfilt, savgol_filter

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); T = RAIZ + "/trabalho/ciborgue"


def recorte(im, cx, cy, lado):
    """Quadrado centrado, com borda replicada; devolve a imagem e a origem."""
    l = int(lado); x, y = int(cx - l / 2), int(cy - l / 2); h, w = im.shape[:2]
    p = [max(0, -y), max(0, y + l - h), max(0, -x), max(0, x + l - w)]
    g = cv2.copyMakeBorder(im, *p, cv2.BORDER_REPLICATE); return g[y + p[0]:y + p[0] + l, x + p[2]:x + p[2] + l], x, y


def lote(arqs):
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    m = T + "/modelos/"; op = lambda a: BaseOptions(model_asset_path=m + a)
    pose = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(base_options=op("pose_landmarker_heavy.task")))
    face = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=op("face_landmarker.task"), num_faces=1, min_face_detection_confidence=.2, min_face_presence_confidence=.2))
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=op("selfie_multiclass_256x256.tflite"), output_confidence_masks=True, output_category_mask=False))
    I = lambda a: mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(a, cv2.COLOR_BGR2RGB)); r = []
    for a in arqs:
        im = cv2.imread(a); h, w = im.shape[:2]; q = pose.detect(I(im))
        if not q.pose_landmarks: r.append((a, None, None)); continue
        P = np.array([[p.x * w, p.y * h, p.visibility] for p in q.pose_landmarks[0]]); omb = np.linalg.norm(P[11, :2] - P[12, :2]); c = P[:11, :2].mean(0)
        g, x, y = recorte(im, *c, max(200, omb * 1.5)); k = 640 / g.shape[0]; fr = face.detect(I(cv2.resize(g, (640, 640), interpolation=cv2.INTER_CUBIC)))
        F = np.array([[p.x * 640 / k + x, p.y * 640 / k + y, p.z * 640 / k] for p in fr.face_landmarks[0]]) if fr.face_landmarks else None
        # recorte em duas escalas: corpo todo e cabeça ampliada
        tot = np.zeros((h, w), np.float32); ros = np.zeros((h, w), np.float32)
        for cx, cy, lado, cab in ((P[[11, 12, 23, 24], 0].mean(), (P[:11, 1].mean() + P[[25, 26], 1].mean()) / 2, max(P[:, 1].max() - P[:, 1].min(), omb * 3.4) * 1.12, 0), (c[0], c[1], omb * 1.9, 1)):
            g, x, y = recorte(im, cx, cy, lado); cm = [np.squeeze(v.numpy_view()) for v in seg.segment(I(g)).confidence_masks]; l = g.shape[0]
            gs = cv2.resize(g, (512, 512), interpolation=cv2.INTER_AREA)
            ref = lambda v: np.clip(cv2.resize(cv2.ximgproc.guidedFilter(gs, cv2.resize(v, (512, 512), interpolation=cv2.INTER_CUBIC), 5, 40), (l, l), interpolation=cv2.INTER_LINEAR), 0, 1)
            pess, rosto = ref(1 - cm[0]), ref(cm[3] + cm[1]); x0, y0, x1, y1 = max(0, x), max(0, y), min(w, x + l), min(h, y + l); s = np.s_[y0 - y:y1 - y, x0 - x:x1 - x]; d = np.s_[y0:y1, x0:x1]
            if cab:
                p = np.zeros((l, l), np.float32); b = int(l * .12); p[b:-b, b:-b] = 1; p = cv2.GaussianBlur(p, (0, 0), l * .04)[s]; tot[d] = tot[d] * (1 - p) + pess[s] * p; ros[d] = rosto[s] * p
            else: tot[d] = pess[s]
        f = lambda v: (np.clip((v - .3) / .45, 0, 1) * 255).astype(np.uint8)
        cv2.imwrite(f"{T}/mascara/{os.path.basename(a)}", np.dstack([f(tot), f(ros), np.zeros((h, w), np.uint8)])); r.append((a, P, F))
    return r


def alisar(V, jan):
    s = V.shape; v = V.reshape(s[0], -1); return np.stack([savgol_filter(medfilt(v[:, k], 5), jan, 2) for k in range(v.shape[1])], 1).reshape(s)


def principal():
    ap = argparse.ArgumentParser(); ap.add_argument("quadros"); ap.add_argument("--saida", default=RAIZ + "/public/pessoa.json"); a = ap.parse_args()
    arqs = sorted(glob.glob(a.quadros + "/*.png")); os.makedirs(T + "/mascara", exist_ok=True); n = len(arqs)
    with ProcessPoolExecutor(4) as e: r = sorted(sum(e.map(lote, [arqs[k::4] for k in range(4)]), []), key=lambda x: x[0])
    sp, sf = [i for i in range(n) if r[i][1] is None], [i for i in range(n) if r[i][2] is None]; print("sem corpo:", [i + 1 for i in sp], "| sem rosto:", [i + 1 for i in sf])
    def preencher(k, falta):
        ok = [i for i in range(n) if i not in falta]; M = np.array([r[i][k] for i in ok]); f = M.reshape(len(ok), -1); return np.stack([np.interp(range(n), ok, f[:, j]) for j in range(f.shape[1])], 1).reshape(n, *M.shape[1:])
    P, F = preencher(1, sp), preencher(2, sf); np.savez(T + "/pontos.npz", P=P, F=F); P, F = alisar(P, 7), alisar(F, 7); H, L = cv2.imread(arqs[0], 0).shape
    json.dump(dict(fps=30, total=n, largura=L, altura=H, corpo=P.round(2).tolist(), rosto=F.round(2).tolist()), open(a.saida, "w")); print("ok", os.path.getsize(a.saida) // 1024, "KB")


if __name__ == "__main__": principal()
