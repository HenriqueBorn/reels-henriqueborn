"""Sonoplastia do ciborgue, toda sintetizada aqui (sem amostras de terceiros). Lê os instantes de config/ciborgue.json.

uso: python3 composicao/sonoplastia.py video_sem_som_novo.mp4 saida.mp4
"""
import json, os, re, subprocess, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SR = 48000; rg = np.random.default_rng(7)
C = json.load(open(R + "/config/ciborgue.json")); T = C["tempo"]
DUR = float(subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=duration", "-of", "csv=p=0", sys.argv[1]]))
N = int(DUR * SR); trilhas = {k: np.zeros((N + SR * 4, 2)) for k in ("musica", "efeitos", "eco")}

tt = lambda d: np.arange(int(d * SR)) / SR
def filtro(x, f, tipo="low", o=2): return sosfilt(butter(o, f, tipo, fs=SR, output="sos"), x)
def tom(f, d, fm=0, razao=2.0):
    f = np.broadcast_to(f, len(tt(d))); p = 2 * np.pi * np.cumsum(f) / SR; return np.sin(p + fm * np.sin(p * razao))
def ruido(d): return rg.standard_normal(len(tt(d)))
def env(d, a, q): t = tt(d); return np.minimum(1, t / a) * np.exp(-t / q) * np.minimum(1, (d - t) / .01)
def varrido(d, f0, f1, larg=.5):
    """Ruído com faixa que sobe ou desce (assobio de ar), por blocos cruzados."""
    x = ruido(d); n = len(x); y = np.zeros(n); fs = np.geomspace(f0, f1, 14); c = np.linspace(0, n, 14)
    for f, m in zip(fs, c): y += filtro(x, [f * (1 - larg / 2), f * (1 + larg / 2)], "band") * np.clip(1 - np.abs(np.arange(n) - m) / (n / 13), 0, 1)
    return y / (np.abs(y).max() + 1e-9)
def por(t, x, g, pan=0.0, eco=.25, trilha="efeitos"):
    i = int(round(t * SR)); x = x[: max(0, len(trilhas[trilha]) - i)]; a = (np.clip(pan, -1, 1) + 1) * np.pi / 4; s = np.stack([x * np.cos(a), x * np.sin(a)], 1) * g
    trilhas[trilha][i:i + len(x)] += s; trilhas["eco"][i:i + len(x)] += s * eco

def impacto(t, g=1.0):
    d = 1.3; f = 42 + 95 * np.exp(-tt(d) / .045); por(t, np.tanh(tom(f, d) * env(d, .002, .2) * 1.8), .34 * g, 0, .03, 'musica'); por(t, filtro(ruido(.12), 2500) * env(.12, .001, .02) + .5 * filtro(np.tanh(tom(f * 3.2, d) * 3), 300, 'high')[: len(tt(.12))] * env(.12, .001, .04), .16 * g)
def tecla(t, pan, g=.05):
    d = .035; por(t, filtro(ruido(d), [1800, 6500], "band") * env(d, .0005, .006) + .35 * tom(rg.uniform(1900, 2300), d) * env(d, .0005, .005), g * 2.6 * rg.uniform(.75, 1.15), pan, .12)
def sino(t, f, pan, g=.12, d=1.4): por(t, tom(f, d, 1.6 * np.exp(-tt(d) / .12), 3.01) * env(d, .002, .3) + .4 * tom(f * 2, d) * env(d, .002, .16), g * .65, pan, .55)

# --- varredura: energia liga, desce pela pessoa e trava ---
a, dv = T["varredura_inicio"], T["varredura_duracao"]
por(0, varrido(a + .05, 300, 2600) * np.linspace(0, 1, len(tt(a + .05))) ** 2, .16); impacto(a, .7)
t = tt(dv); mov = np.sin(np.pi * t / dv) ** .6
por(a, (tom(np.geomspace(1250, 260, len(t)), dv, .8, 1.5) * .5 + varrido(dv, 5200, 700, .35) * .7) * mov * (.72 + .28 * np.sign(np.sin(2 * np.pi * 26 * t))), .15, 0, .35)
z = tt(dv + .1); por(a, filtro(np.sign(np.sin(2 * np.pi * 73.4 * z)) * np.linspace(.2, 1, len(z)) * np.minimum(1, (dv + .1 - z) / .05), 420), .05, eco=.1)
for k in range(int(len(C["etiqueta"]["linha"]))): tecla(a + .3 + k / 24, -.45, .035)
sino(a + .5, 1174.7, .2, .07); sino(a + .58, 1760, .2, .06)                                  # olho biônico acende
por(a + .35, tom(np.geomspace(500, 2400, len(tt(.22))), .22, .5) * env(.22, .02, .12), .05, .2)
# --- cards: sopro, clique de encaixe e uma nota por pensamento (ré menor) ---
for i, k in enumerate(C["cards"]):
    s, p = k["inicio"], (.5 if i % 2 else -.5); por(s - .16, varrido(.42, 500, 4200) * np.sin(np.pi * tt(.42) / .42) ** 2, .17, p * .6)
    impacto(s + .06, .5); por(s + .2, filtro(ruido(.05), 3200, "high") * env(.05, .0005, .008), .13, p)
    sino(s + .06, [587.3, 698.5, 880.0, 1046.5][i], p, .13)
    frase = k["frase"]
    if k["tipo"] == "mensagens":
        for j, dt in enumerate((.42, .6, .74, .86, .96)): sino(s + dt, 1318.5 * (1 + .122 * (j % 2)), p, .055, .5)  # notificações chegando
    if k["tipo"] == "contador":
        for u in np.linspace(0, 1, 26)[1:]: por(s + .3 + 1.3 * (1 - (1 - u) ** (1 / 3)), tom(2100, .02) * env(.02, .0005, .004), .035, p)
    if k["tipo"] != "relogio":
        v = 17 if k["tipo"] == "digitando" else 34
        for j in range(len(frase)): tecla(s + .25 + (j + 1) / v, p, .075 if v == 17 else .04)
        if v == 17: sino(s + .25 + len(frase) / v + .12, 1174.7, p, .09); sino(s + .25 + len(frase) / v + .2, 1568, p, .07)
    else:
        for q in (0, .16): por(s + .3 + q, filtro(np.sign(tom(740, .1)), 2600) * env(.1, .004, .08), .06, p, .4)  # alerta de prazo
        n = 0
        while s + .3 + n < T["saida_inicio"]:                                                 # tique-taque
            por(s + .3 + n, filtro(ruido(.03), [2400, 5200], "band") * env(.03, .0005, .005), .34, p, .3); por(s + .8 + n, filtro(ruido(.03), [1300, 3000], "band") * env(.03, .0005, .006), .26, p, .3) if s + .8 + n < T["saida_inicio"] else None; n += 1
# --- saída: tudo é sugado de volta e desliga ---
s, d = T["saida_inicio"], T["saida_duracao"]; g = np.linspace(0, 1, len(tt(d + .1))) ** 2.4
por(s - .1 + .05, varrido(d + .1, 350, 6500) * g, .34, 0, .1); por(s - .05, tom(np.geomspace(180, 1500, len(g)), d + .1, 1.2) * g, .10, 0, .1)
impacto(s + d + .02, .85); por(s + d + .02, tom(np.geomspace(900, 70, len(tt(.45))), .45, .6) * env(.45, .003, .14), .10, 0, .4)

# --- música: pulso grave no andamento dos cards, base em ré menor ---
passo = C["cards"][1]["inicio"] - C["cards"][0]["inicio"]; fim = s + d; ini = C["cards"][0]["inicio"]; t = np.arange(N + SR * 4) / SR
sobe = np.clip((t - .3) / 1.7, 0, 1) ** 1.5 * np.clip((fim - t) / .06, 0, 1)
for lado, det in ((0, .997), (1, 1.003)):
    x = sum(((t * f * det * m + rg.random()) % 1 * 2 - 1) * v for f, v in ((73.42, .5), (110, .3), (146.83, .28), (174.61, .2), (220, .12)) for m in (1, 1.004))
    esc, cla = filtro(x, 260), filtro(x, 1300); cresce = np.clip((t - ini) / (s - ini), 0, 1); trilhas["musica"][:, lado] += (esc * (1 - cresce) + (.55 * esc + .5 * cla) * cresce) * sobe * .075
bomba = np.ones(len(t)); k = 0
while ini + k * passo / 2 < s:
    b = ini + k * passo / 2
    if k % 2 == 0:
        f = 48 + 70 * np.exp(-tt(.4) / .03); por(b, np.tanh(tom(f, .4) * env(.4, .002, .13) * 1.6), .26, 0, .03, "musica"); j = int(b * SR); u = tt(passo); bomba[j:j + len(u)] *= 1 - .5 * np.exp(-u / .13)
    por(b, filtro(((tt(.2) * [73.42, 73.42, 87.31, 73.42, 110, 87.31, 73.42, 65.41][k % 8]) % 1) * 2 - 1, 380 + 60 * k) * env(.2, .004, .08), .13, 0, .05, "musica")
    por(b + passo / 4, filtro(ruido(.04), 7000, "high") * env(.04, .001, .012), .03, .25 * (-1) ** k, .15, "musica"); k += 1
trilhas["musica"] *= bomba[:, None]

# --- sala, mixagem e nível de entrega (-14 LUFS, pico -1 dBTP) ---
d = 1.5; ir = np.stack([filtro(filtro(ruido(d), 5500), 250, "high") * np.exp(-tt(d) / .32) for _ in range(2)], 1); ir /= np.sqrt((ir ** 2).sum(0))
eco = np.stack([fftconvolve(trilhas["eco"][:, c], ir[:, c])[: len(t)] for c in (0, 1)], 1)
# o grave cede espaço: no celular só se ouve acima de uns 250 Hz
mus = trilhas["musica"]; mus = np.stack([mus[:, c] - .45 * filtro(mus[:, c], 130) for c in (0, 1)], 1)
m = (mus + trilhas["efeitos"] * 2.1 + eco * 1.1)[:N]; m = np.stack([filtro(m[:, c], 28, "high") for c in (0, 1)], 1); m = np.tanh(m / np.abs(m).max() * 2.0)
m[-int(.12 * SR):] *= np.linspace(1, 0, int(.12 * SR))[:, None]; bruto = R + "/trabalho/ciborgue/som.wav"; wavfile.write(bruto, SR, (m * .8).astype(np.float32))
medir = lambda f, fl="": (lambda o: (float(re.findall(r"I:\s+(-?[\d.]+) LUFS", o)[-1]), float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", o)[-1])))(subprocess.run(["ffmpeg", "-hide_banner", "-i", f, "-map", "0:a", "-af", fl + "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr)
ganho = 0.0; corr = lambda g: f"volume={g:.2f}dB,aresample=192000,alimiter=limit=0.84:attack=2:release=60:level=false,aresample=48000,"
for _ in range(4): ganho += -14 - medir(bruto, corr(ganho))[0]
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", sys.argv[1], "-i", bruto, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", corr(ganho).rstrip(","), "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", sys.argv[2]], check=True)
print("LUFS, pico dBTP:", medir(sys.argv[2]), "| no celular (acima de 250 Hz):", medir(sys.argv[2], "highpass=f=250,highpass=f=250,"))
