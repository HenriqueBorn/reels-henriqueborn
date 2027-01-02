import {useEffect, useState} from 'react';
import {AbsoluteFill, Easing, Img, continueRender, delayRender, staticFile, useCurrentFrame} from 'remotion';
import C from '../config/caneta.json';
import {Id} from './canetas3d';
import {rampa} from './dados';
import {ALTURA_PAPEL, divisa, linha, sai, vaivem} from './movimento-caneta';

/** Junta os quadros do Blender (public/caneta/papel e /noite) com as letras. */
const TINTA = '#1b3a9e', OURO = '#e8bf74', CREME = '#fff8ec', W = C.varredura, F = C.final.t, E0 = C.etapas[0].t, PX = 1920 / ALTURA_PAPEL;
/** Linha k da pauta do caderno, em px (0 = meio da folha). */
const pauta = (k: number) => 960 + k * 0.8 * PX;
const PE: Record<Id, [number, number]> = {tampa: [-4.9, 1], tampinha: [-4.9, 8], corpo: [-1.9, 9], carga: [1.45, 8], ponta: [4.75, 0], esfera: [4.75, 6]};
const PE_MONT: Record<Id, [number, number]> = {tampa: [178, 985], tampinha: [178, 1390], corpo: [400, 1410], carga: [640, 1210], ponta: [880, 915], esfera: [880, 1370]};

const Mao: React.FC<{texto: string; t: number; ini: number; fim?: number; tam: number; x: number; base: number; larg?: number; vel?: number}> = ({texto, t, ini, fim = 99, tam, x, base, larg = 940, vel = 0.4}) => {
  if (t < ini || t >= fim) return null; const k = rampa(t, ini, vel, Easing.linear), L = 1.6 * PX;
  return <div style={{position: 'absolute', left: x - larg / 2, top: base - L / 2 - tam * 0.27, width: larg, textAlign: 'center', fontFamily: 'Gochi', fontSize: tam, lineHeight: `${L}px`, color: TINTA, textWrap: 'balance', mixBlendMode: 'multiply'}}>{[...texto].map((c, i) => <span key={i} style={{opacity: 0.94 * Math.max(0, Math.min(1, k * (texto.length + 3) - i))}}>{c}</span>)}</div>;
};
const Serif: React.FC<{texto: string; t: number; ini: number; fim?: number; tam: number; y: number; x?: number; larg?: number; cor?: string; fina?: boolean}> = ({texto, t, ini, fim = 99, tam, y, x = 540, larg = 960, cor = CREME, fina}) => {
  if (t < ini || t >= fim) return null; const s = 1 - rampa(t, fim - 0.12, 0.12, Easing.linear);
  return <div style={{position: 'absolute', left: x - larg / 2, top: y, width: larg, textAlign: 'center', fontFamily: fina ? 'Jost' : 'Bodoni', fontSize: tam, lineHeight: 1.12, color: cor, opacity: s, textWrap: 'balance', textShadow: '0 2px 14px rgba(40,0,6,.6)'}}>{texto.split(' ').map((w, i) => { const k = rampa(t, ini + i * 0.03, 0.28, sai); return <span key={i} style={{display: 'inline-block', whiteSpace: 'pre', opacity: k, translate: `0 ${(1 - k) * 0.4 * tam}px`}}>{w}{' '}</span>; })}</div>;
};
const Foto: React.FC<{mundo: string; f: number}> = ({mundo, f}) => <Img src={staticFile(`caneta/${mundo}/${String(f).padStart(4, '0')}.png`)} style={{position: 'absolute', width: 1080, height: 1920}} />;
const useFontes = () => { const [ok, set] = useState(false); const [h] = useState(() => delayRender('fontes')); useEffect(() => { Promise.all(([['Gochi', 'gochi'], ['Bodoni', 'bodoni-b'], ['Jost', 'jost']] as const).map(([f, a]) => new FontFace(f, `url(${staticFile(`fontes/${a}.woff2`)})`).load().then((x) => document.fonts.add(x)))).then(() => { set(true); continueRender(h); }); }, [h]); return ok; };

