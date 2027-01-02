"""Sonoplastia da caneta, toda sintetizada (sem amostras de terceiros). Lê os instantes de config/caneta.json.
uso: python3 composicao/sonoplastia_caneta.py video_mudo.mp4 saida.mp4
"""
import json, os, re, subprocess, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SR = 48000; rg = np.random.default_rng(4)
C = json.load(open(R + "/config/caneta.json")); DUR = C["duracao"]; N = int(DUR * SR); V = {k: np.zeros((N + SR * 4, 2)) for k in ("seco", "eco")}
tt = lambda d: np.arange(int(d * SR)) / SR
nota = lambda n: 440 * 2 ** ((n - 69) / 12)
def filtro(x, f, tipo="low", o=2): return sosfilt(butter(o, f, tipo, fs=SR, output="sos"), x)
def tom(f, d): return np.sin(2 * np.pi * np.cumsum(np.broadcast_to(f, len(tt(d)))) / SR)
def ruido(d): return rg.standard_normal(len(tt(d)))
def cauda(x, s=.02): n = min(len(x), int(s * SR)); x = x.copy(); x[-n:] *= np.linspace(1, 0, n); return x
def por(t, x, g, pan=0.0, eco=.2):
    i = int(round(max(0, t) * SR)); x = cauda(x)[:N + SR * 4 - i]; a = (np.clip(pan, -1, 1) + 1) * np.pi / 4; s = np.stack([x * np.cos(a), x * np.sin(a)], 1) * g; V["seco"][i:i + len(x)] += s; V["eco"][i:i + len(x)] += s * eco
def varrido(d, f0, f1, larg=.6):
    x = ruido(d); n = len(x); y = np.zeros(n); c = np.linspace(0, n, 12)
    for f, m in zip(np.geomspace(f0, f1, 12), c): y += filtro(x, [f * (1 - larg / 2), f * (1 + larg / 2)], "band") * np.clip(1 - np.abs(np.arange(n) - m) / (n / 11), 0, 1)
    return y / np.abs(y).max()
def rabisco(t, d, g=.1):
    """Caneta no papel: ruído áspero que pulsa a cada traço."""
    q = tt(d); tr = np.abs(np.sin(2 * np.pi * 5.5 * q + 1.2 * np.sin(2 * np.pi * 1.7 * q))) ** .7; por(t, filtro(ruido(d), [1700, 6200], "band") * tr * np.minimum(1, q / .02) * np.minimum(1, (d - q) / .04), g, .1, .04)
def estalo(t, f, g=.5, pan=0.0):
    """Plástico barato soltando: clique duplo, oco e curto."""
    q = tt(.09)
    for a, v in ((0, 1), (.021, .6)): por(t + a, (filtro(ruido(.09), 2200, "high") * np.exp(-q / .0025) * .8 + tom(f, .09) * np.exp(-q / .011) + .5 * tom(f * 2.63, .09) * np.exp(-q / .006)) * v, g, pan, .06)
def grave(t, n=33, g=.6, d=1.0):
    q = tt(d); por(t, np.tanh(tom(nota(n) * (1 + 2.2 * np.exp(-q / .02)), d) * 2) * np.exp(-q / (d * .32)) * np.minimum(1, q / .002), g, 0, .06)
def piano(t, n, g=.2, pan=0.0, d=2.2):
    q = tt(d); por(t, sum(np.sin(2 * np.pi * nota(n) * h * (1 + .0004 * h * h) * q) * np.exp(-q * (1.3 + h * 1.1)) / h ** 1.35 for h in range(1, 9)) * np.minimum(1, q / .003), g, pan, .45)
def brilho(t, n, g=.06, pan=0.0):
    q = tt(1.6); por(t, sum(np.sin(2 * np.pi * nota(n) * r * q) * np.exp(-q * k) * a for r, k, a in ((1, 3.2, 1), (2.76, 5, .5), (5.4, 8, .25))), g, pan, .8)
