"""Sonoplastia do ciborgue, toda sintetizada aqui (sem amostras de terceiros). Lê os instantes de config/ciborgue.json.

uso: python3 composicao/sonoplastia.py video_sem_som_novo.mp4 saida.mp4
"""
import json, os, re, subprocess, sys
import numpy as np
from scipy.io import wavfile
from scipy.ndimage import minimum_filter1d
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SR = 48000; rg = np.random.default_rng(7)
TOM = -3; AF = 2 ** (TOM / 12)  # música três semitons abaixo: si menor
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
    impacto(s + .02, .35); por(s + .2, filtro(ruido(.05), 3200, "high") * env(.05, .0005, .008), .13, p)
    sino(s + .06, [587.3, 698.5, 880.0, 1174.7][i % 4] * AF, p, .08)
    frase = k["frase"]; troca = C["cards"][i + 4]["inicio"] if i + 4 < len(C["cards"]) else T["saida_inicio"]
    if k["tipo"] == "alerta":
        for q in range(4): por(s + .12 + q * .13, filtro(np.sign(tom(620 if q % 2 else 880, .12)), 2800) * env(.12, .004, .1), .06, p, .5)     # sirene curta
    if k["tipo"] == "martelo":
        for q, v in ((.1, 1), (.32, 1.25)): por(s + q, (tom(240 + 260 * np.exp(-tt(.25) / .008), .25) + .5 * tom(610, .25) * env(.25, .001, .02)) * env(.25, .001, .045) + filtro(ruido(.25), 2500) * env(.25, .0005, .008), .34 * v, p, 1.1)  # martelo do juiz
    if k["tipo"] == "bateria":
        por(s + .15, tom(np.geomspace(700, 90, len(tt(.6))), .6, .8) * env(.6, .01, .5), .10, p, .4)                      # energia acabando
        for q in (.62, .76): por(s + q, filtro(np.sign(tom(392, .09)), 1800) * env(.09, .003, .07), .06, p, .3)
    if k["tipo"] == "mensagens":
        for j, dt in enumerate((.42, .6, .74, .86, .96)): sino(s + dt, 1318.5 * (1 + .122 * (j % 2)), p, .055, .5)  # notificações chegando
    if k["tipo"] == "contador":
        for u in np.linspace(0, 1, 26)[1:]: por(s + .3 + 1.3 * (1 - (1 - u) ** (1 / 3)), tom(2100, .02) * env(.02, .0005, .004), .035, p)
    if k["tipo"] != "relogio":
        v = 17 if k["tipo"] == "digitando" else 60 if s > 5 else 34
        for j in range(len(frase)): tecla(s + .25 + (j + 1) / v, p, .075 if v == 17 else .04)
        if v == 17: sino(s + .25 + len(frase) / v + .12, 1174.7, p, .09); sino(s + .25 + len(frase) / v + .2, 1568, p, .07)
    else:
        for q in (0, .16): por(s + .3 + q, filtro(np.sign(tom(740, .1)), 2600) * env(.1, .004, .08), .06, p, .4)  # alerta de prazo
        n = 0
        while s + .3 + n < troca:                                                 # tique-taque
            por(s + .3 + n, filtro(ruido(.03), [2400, 5200], "band") * env(.03, .0005, .005), .34, p, .3); por(s + .8 + n, filtro(ruido(.03), [1300, 3000], "band") * env(.03, .0005, .006), .26, p, .3) if s + .8 + n < troca else None; n += 1
# --- saída: tudo é sugado de volta e desliga ---
s, d = T["saida_inicio"], T["saida_duracao"]; g = np.linspace(0, 1, len(tt(d + .1))) ** 2.4
por(s - .1 + .05, varrido(d + .1, 350, 6500) * g, .34, 0, .1); por(s - .05, tom(np.geomspace(180, 1500, len(g)), d + .1, 1.2) * g, .10, 0, .1)
impacto(s + d + .02, .85); por(s + d + .02, tom(np.geomspace(900, 70, len(tt(.45))), .45, .6) * env(.45, .003, .14), .10, 0, .4)

# --- música: trap sombrio original em ré menor; cada card cai em um tempo forte (141 BPM, meio tempo) ---
passo = C["cards"][1]["inicio"] - C["cards"][0]["inicio"]; ini = C["cards"][0]["inicio"]; s16 = passo / 8; t = np.arange(N + SR * 4) / SR; M = "musica"; final = s + d + .02
nota = lambda n: 440 * 2 ** ((n + TOM - 69) / 12)                                                  # número MIDI -> Hz
serra = lambda f, d: ((tt(d) * f + rg.random()) % 1) * 2 - 1
def grave(b, n, dur, g=.46, ate=None):
    """808: seno longo com ataque de bumbo e saturação, para também soar em caixa pequena."""
    q = tt(dur); f = nota(n) * (1 + 2.6 * np.exp(-q / .018)); f = f if ate is None else f * (nota(ate) / nota(n)) ** np.clip((q - dur * .55) / (dur * .3), 0, 1)
    x = np.tanh(tom(f, dur) * 3.4 * np.exp(-q / 1.1)) + .55 * tom(f / 2, dur) * np.exp(-q / .9) * np.minimum(1, q / .02); x = filtro(x + .45 * np.tanh(filtro(x, 160, "high") * 4), 3400); por(b, x * np.minimum(1, q / .002) * np.clip((dur - q) / .03, 0, 1), g, 0, .02, M)
