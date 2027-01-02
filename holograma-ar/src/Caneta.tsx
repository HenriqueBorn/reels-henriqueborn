import {useThree} from '@react-three/fiber';
import {ThreeCanvas} from '@remotion/three';
import {useEffect, useMemo, useState} from 'react';
import {AbsoluteFill, Easing, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {CENTRO_BIC, CENTRO_MONT, IDS, Id, PecaBic, PecaMont, useMateriais} from './canetas3d';
import configCaneta from '../config/caneta.json';
import {mistura, rampa} from './dados';

const C = configCaneta; export type PropsCaneta = {amostras: number};
type V3 = [number, number, number]; type Passo = {t: number; d: number; p: V3; s?: number; e?: (x: number) => number};
const sai = Easing.bezier(0.16, 1, 0.3, 1), vaivem = Easing.bezier(0.7, 0, 0.2, 1), salto = Easing.out(Easing.back(1.25)), bate = Easing.in(Easing.cubic);
const FOV = 22, TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const TINTA = '#16379c', PAPEL = '#f3f6f9', OURO = '#e3b866', CREME = '#f5efe2';

// ---------- mesa: onde cada peça pousa quando a caneta está aberta ----------
const MESA: Record<Id, {p: V3; bic: number; mont: number; rot: [number, number]}> = {
  tampa: {p: [-4.9, 3.1, 0], bic: 1, mont: 0.92, rot: [-0.55, -0.5]}, tampinha: {p: [-4.9, -4.3, 0], bic: 2.5, mont: 1.5, rot: [0.3, 0.3]},
  corpo: {p: [-1.55, 0, 0], bic: 1, mont: 1, rot: [0.25, 0.2]}, carga: {p: [1.35, 0, 0], bic: 1, mont: 1, rot: [0, 0]},
  ponta: {p: [4.6, 3.9, 0], bic: 2.1, mont: 1.5, rot: [0.3, -0.28]}, esfera: {p: [4.6, -3.1, 0], bic: 18, mont: 1.35, rot: [0, 0.2]},
};
const caminho = (ini: V3, s0: number, passos: Passo[], t: number) => { let p = ini, s = s0; for (const k of passos) { const u = rampa(t, k.t, k.d, k.e ?? sai); p = p.map((v, i) => mistura(v, k.p[i], u)) as V3; s = mistura(s, k.s ?? 1, u); } return {p, s}; };
const E = C.etapas.map((e) => e.t), ALTO = 7.6, F = C.final.t;
const PASSOS_MONT: Record<Id, Passo[]> = (() => {
  const c = (id: Id, dy = 0): V3 => [0, CENTRO_MONT[id] + dy, 0], cai: Partial<Passo> = {t: C.clique - 0.3, d: 0.3, e: bate}, fora = (x: number, y: number): Passo => ({t: E[0] - 0.05, d: 0.4, p: [x, y, 0], e: vaivem});
  const muda = (t: number, p: V3, s = 1): Passo => ({t, d: 0.001, p, s});
  return {
    ponta: [{t: E[0], d: 0.5, p: c('ponta'), e: vaivem}],
    carga: [fora(1.35, -24), muda(E[1] - 0.1, [0, -20, 0]), {t: E[1], d: 0.4, p: c('carga')}],
    corpo: [fora(-1.55, -24), muda(E[1] - 0.1, [0, -24, 0]), {t: E[1] + 0.22, d: 0.42, p: c('corpo'), e: vaivem}],
    tampa: [fora(-16, 3), muda(E[2] - 0.2, c('tampa', 26)), {t: E[2] - 0.05, d: 0.4, p: c('tampa', ALTO)}, {...cai, p: c('tampa')} as Passo],
    esfera: [fora(16, -3), muda(E[2] - 0.2, c('esfera', -24)), {t: E[2] + 0.02, d: 0.62, p: c('esfera', ALTO), e: salto}, {...cai, p: c('esfera')} as Passo],
    tampinha: [fora(-16, -4), muda(E[3] - 0.2, c('tampinha', 22)), {t: E[3] + 0.18, d: 0.34, p: c('tampinha', ALTO), e: bate}, {...cai, p: c('tampinha')} as Passo],
  };
})();
// ---------- câmera: altura visível (cm), ponto olhado e elevação ----------
const camera = (t: number) => {
  const k: {t: number; d: number; h: number; y: number; el: number}[] = [{t: 0, d: 1.7, h: 24, y: 2.1, el: 0}, {t: 1.8, d: 0.6, h: 26, y: -0.15, el: 0}, {t: 4.4, d: 1.2, h: 25.4, y: -0.15, el: 0}, {t: E[0], d: 0.5, h: 9.5, y: 5.9, el: 0}, {t: E[1], d: 0.5, h: 23, y: 2.6, el: 0}, {t: E[2] - 0.05, d: 0.5, h: 10.5, y: 10.0, el: 0.12}, {t: E[3], d: 0.5, h: 9.5, y: 15, el: 0.62}, {t: E[4] - 0.05, d: 0.5, h: 27, y: 2.4, el: 0}, {t: F, d: 0.6, h: 29, y: 0.6, el: 0}];
  let h = 25.5, y = 2.1, el = 0; for (const q of k) { const u = rampa(t, q.t, q.d, q.d > 1 ? Easing.linear : vaivem); h = Math.exp(mistura(Math.log(h), Math.log(q.h), u)); y = mistura(y, q.y, u); el = mistura(el, q.el, u); }
  const treme = t > C.clique ? Math.exp(-(t - C.clique) * 14) * Math.sin((t - C.clique) * 75) * 0.16 : 0; y += treme;
  const d = h / 2 / TAN; return {pos: [0, y + Math.sin(el) * d, Math.cos(el) * d] as V3, alvo: [0, y, 0] as V3, h};
};
const projetor = (t: number) => { const c = camera(t), k = new THREE.PerspectiveCamera(FOV, 1080 / 1920, 0.5, 400); k.position.set(...c.pos); k.lookAt(...c.alvo); k.updateMatrixWorld(); return (p: V3) => { const v = new THREE.Vector3(...p).project(k); return [(v.x + 1) * 540, (1 - v.y) * 960]; }; };

/** Borda entre papel e noite no encerramento, em px: entra até o meio e depois cede espaço à Montblanc. */
const divisa = (t: number) => 540 * rampa(t, F, 0.6, vaivem) - 80 * rampa(t, C.final.t2 + 0.25, 0.6, vaivem);
const cm = (px: number) => ((px - 540) / 1920) * camera(t29).h, t29 = F + 1;

const Cena: React.FC<{t: number; yc: number}> = ({t, yc}) => {
  const m = useMateriais(), {camera: cam, gl} = useThree(), c = camera(t); gl.localClippingEnabled = true; cam.position.set(...c.pos); cam.lookAt(...c.alvo); cam.updateMatrixWorld();
  const varrendo = t >= C.varredura.t && t < C.varredura.t + C.varredura.dur; const planos = useMemo(() => ({bic: [new THREE.Plane(new THREE.Vector3(0, -1, 0), 0)], mont: [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)]}), []);
  planos.bic[0].constant = yc; planos.mont[0].constant = -yc; const nBic = ['azul', 'tinta', 'cristal', 'tubo', 'leite', 'latao', 'aco', 'furo'];
  for (const [n, x] of Object.entries(m)) x.clipShadows = true, x.clippingPlanes = varrendo ? (nBic.includes(n) ? planos.bic : planos.mont) : null;
  const verBic = t < C.varredura.t + C.varredura.dur || t >= F - 0.05, verMont = t >= C.varredura.t, fim = t >= F - 0.05, kF = rampa(t, F, 0.6, vaivem), borda = cm(divisa(t)), vira = rampa(t, 1.8, 0.4, vaivem);
  const inclina = fim ? 0.09 : -0.34 * (1 - vira) * (1 - 0.12 * t), gira = fim ? 0.6 + (t - F) * 0.35 : (0.9 - 1.1 * t) * (1 - vira);
  return <>
    <directionalLight position={[-7, 9, 14]} intensity={1.5} castShadow={verBic} shadow-mapSize={[1024, 1024]} shadow-camera-left={-12} shadow-camera-right={12} shadow-camera-top={14} shadow-camera-bottom={-14} shadow-camera-far={60} shadow-radius={5} shadow-blurSamples={10} shadow-bias={-0.0008} />
    {verBic && !varrendo ? <mesh position={[fim ? borda - 14 : 0, 0, -1.15]} receiveShadow><planeGeometry args={[fim ? 28 : 60, 60]} /><shadowMaterial color="#1d3566" opacity={0.26} transparent /></mesh> : null}
    {verBic && varrendo ? <mesh position={[0, yc - 30, -1.15]} receiveShadow><planeGeometry args={[60, 60]} /><shadowMaterial color="#1d3566" opacity={0.26} transparent /></mesh> : null}
    {verBic ? <group position={fim ? [borda - 4.1 + 0.55 * (rampa(t, C.final.t2 + 0.25, 0.6, vaivem)), 0, 0] : [0, 0, 0]} rotation={[0, 0, inclina]}><group rotation={[0, gira, 0]}>{IDS.map((id) => {
      const k = C.pecas.find((x) => x.id === id)!, u = fim ? 0 : rampa(t, k.t, 0.42, salto), q = MESA[id], cy = CENTRO_BIC[id], s = mistura(1, q.bic, Math.max(0, u)), arco = Math.sin(Math.PI * Math.min(1, Math.max(0, u))) * 2.2;
      return <group key={id} position={[mistura(0, q.p[0], u), mistura(cy, q.p[1], u), arco]} rotation={[0, u * (q.rot[0] + (1 - Math.min(1, u)) * 5 + Math.sin(t * 1.3 + cy) * 0.12), 0]} scale={s}><group position={[0, -cy, 0]}><PecaBic id={id} m={m} /></group></group>; })}</group></group> : null}
    {verMont ? <group position={[fim ? borda / 2 + 4.08 * kF + (1 - kF) * 4.08 : 0, 0, 0]} rotation={[0, 0, fim ? -0.09 * kF : 0]}>{IDS.map((id) => {
      const q = MESA[id], r = caminho(q.p, q.mont, PASSOS_MONT[id], t), cy = CENTRO_MONT[id], monta = rampa(t, E[0], 0.5); if (id === 'carga' && t > E[1] + 0.75) return null;
      const giro = mistura(q.rot[1] + Math.sin(t * 1.3 + cy) * 0.12, id === 'ponta' ? Math.sin((t - E[0]) * 2.2) * 0.35 * Math.max(0, 1 - (t - E[1]) * 1) : id === 'corpo' ? 0 : -0.5 + 0.35 * Math.sin((t - E[2]) * 1.1), monta) + (fim ? (t - F) * 0.25 : 0);
      const tomba = (id === 'esfera' || id === 'tampinha') ? 0.42 * (1 - monta) : 0;
      return <group key={id} position={r.p} rotation={[tomba, giro, 0]} scale={r.s}><group position={[0, -cy, 0]}><PecaMont id={id} m={m} k={id === 'esfera' ? rampa(t, E[2] + 0.45, 0.3, salto) : 1} /></group></group>; })}</group> : null}
  </>;
};

