"""Pose 3D da palma aberta, em metros, quadro a quadro -> public/mao3d.json

uso: python3 rastreamento/mao3d.py trabalho/mundo/quadros [--reusar]
Pontos: MediaPipe Hand Landmarker. Profundidade: PnP entre os pontos na imagem e o modelo métrico da mão.
"""
import argparse, glob, json, os
from concurrent.futures import ProcessPoolExecutor
import cv2
import numpy as np
from scipy.signal import savgol_filter, medfilt

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELO = RAIZ + "/trabalho/mundo/hand.task"  # storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
PALMA = [0, 1, 5, 9, 13, 17]


def detectar(arqs):
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    d = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(base_options=BaseOptions(model_asset_path=MODELO), num_hands=1, min_hand_detection_confidence=.3, min_hand_presence_confidence=.3))
    r = []
    for a in arqs:
        im = cv2.imread(a); h, w = im.shape[:2]
        q = d.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(im, cv2.COLOR_BGR2RGB)))
        r.append((a, [[p.x * w, p.y * h] for p in q.hand_landmarks[0]], [[p.x, p.y, p.z] for p in q.hand_world_landmarks[0]]) if q.hand_landmarks else (a, None, None))
    return r


def camera(arqs, pts):
    """Movimento da câmera: translação do fundo entre quadros vizinhos (fora da mão), em px."""
    im = [cv2.resize(cv2.imread(a, 0), None, fx=.5, fy=.5) for a in arqs]; d = np.zeros((len(arqs), 2))
    for i in range(1, len(im)):
        m = np.full_like(im[0], 255); cv2.fillConvexPoly(m, cv2.convexHull(np.int32(pts[i-1] / 2)), 0); m = cv2.erode(m, np.ones((61, 61), np.uint8)); m[int(m.shape[0] * .5):, :int(m.shape[1] * .6)] = 0
        p = cv2.goodFeaturesToTrack(im[i-1], 200, .01, 10, mask=m)
        if p is None: continue
        q, s, _ = cv2.calcOpticalFlowPyrLK(im[i-1], im[i], p, None, winSize=(25, 25)); ok = s.ravel() == 1
        if ok.sum() > 10: d[i] = np.median((q - p)[ok].reshape(-1, 2), 0) * 2
    return d.cumsum(0)


def principal():
    ap = argparse.ArgumentParser(); ap.add_argument("quadros"); ap.add_argument("--reusar", action="store_true"); ap.add_argument("--config", default=RAIZ + "/config/mundo.json"); ap.add_argument("--saida", default=RAIZ + "/public/mao3d.json")
    o = ap.parse_args(); cfg = json.load(open(o.config)); arqs = sorted(glob.glob(o.quadros + "/*.png")); cache = RAIZ + "/trabalho/mundo/pontos.npz"
    if o.reusar and os.path.exists(cache): z = np.load(cache); P, W, cam = z["P"], z["W"], z["cam"]
    else:
        with ProcessPoolExecutor(4) as e: r = sorted(sum(e.map(detectar, [arqs[k::4] for k in range(4)]), []))
        falta = [i for i, x in enumerate(r) if x[1] is None]; ok = [i for i in range(len(r)) if i not in falta]; print("sem detecção:", [i + 1 for i in falta])
        P, W = (np.stack([np.interp(range(len(r)), ok, np.array([r[i][k] for i in ok]).reshape(len(ok), -1)[:, j]) for j in range(21 * n)], 1).reshape(len(r), 21, n) for k, n in ((1, 2), (2, 3)))
        cam = camera(arqs, P); np.savez(cache, P=P, W=W, cam=cam)
    n = len(P); H, L = cv2.imread(arqs[0], 0).shape; f = cfg["camera"]["foco_px"]; K = np.float64([[f, 0, L / 2], [0, f, H / 2], [0, 0, 1]])
    # o modelo métrico oscila entre quadros: usa a forma mediana da palma, que é rígida
    larg = np.median(np.linalg.norm(W[:, 5] - W[:, 17], axis=1)); esc = cfg["camera"]["largura_palma_m"] / larg
    T, N = np.zeros((n, 3)), np.zeros((n, 3))
    for i in range(n):
        ok, rv, tv = cv2.solvePnP(W[i, PALMA] * esc, P[i, PALMA].astype(np.float64), K, None, flags=cv2.SOLVEPNP_SQPNP); R, _ = cv2.Rodrigues(rv)
        w = W[i] * esc; c = w[[0, 5, 9, 13, 17]].mean(0) * .7 + w[9] * .3; T[i] = R @ c + tv.ravel()
        nn = R @ np.cross(w[5] - w[0], w[17] - w[0]); nn /= np.linalg.norm(nn); N[i] = nn if nn[2] < 0 else -nn
    j = cfg["suavizacao"]
    z = savgol_filter(medfilt(T[:, 2], 5), j["janela_profundidade"], 2)
    c2 = np.stack([savgol_filter(f * T[:, k] / T[:, 2], j["janela_posicao"], 2) for k in (0, 1)], 1)  # suaviza na imagem, onde o erro é medido
    T = np.stack([c2[:, 0] * z / f, c2[:, 1] * z / f, z], 1); N = savgol_filter(N, 21, 2, axis=0); N /= np.linalg.norm(N, axis=1, keepdims=True)
    py = c2[:, 1] + H / 2 - cam[:, 1]; v = np.gradient(py)
    # arremesso: pico de velocidade para cima; ao soltar, a mão já está freando
    picos = [i for i in range(3, n - 3) if v[i] == v[i-3:i+4].min() and v[i] < -cfg["arremesso"]["velocidade_minima_px"]]
    arr = []
    for p in picos:
        s = next(i for i in range(p, n) if v[i] > v[p] * .85); alto = next(i for i in range(s, n) if v[i] >= 0)
        baixo = next((i for i in range(alto + 2, n - 1) if v[i] > 4 and py[i] - py[alto] > .55 * (py[alto:alto + 22].max() - py[alto])), n - 1); arr.append(dict(soltar=s + 1, pegar=baixo + 1))
    arr = cfg["arremessos"] or arr
    json.dump(dict(fps=cfg["fps"], total=n, largura=L, altura=H, foco=f, arremessos=arr, posicao=T.round(5).tolist(), normal=N.round(4).tolist(), pontos=P.round(1).tolist(), camera=cam.round(2).tolist()), open(o.saida, "w"))
    print("arremessos detectados:", arr); print("Z m", z.min().round(3), z.max().round(3), "normal mediana", np.median(N, 0).round(2), "câmera desloc px", np.ptp(cam, 0).round(), "após 150:", np.ptp(cam[150:], 0).round())
    return py, v


if __name__ == "__main__":
    py, v = principal()
    if os.environ.get("VER"): print(" ".join(f"{i+1}:{int(py[i])}" for i in range(150, 360)))