def metal(b, notas, dur, g=.3):
    """Metais em uníssono desafinado, com o filtro abrindo no ataque."""
    for pan, det in ((-.7, .994), (0, 1.0), (.7, 1.006)):
        x = sum(serra(nota(n) * det * w, dur) for n in notas for w in (1, 1.003)); q = tt(dur); ab = np.exp(-q / (dur * .3)); x = filtro(x, 420) * (1 - ab) + filtro(x, 5200) * ab
        por(b, np.tanh(x * .8) * np.minimum(1, q / .012) * np.exp(-q / (dur * .5)) * np.clip((dur - q) / .05, 0, 1), g, pan, .35, M)
def piano(b, n, g=.2, pan=0.0):
    q = tt(1.5); x = sum(np.sin(2 * np.pi * nota(n) * h * (1 + .0004 * h * h) * q) * np.exp(-q * (1.8 + h * 1.3)) / h ** 1.25 for h in range(1, 9)); por(b, x * np.minimum(1, q / .002) * np.clip((1.5 - q) / .1, 0, 1) + filtro(ruido(1.5), 1800) * np.exp(-q / .006) * .15, g, pan, .6, M)
def caixa(b, g=.72):
    q = tt(.3); por(b, np.tanh(tom(185 + 120 * np.exp(-q / .012), .3) * np.exp(-q / .06) * 1.6) * .6 + filtro(ruido(.3), 1400, "high") * np.exp(-q / .075) * .55, g, 0, .3, M); por(b, filtro(ruido(.2), 3500, 'high') * np.exp(-tt(.2) / .05), g * .55, 0, .3, M)
    for a_ in (0, .011, .023): por(b + a_, filtro(ruido(.16), [900, 5200], "band") * np.exp(-tt(.16) / (.01 if a_ < .02 else .06)), g * .55, .25 * (-1) ** int(a_ * 100), .4, M)
def chimbal(b, g=.09, aberto=False): e = .13 if aberto else .022; por(b, filtro(ruido(e * 4), 7500, "high", 4) * np.exp(-tt(e * 4) / e), g * 1.9, .2, .05, M)

def tambor(b, g=.5, pan=0.0):
    q = tt(1.1); por(b, np.tanh((tom(52 + 70 * np.exp(-q / .03), 1.1) * np.exp(-q / .28) + filtro(ruido(1.1), [90, 700], 'band') * np.exp(-q / .05)) * 1.8) * np.clip((1.1 - q) / .1, 0, 1), g, pan, .75, M)
def trailer(b, n, dur, g=.5):
    """Metal gigante de trailer: oitavas graves com distorção, filtro que abre e fecha e afinação que cede."""
    q = tt(dur); ab = np.minimum(1, q / .05) * np.exp(-q / (dur * .38)); cede = 1 - .012 * (q / dur)
    for pan, det in ((-.8, .992), (0, 1.0), (.8, 1.008)):
        x = sum(((np.cumsum(nota(m) * det * cede) / SR + rg.random()) % 1 * 2 - 1) * v for m, v in ((n - 12, .8), (n, 1), (n + 7, .45), (n + 12, .6)))
        x = np.tanh(x * 1.5); x = filtro(x, 240) * (1 - ab) + (filtro(x, 900) + .5 * filtro(x, 2800)) * ab; por(b, x * np.minimum(1, q / .015) * np.exp(-q / (dur * .45)) * np.clip((dur - q) / .08, 0, 1), g / 2.2, pan, .6, M)
def coro(b, notas, dur, g=.12):
    q = tt(dur)
    for pan, det in ((-.6, .995), (.6, 1.005)):
        x = sum(serra(nota(n) * det * (1 + .0025 * j), dur) for n in notas for j in (-1, 1)); x = filtro(x, [420, 760], "band") * 1.2 + filtro(x, [950, 1250], "band") * .7
        por(b, x * np.minimum(1, q / .25) * np.clip((dur - q) / .25, 0, 1), g, pan, .8, M)