def cama(t, notas, d, g=.05):
    q = tt(d)
    for pan, det in ((-.7, .996), (.7, 1.004)): por(t, filtro(sum(((q * nota(n) * det + rg.random()) % 1) * 2 - 1 for n in notas), 900) * np.minimum(1, q / .25) * np.clip((d - q) / .35, 0, 1), g, pan, .5)
def encaixe(t, g=.5):
    """Encaixe pesado e justo: baque abafado com um fio de metal."""
    q = tt(.35); por(t, (tom(150 + 130 * np.exp(-q / .01), .35) * np.exp(-q / .05) + filtro(ruido(.35), [900, 3800], "band") * np.exp(-q / .006) * .7) * 1.0, g, 0, .25); brilho(t, 93, g * .07)

W, E, F, K = C["varredura"], [e["t"] for e in C["etapas"]], C["final"], C["clique"]; DE = E[1] - E[0]; s8 = DE / 8
# --- papel: caneta rabiscando os títulos e peças estalando ---
for i, t in enumerate(.02 + .6 * (1 - np.sqrt(1 - np.linspace(0, .96, 9)))):                                     # a Bic entra rolando: as seis faces batem no papel, cada vez mais devagar
    q = tt(.06); por(t, filtro(ruido(.06), [500, 3800], "band") * np.exp(-q / .007) + .5 * tom(390, .06) * np.exp(-q / .012), .2 * (1 - i / 14), .5 - i * .06, .05)
for a in C["abertura"]: rabisco(a["t"], .45)
rabisco(C["tituloBic"][0]["t"], .4, .08); rabisco(C["tituloBic"][1]["t"], .4)
for i, k in enumerate(C["pecas"]):
    pan = (-.5, -.5, .5, .5, .2, -.2)[i]; estalo(k["t"], (620, 880, 740, 1500, 540, 430)[i], .42, pan); por(k["t"] + .03, varrido(.24, 900, 2600) * np.sin(np.pi * tt(.24) / .24), .07, pan, .05); rabisco(k["t"] + .14, .17, .045)
q = tt(.25); por(C["pecas"][3]["t"] + .32, tom(3100, .25) * np.exp(-q / .05), .07, .5, .3)                     # esfera pousa
for t in np.arange(.0, W["t"] - .7, .4): por(t, filtro(ruido(.05), [3000, 7000], "band") * np.exp(-tt(.05) / .007), .07, -.2 if int(t / .4) % 2 else .2, .03)  # pulso seco de relógio
# --- varredura: sucção, feixe e queda no mundo escuro ---
d = .75; por(W["t"] - d, varrido(d, 300, 6500) * np.linspace(0, 1, len(tt(d))) ** 2.5, .32)
q = tt(W["dur"]); por(W["t"], (varrido(W["dur"], 5200, 500) * .6 + tom(np.geomspace(1400, 180, len(q)), W["dur"]) * .35) * np.sin(np.pi * q / W["dur"]) ** .5, .2, 0, .5)
for v in V.values(): v[:int((W['t'] - .75) * SR)] *= 2.9; v[int((W['t'] - .75) * SR):int(W['t'] * SR)] *= np.linspace(2.9, 1, int(W['t'] * SR) - int((W['t'] - .75) * SR))[:, None]  # papel mais alto, para abrir bem no celular
grave(W["t"], 33, .55, 1.5); cama(W["t"], (45, 52, 57, 60), E[0] - W["t"] + .2, .045)
for i, n in enumerate((81, 84, 88, 91, 93, 96)): brilho(W["t"] + .1 + i * .13, n, .035, -.6 + .24 * i)
# --- cinco etapas, cada uma com oito pulsos: acorde, grave e o som próprio de cada peça ---
acordes = [(45, 57, 60, 64, 71), (41, 57, 60, 65, 72), (48, 55, 64, 67, 74), (43, 59, 62, 67, 74), (45, 57, 64, 69, 76)]
for i, (t, ac) in enumerate(zip(E, acordes)):
    por(t - .28, varrido(.5, 400, 3200) * np.sin(np.pi * tt(.5) / .5) ** 2, .11, (-.4) ** (i % 2), .3); grave(t, ac[0] - 12, .62, .95); grave(t + 4 * s8, ac[0] - 12, .3, .6); cama(t, ac[:4], DE + .1, .05)
    for j, n in enumerate(ac): piano(t + j * .012, n, .15, -.4 + .2 * j)
    for j in range(8):
        o = t + j * s8; por(o, filtro(ruido(.05), 7500, "high", 4) * np.exp(-tt(.05) / .012), .07 if j % 2 else .045, .25, .1)
        if j: piano(o, ac[1 + (j * 2) % 4] + 12, .055, .3 * (-1) ** j)
    q = tt(.14); por(t + .5, filtro(ruido(.14), [1100, 5200], "band") * np.exp(-q / .03), .16, 0, .35)