// ---------- letras ----------
const Mao: React.FC<{texto: string; t: number; ini: number; fim?: number; tam: number; x: number; y: number; larg?: number; alinhar?: 'left' | 'center'; vel?: number}> = ({texto, t, ini, fim = 99, tam, x, y, larg = 900, alinhar = 'center', vel = 0.4}) => {
  const k = rampa(t, ini, vel, Easing.linear); if (t < ini || t >= fim) return null;
  return <div style={{position: 'absolute', left: alinhar === 'center' ? x - larg / 2 : x, top: y, width: larg, textAlign: alinhar, fontFamily: 'Gochi', fontSize: tam, lineHeight: 1.06, color: TINTA, textWrap: 'balance'}}>{[...texto].map((c, i) => <span key={i} style={{opacity: Math.max(0, Math.min(1, k * (texto.length + 3) - i))}}>{c}</span>)}</div>;
};
const Serif: React.FC<{texto: string; t: number; ini: number; fim?: number; tam: number; y: number; x?: number; larg?: number; cor?: string; it?: boolean}> = ({texto, t, ini, fim = 99, tam, y, x = 540, larg = 920, cor = CREME, it}) => {
  if (t < ini || t >= fim) return null; const s = 1 - rampa(t, fim - 0.12, 0.12, Easing.linear);
  return <div style={{position: 'absolute', left: x - larg / 2, top: y, width: larg, textAlign: 'center', fontFamily: 'Bodoni', fontStyle: it ? 'italic' : 'normal', fontSize: tam, lineHeight: 1.12, color: cor, opacity: s, textWrap: 'balance'}}>{texto.split(' ').map((w, i) => { const k = rampa(t, ini + i * 0.045, 0.4); return <span key={i} style={{display: 'inline-block', whiteSpace: 'pre', opacity: k, translate: `0 ${(1 - k) * 0.45 * tam}px`}}>{w}{' '}</span>; })}</div>;
};
const Papel: React.FC = () => <AbsoluteFill style={{backgroundColor: PAPEL, backgroundImage: `linear-gradient(90deg, transparent 84px, #e9a3ad 84px, #e9a3ad 87px, transparent 87px), repeating-linear-gradient(180deg, transparent 0 69px, #c3d6ea 69px 71px)`}} />;
const Noite: React.FC = () => <AbsoluteFill style={{background: 'radial-gradient(90% 60% at 50% 46%, #26221f 0%, #121113 48%, #070708 100%)'}} />;
const ROTULO: Record<Id, [number, number]> = {tampa: [-4.9, -0.35], tampinha: [-4.9, -5.3], corpo: [-1.9, -6.75], carga: [1.55, -6.0], ponta: [4.6, 1.35], esfera: [4.6, -4.4]};
const ROTULO_MONT = {...ROTULO, esfera: [4.6, -4.75] as [number, number]};