# introdução: piano solo, coro grave e rufo até a batida cair
for q, n in ((0, 62), (3, 65), (6, 63), (9, 62), (12, 57)): piano(a + .1 + q * s16, n, .24, -.2); piano(a + .1 + q * s16, n - 12, .16, .2)
trailer(a, 26, 1.65, .6); coro(a + .4, (50, 53, 57), 1.2, .10); tambor(a, .55)
for q, v in ((.85, .3), (1.06, .35), (1.27, .45), (1.38, .5)): tambor(a + q, v, (-1) ** int(q * 100) * .4)
for q in range(10): caixa(ini - .1 - (10 - q) * s16 / 2, .05 + .02 * q)
por(ini - .75, varrido(.68, 400, 7000) * np.linspace(0, 1, len(tt(.68))) ** 2, .3, 0, .2, M)
# batida
melodia = [(0, 62), (3, 57), (6, 63), (8, 62), (11, 58), (14, 57)]; base = [[(0, 38, 5, None), (6, 38, 3, None), (10, 41, 6, 39)], [(0, 34, 7, None), (7, 34, 3, None), (10, 33, 6, 38)]]; b = 0
while ini + b * 16 * s16 < s:
    o = ini + b * 16 * s16; vai = lambda q: o + q * s16 < s - .05
    for q, n, dur, ate in base[b % 2]:
        if vai(q): grave(o + q * s16, n, min(dur * s16, s - o - q * s16), ate=ate)
    if vai(8): caixa(o + 8 * s16)
    for q, n in melodia:
        if vai(q): piano(o + q * s16, n, .22, -.3 + .1 * (q % 7)); piano(o + q * s16, n - 12, .13, .25)
    for q in range(16):
        if not vai(q): continue
        if q in ((7, 14, 15) if b % 2 == 0 else (5, 13, 15)):
            for r in range(3): chimbal(o + (q + r / 3) * s16, .06 + .025 * r)
        elif q % 2 == 0: chimbal(o + q * s16, .10 if q % 4 == 0 else .075, q == 10)
    coro(o, [(50, 57, 62, 65), (46, 53, 58, 62)][b % 2], min(16 * s16, s - o), .11)
    for q, v in ((0, .5), (6, .28), (7, .34), (12, .3), (14, .4), (15, .45)):
        if vai(q): tambor(o + q * s16, v, -.5 + .2 * (q % 6))
    b += 1
for i, k in enumerate(C["cards"]): metal(k["inicio"], [(26, 38, 50, 57), (26, 38, 53, 58), (22, 34, 50, 58), (21, 33, 49, 57)][i % 4], .8, .2); trailer(k["inicio"], [26, 26, 22, 21][i % 4], .95, .5 + .03 * i)
# silêncio na sucção e pancada final, com o grave despencando
trilhas[M] *= np.where(t < s, 1, np.clip(1 - (t - s) / .04, 0, 1))[:, None]
grave(final, 38, min(.6, DUR - final), .8, 26); trailer(final, 26, .6, .9); tambor(final, .9); metal(final, (26, 38, 45, 50), .6, .42); caixa(final, .45)
trilhas[M] += filtro((rg.random(len(t)) > .99985) * rg.normal(0, 1, len(t)), [900, 6000], "band")[:, None] * .25 * (t < s)[:, None]  # chiado de vinil

# --- sala, mixagem e nível de entrega (-12 LUFS, pico -1 dBTP) ---
d = 3.4; ir = np.stack([filtro(filtro(ruido(d), 4200), 140, "high") * np.exp(-tt(d) / .75) for _ in range(2)], 1); ir /= np.sqrt((ir ** 2).sum(0))
eco = np.stack([fftconvolve(trilhas["eco"][:, c], ir[:, c])[: len(t)] for c in (0, 1)], 1)
# o grave cede espaço: no celular só se ouve acima de uns 250 Hz
mus = np.stack([trilhas["musica"][:, c] - .2 * filtro(trilhas["musica"][:, c], 90) for c in (0, 1)], 1)
m = (mus + trilhas["efeitos"] * 1.5 + eco * .75)[:N]; m = np.stack([filtro(m[:, c], 28, "high") for c in (0, 1)], 1); m += .8 * np.stack([filtro(m[:, c], 2200, "high") for c in (0, 1)], 1); m /= np.sqrt((m ** 2).mean())  # brilho
def master(x, g):
    """Saturação suave e limitador com antecipação, medido em 4x para segurar o pico real."""
    x = np.tanh(x * g) ; x4 = resample_poly(x, 4, 1, axis=0); pico = np.abs(x4).max(1)[: len(x) * 4].reshape(-1, 4).max(1)
    r = minimum_filter1d(np.minimum(1, .80 / (pico + 1e-9)), 289); r = np.convolve(np.pad(r, 72, "edge"), np.hanning(145) / np.hanning(145).sum(), "valid"); return x * r[:, None]
m[-int(.12 * SR):] *= np.linspace(1, 0, int(.12 * SR))[:, None]; bruto = R + "/trabalho/ciborgue/som.wav"; 
medir = lambda f, fl="": (lambda o: (float(re.findall(r"I:\s+(-?[\d.]+) LUFS", o)[-1]), float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", o)[-1])))(subprocess.run(["ffmpeg", "-hide_banner", "-i", f, "-map", "0:a", "-af", fl + "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr)
g = .3
for _ in range(7): wavfile.write(bruto, SR, master(m, g).astype(np.float32)); g *= 10 ** ((-12 - medir(bruto)[0]) / 20)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", sys.argv[1], "-i", bruto, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-movflags", "+faststart", sys.argv[2]], check=True)
print("LUFS, pico dBTP:", medir(sys.argv[2]), "| no celular (acima de 250 Hz):", medir(sys.argv[2], "highpass=f=250,highpass=f=250,"), "| ganho", round(g, 2))