q = tt(.5); por(E[0] + .2, filtro(ruido(.5), [4200, 9000], "band") * np.sin(np.pi * q / .5) * np.abs(np.sin(2 * np.pi * 7 * q)), .05, .2, .4); brilho(E[0] + .45, 100, .05)  # ouro sendo polido
encaixe(E[1] + .33, .35); encaixe(E[1] + .55, .5)
for j in range(3): brilho(E[2] + .45 + j * .09, (88, 91, 95)[j], .075, (-.4, 0, .4)[j])                                                  # três anéis
encaixe(E[3] + .5, .5); brilho(E[3] + .52, 88, .08); brilho(E[3] + .6, 95, .06)
por(K - .32, varrido(.32, 500, 4000) * np.linspace(0, 1, len(tt(.32))) ** 2, .2); encaixe(K, .95); grave(K, 33, .7, .9)                     # a tampa fecha
# --- final ---
cama(F["t"], (41, 48, 57, 60), F["t2"] - F["t"] + .05, .05); cama(F["t2"], (45, 52, 57, 64), DUR - F["t2"] + .3, .055)
grave(F["t"], 29, .5, 1.2); rabisco(F["t"] + .35, .32, .09)
for j, n in enumerate((53, 60, 64, 69)): piano(F["t"] + .75 + j * .015, n, .15, -.3 + .2 * j)
rabisco(F["t2"], .4, .09); grave(F["t2"] + .5, 33, .75, 1.9); brilho(F["t2"] + .5, 93, .07)
for j, n in enumerate((45, 52, 57, 64, 69, 76)): piano(F["t2"] + .5 + j * .02, n, .17, -.5 + .2 * j, 2.6)
# --- sala, volume e exportação ---
t = tt(1.8); sala = rg.standard_normal((len(t), 2)) * np.exp(-t / .38)[:, None]; sala = np.stack([filtro(filtro(sala[:, c], 5500), 250, "high") for c in (0, 1)], 1); sala /= np.sqrt((sala ** 2).sum(0))
mix = (V["seco"] + .55 * np.stack([fftconvolve(V["eco"][:, c], sala[:, c])[:len(V["eco"])] for c in (0, 1)], 1))[:N]; mix = np.stack([filtro(mix[:, c], 28, "high") for c in (0, 1)], 1)
mix = np.tanh(mix / np.abs(mix).max() * 1.9); mix[-int(.35 * SR):] *= np.linspace(1, 0, int(.35 * SR))[:, None]
wav = sys.argv[2] + ".wav"; wavfile.write(wav, SR, (mix / np.abs(mix).max() * .8 * 32767).astype(np.int16))
med = subprocess.run(["ffmpeg", "-hide_banner", "-i", wav, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr; lufs = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", med)[-1])
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", sys.argv[1], "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", f"volume={-14 - lufs:.2f}dB,aresample=192000,alimiter=limit=0.74:level=0:attack=2:release=60,aresample=48000", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", sys.argv[2]], check=True); os.remove(wav)