const useFontes = () => { const [ok, set] = useState(false); const [h] = useState(() => delayRender('fontes')); useEffect(() => { Promise.all(([['Gochi', 'gochi', 'normal'], ['Bodoni', 'bodoni', 'normal'], ['Bodoni', 'bodoni-i', 'italic']] as const).map(([f, a, s]) => new FontFace(f, `url(${staticFile(`fontes/${a}.woff2`)})`, {style: s}).load().then((x) => document.fonts.add(x)))).then(() => { set(true); continueRender(h); }); }, [h]); return ok; };

export const Caneta: React.FC<PropsCaneta> = ({amostras}) => {
  const f = useCurrentFrame(), {width, height} = useVideoConfig(), ok = useFontes(); const t = (Math.floor(f / amostras) + ((f % amostras) / amostras) * C.obturador) / C.fps; if (!ok) return null;
  const W = C.varredura, kv = rampa(t, W.t, W.dur, Easing.inOut(Easing.quad)), pr = projetor(t), yc = mistura(13.6, -13.9, kv), ly = t < W.t ? 0 : t >= W.t + W.dur ? 1920 : pr([0, yc, 0])[1], fim = t >= F;
  const R = C.final, rotulos = (mont: boolean) => C.pecas.map((k) => { const id = k.id as Id, [x, y] = pr([...(mont ? ROTULO_MONT : ROTULO)[id], 0] as V3); return mont ? <Serif key={id} texto={k.nomeMont} t={t} ini={W.t} fim={E[0]} tam={50} x={x} y={y} larg={300} cor={OURO} it /> : <div key={id}><Mao texto={k.nome} t={t} ini={k.t + 0.12} tam={60} x={x} y={y} larg={320} vel={0.18} /><Mao texto={k.nota} t={t} ini={k.t + 0.26} tam={42} x={x} y={y + 56} larg={320} vel={0.2} /></div>; });
  return <AbsoluteFill style={{backgroundColor: '#070708', overflow: 'hidden'}}>
    <Noite />
    {t < W.t + W.dur ? <AbsoluteFill key={`papel${f}`} style={{clipPath: `inset(${ly}px 0 0 0)`, willChange: 'transform'}}><Papel />
      {C.abertura.map((a, i) => <Mao key={i} texto={a.texto} t={t} ini={a.t} fim={C.tituloBic[0].t} tam={92} x={540} y={236 + i * 100} vel={0.45} />)}
      {C.tituloBic.map((a, i) => <Mao key={i} texto={a.texto} t={t} ini={a.t} fim={a.ate} tam={i ? 78 : 96} x={560} y={i ? 226 : 250} larg={820} vel={0.4} />)}{rotulos(false)}</AbsoluteFill> : null}
    {t >= W.t && t < E[0] ? <AbsoluteFill key={`noite${f}`} style={{clipPath: `inset(0 0 ${1920 - ly}px 0)`, willChange: 'transform'}}><Serif texto={C.tituloMont} t={t} ini={W.t} fim={E[0]} tam={76} y={226} larg={860} />{rotulos(true)}</AbsoluteFill> : null}
    {fim ? <AbsoluteFill style={{clipPath: `inset(0 ${1080 - divisa(t)}px 0 0)`}}><Papel /></AbsoluteFill> : null}
    <ThreeCanvas width={width} height={height} shadows={{type: THREE.VSMShadowMap}} gl={{antialias: true, alpha: true, preserveDrawingBuffer: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1}} camera={{fov: FOV, near: 0.5, far: 400}} style={{position: 'absolute'}}><Cena t={t} yc={yc} /></ThreeCanvas>
    {/* chave por quadro: remonta a camada de letras, senão o Chromium às vezes deixa restos do texto anterior */}
    <AbsoluteFill key={`letras${f}`} style={{willChange: 'transform'}}>
    {t >= W.t && t < W.t + W.dur ? <><div style={{position: 'absolute', left: 0, right: 0, top: ly - 130, height: 260, background: `linear-gradient(180deg, transparent, ${OURO}66 48%, #fff6dc88 50%, ${OURO}55 52%, transparent)`, mixBlendMode: 'screen'}} /><div style={{position: 'absolute', left: 0, right: 0, top: ly - 3, height: 6, background: '#fff3d0', boxShadow: `0 0 24px 6px ${OURO}`}} /></> : null}
    {t >= E[0] && t < F ? <div style={{position: 'absolute', inset: '0 0 auto 0', height: 610, opacity: rampa(t, E[0], 0.3), background: 'linear-gradient(180deg, #0b0b0c 0%, #0b0b0c 82%, transparent)'}} /> : null}
    {C.etapas.map((e, i) => { const a = C.etapas[i + 1]?.t ?? F; return <div key={i}><Serif texto={`${i + 1} de 5`} t={t} ini={e.t + 0.08} fim={a} tam={40} y={214} cor={OURO} it /><Serif texto={e.palavra} t={t} ini={e.t + 0.1} fim={a} tam={168} y={250} /><Serif texto={e.nota} t={t} ini={e.t + 0.2} fim={a} tam={52} y={446} cor="#d9cfbd" /></div>; })}
    {fim ? <><Mao texto={R.bic} t={t} ini={F + 0.35} fim={R.t2} tam={88} x={275} y={270} larg={440} vel={0.3} /><Serif texto={R.mont} t={t} ini={F + 0.75} fim={R.t2} tam={80} x={810} y={262} larg={460} /><Mao texto={R.bic2} t={t} ini={R.t2} tam={74} x={262} y={268} larg={340} vel={0.35} /><Serif texto={R.mont2} t={t} ini={R.t2 + 0.5} tam={64} x={770} y={262} larg={610} /></> : null}
    </AbsoluteFill>
  </AbsoluteFill>;
};