export const Caneta: React.FC = () => {
  const f = useCurrentFrame(), t = f / C.fps, ok = useFontes(); if (!ok) return null;
  const ly = t < W.t ? 0 : t >= W.t + W.dur ? 1920 : 960 - (linha(t) + 0.15) * PX, fim = t >= F, R = C.final, dx = divisa(t), g = rampa(t, R.t2 + 0.25, 0.6, vaivem);
  // chave por quadro: remonta tudo, senão o Chromium às vezes deixa restos do texto anterior
  return <AbsoluteFill key={f} style={{backgroundColor: '#070708', overflow: 'hidden', willChange: 'transform'}}>
    {t >= W.t ? <AbsoluteFill><Foto mundo="noite" f={f} /><AbsoluteFill style={{background: 'radial-gradient(75% 60% at 50% 52%, transparent 40%, rgba(30,0,4,.45) 100%)'}} />
      {t < E0 ? <><Serif texto={C.tituloMont} t={t} ini={W.t} fim={E0} tam={88} y={205} larg={1000} />{C.pecas.map((k) => <Serif key={k.id} texto={k.nomeMont} t={t} ini={W.t} fim={E0} tam={60} x={PE_MONT[k.id as Id][0]} y={PE_MONT[k.id as Id][1]} larg={320} fina />)}</> : null}</AbsoluteFill> : null}
    {t < W.t + W.dur ? <AbsoluteFill style={{clipPath: `inset(${ly}px 0 0 0)`, isolation: 'isolate'}}><Foto mundo="papel" f={f} />
      {C.abertura.map((a, i) => <Mao key={i} texto={a.texto} t={t} ini={a.t} fim={C.tituloBic[0].t} tam={94} x={560} base={pauta(-11 + 2 * i)} vel={0.45} />)}
      {C.tituloBic.map((a, i) => <Mao key={i} texto={a.texto} t={t} ini={a.t} fim={a.ate} tam={i ? 86 : 104} x={560} base={pauta(i ? -12 : -10)} larg={i ? 820 : 960} />)}
      {C.pecas.map((k) => { const [x, l] = PE[k.id as Id], px = 540 + x * PX; return <div key={k.id}><Mao texto={k.nome} t={t} ini={k.t + 0.12} tam={64} x={px} base={pauta(l)} larg={340} vel={0.18} /><Mao texto={k.nota} t={t} ini={k.t + 0.26} tam={46} x={px} base={pauta(l + 1)} larg={340} vel={0.2} /></div>; })}</AbsoluteFill> : null}
    {t >= W.t && t < W.t + W.dur ? <><div style={{position: 'absolute', left: 0, right: 0, top: ly - 150, height: 300, background: 'linear-gradient(180deg, transparent, rgba(255,196,104,.16) 30%, rgba(255,222,160,.55) 49.5%, rgba(255,222,160,.55) 50.5%, rgba(255,196,104,.16) 70%, transparent)', mixBlendMode: 'screen'}} /><div style={{position: 'absolute', left: 0, right: 0, top: ly - 2, height: 4, background: '#fff6df', boxShadow: '0 0 18px 4px #ffcf7d'}} /></> : null}
    {t >= E0 && !fim ? <div style={{position: 'absolute', inset: '0 0 auto 0', height: 700, opacity: rampa(t, E0, 0.3), background: 'linear-gradient(180deg, rgb(98,16,24) 0%, rgba(98,16,24,.96) 72%, rgba(98,16,24,0))'}} /> : null}
    {C.etapas.map((e, i) => { const a = C.etapas[i + 1]?.t ?? F; return <div key={i}><Serif texto={e.palavra} t={t} ini={e.t + 0.1} fim={a} tam={184} y={236} /><Serif texto={e.nota} t={t} ini={e.t + 0.2} fim={a} tam={64} y={458} larg={1020} fina /></div>; })}
    {t >= E0 && !fim ? <div style={{position: 'absolute', top: 196, left: 290, width: 500, display: 'flex', gap: 14}}>{C.etapas.map((e, i) => <div key={i} style={{flex: 1, height: 8, borderRadius: 4, background: 'rgba(255,248,236,.28)', overflow: 'hidden'}}><div style={{width: `${100 * Math.max(0, Math.min(1, (t - e.t) / ((C.etapas[i + 1]?.t ?? F) - e.t)))}%`, height: 8, background: OURO}} /></div>)}</div> : null}
    {fim ? <AbsoluteFill style={{clipPath: `inset(0 ${1080 - dx}px 0 0)`}}><AbsoluteFill style={{translate: `${-540 * (1 - rampa(t, F, 0.6, vaivem)) - 40 * g}px 0`, isolation: 'isolate'}}><Foto mundo="papel" f={f} />
      <Mao texto={R.bic} t={t} ini={F + 0.35} fim={R.t2} tam={96} x={285} base={pauta(-12)} larg={380} vel={0.3} /><Mao texto={R.bic2} t={t} ini={R.t2} tam={80} x={285} base={pauta(-12)} larg={360} vel={0.35} /></AbsoluteFill><div style={{position: 'absolute', top: 0, bottom: 0, left: dx - 26, width: 26, background: 'linear-gradient(90deg, transparent, rgba(20,24,50,.16))'}} /></AbsoluteFill> : null}
    {fim ? <><Serif texto={R.mont} t={t} ini={F + 0.75} fim={R.t2} tam={96} x={810} y={250} larg={500} /><Serif texto={R.mont2} t={t} ini={R.t2 + 0.5} tam={60} x={770} y={262} larg={620} /></> : null}
  </AbsoluteFill>;
};
