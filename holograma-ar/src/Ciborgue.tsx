import {ThreeCanvas} from '@remotion/three';
import {useEffect, useMemo, useState} from 'react';
import {AbsoluteFill, Easing, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {Cantos, Luz, Texto, Traco, V3, Vidro, arco} from './componentes';
import {mistura, rampa} from './dados';

type P3 = [number, number, number];
export type Pessoa = {fps: number; total: number; largura: number; altura: number; corpo: P3[][]; rosto: P3[][]};
type Card = {inicio: number; tipo: 'contador' | 'relogio' | 'digitando' | 'mensagens' | 'alerta' | 'martelo' | 'bateria'; titulo: string; frase: string; texto: string; ate?: number};
export type ConfigCiborgue = {
  cores: {azul: string; branco: string; amarelo: string; alerta: string}; obturador: number; cards: Card[];
  tempo: {varredura_inicio: number; varredura_duracao: number; saida_inicio: number; saida_duracao: number; foco: number};
  etiqueta: {titulo: string; linha: string; x: number; y: number; fim: number};
  grade: {centro_x: number; topo: number; largura: number; altura: number; vao: number; acompanha_cabeca: number};
};
export type PropsCiborgue = {config: ConfigCiborgue; pessoa: Pessoa | null; malha: [number, number][]; amostras: number; passe: 'luz' | 'densidade' | 'corpo'};
const mundo = (x: number, y: number, z = 0): V3 => [x - 540, 960 - y, z];
const lin = Easing.linear;

const useFontes = () => {
  const [ok, set] = useState(false); const [h] = useState(() => delayRender('fontes'));
  useEffect(() => { Promise.all(['400', '600'].map((w) => new FontFace('Chakra', `url(${staticFile(`fontes/chakra-${w}.woff2`)})`, {weight: w}).load().then((f) => document.fonts.add(f)))).then(() => { set(true); continueRender(h); }); }, [h]);
  return ok;
};
const ler = (v: P3[][], q: number, i: number): P3 => { const a = Math.min(v.length - 1, Math.floor(q)), b = Math.min(v.length - 1, a + 1), k = q - a, A = v[a][i], B = v[b][i]; return [mistura(A[0], B[0], k), mistura(A[1], B[1], k), mistura(A[2], B[2], k)]; };

/** Centro, topo e tamanho da cabeça, já suavizados pelo rastreamento. */
const cabeca = (p: Pessoa, q: number) => { const t = ler(p.rosto, q, 10), k = ler(p.rosto, q, 152); const h = Math.hypot(t[0] - k[0], t[1] - k[1]); return {x: (t[0] + k[0]) / 2, y: (t[1] + k[1]) / 2, h, topo: t[1] - h * 0.42, topoX: t[0] + (t[0] - k[0]) * 0.35}; };
const cabecaMacia = (p: Pessoa, q: number) => { let x = 0, topo = 0, topoX = 0, h = 0, w = 0; for (let d = -12; d <= 12; d += 2) { const c = cabeca(p, Math.max(0, Math.min(p.total - 1, q + d))), g = Math.exp(-(d * d) / 60); x += c.x * g; topo += c.topo * g; topoX += c.topoX * g; h += c.h * g; w += g; } return {x: x / w, topo: topo / w, topoX: topoX / w, h: h / w}; };

/** Malha facial: só linhas que o rastreamento sustenta, revelada pela varredura. */
const MalhaRosto: React.FC<{p: Pessoa; q: number; malha: [number, number][]; cor: string; op: (y: number) => number}> = ({p, q, malha, cor, op}) => {
  const geo = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(malha.length * 12), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(malha.length * 12), 3)); const id: number[] = []; malha.forEach((_, i) => { const k = i * 4; id.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }); g.setIndex(id); return g; }, [malha]);
  const pts = Array.from({length: 468}, (_, i) => ler(p.rosto, q, i)); const h = Math.hypot(pts[10][0] - pts[152][0], pts[10][1] - pts[152][1]); const esp = Math.max(0.55, h * 0.0042), t = q / p.fps;
  const P = geo.attributes.position as THREE.BufferAttribute, C = geo.attributes.color as THREE.BufferAttribute; const c = new THREE.Color(cor);
  malha.forEach(([a, b], i) => {
    const A = pts[a], B = pts[b], m = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, nx = (-(B[1] - A[1]) / m) * esp, ny = ((B[0] - A[0]) / m) * esp; const y = (A[1] + B[1]) / 2;
    const onda = Math.exp(-Math.pow((((t * 0.55) % 1) * 1.6 - 0.3 - (y - pts[10][1]) / h) * 7, 2)); const boca = Math.exp(-Math.pow(Math.hypot((A[0] + B[0]) / 2 - pts[13][0], y - pts[13][1]) / (h * 0.15), 4)); const f = op(y) * (0.26 + 0.6 * onda) * Math.min(1, Math.pow(m / (h * 0.055), 1.3)) * (1 - 0.6 * boca);
    [[A, 1], [A, -1], [B, 1], [B, -1]].forEach(([v, s], j) => { const w = mundo((v as P3)[0] + nx * (s as number), (v as P3)[1] + ny * (s as number)); P.setXYZ(i * 4 + j, ...w); C.setXYZ(i * 4 + j, c.r * f, c.g * f, c.b * f); });
  });
  P.needsUpdate = C.needsUpdate = true;
  return <mesh geometry={geo} frustumCulled={false}><meshBasicMaterial vertexColors transparent depthTest={false} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} /></mesh>;
};

const Circulo: React.FC<{r: number; cor: string; op: number}> = ({r, cor, op}) => <mesh><circleGeometry args={[r, 32]} /><Luz cor={cor} opacidade={op} /></mesh>;

/** Olho biônico: núcleo aceso, íris graduada e mira que gira. */
const Olho: React.FC<{p: Pessoa; q: number; c: ConfigCiborgue; k: number}> = ({p, q, c, k}) => {
  const i = ler(p.rosto, q, 468), a = ler(p.rosto, q, 33), b = ler(p.rosto, q, 133), r = Math.max(5, Math.hypot(a[0] - b[0], a[1] - b[1]) * 0.5), t = q / p.fps; const acende = k * (0.88 + 0.12 * Math.sin(t * 7)); const partida = 1 + 1.6 * Math.exp(-Math.max(0, k * 6 - 3));
  return <group position={mundo(i[0], i[1])} scale={[partida, partida, 1]}>
    <Circulo r={r * 0.3} cor={c.cores.azul} op={acende} /><Circulo r={r * 0.15} cor={c.cores.branco} op={acende} />
    <Traco pontos={arco(r * 0.52, 0, 6.3)} cor={c.cores.azul} espessura={Math.max(1.4, r * 0.07)} opacidade={k * 0.9} />
    <group rotation={[0, 0, t * 1.4]}>{[0, 2.1, 4.2].map((s) => <Traco key={s} pontos={arco(r * 1.12, s, s + 1.3, 14)} cor={c.cores.branco} espessura={Math.max(1.5, r * 0.08)} opacidade={k} />)}</group>
    <group rotation={[0, 0, -t * 0.9]}>{[0.4, 3.5].map((s) => <Traco key={s} pontos={arco(r * 1.42, s, s + 0.8, 10)} cor={c.cores.amarelo} espessura={Math.max(1.5, r * 0.09)} opacidade={k} />)}</group>
    <Traco pontos={[[-r * 1.5, 0, 0], [-r * 2.3, 0, 0]]} cor={c.cores.branco} espessura={Math.max(1.4, r * 0.06)} opacidade={k} />
  </group>;
};

/** Trilha de circuito com pulso de energia percorrendo. */
const Circuito: React.FC<{pts: P3[]; esp: number; c: ConfigCiborgue; t: number; op: number; fase?: number}> = ({pts, esp, c, t, op, fase = 0}) => {
  const w = pts.map((p) => mundo(p[0], p[1])); const comp = [0]; for (let i = 1; i < w.length; i++) comp.push(comp[i - 1] + Math.hypot(w[i][0] - w[i - 1][0], w[i][1] - w[i - 1][1]));
  const tot = comp[comp.length - 1], em = (d: number): V3 => { for (let i = 1; i < w.length; i++) if (d <= comp[i]) { const k = (d - comp[i - 1]) / (comp[i] - comp[i - 1] || 1); return [mistura(w[i - 1][0], w[i][0], k), mistura(w[i - 1][1], w[i][1], k), 0]; } return w[w.length - 1]; };
  const f = (t * 0.7 + fase) % 1; const trecho = Array.from({length: 8}, (_, i) => em(Math.max(0, Math.min(1, f * 1.25 - 0.2 + i * 0.025)) * tot));
  return <><Traco pontos={w} cor={c.cores.azul} espessura={esp} opacidade={op * 0.5} /><Traco pontos={trecho} cor={c.cores.branco} espessura={esp * 1.7} opacidade={op} /><group position={w[w.length - 1]}><Circulo r={esp * 1.8} cor={c.cores.azul} op={op} /></group></>;
};

const Corpo: React.FC<{p: Pessoa; q: number; c: ConfigCiborgue; malha: [number, number][]; vida: number}> = ({p, q, c, malha, vida}) => {
  const t = q / p.fps, T = c.tempo, B = (i: number) => ler(p.corpo, q, i), F = (i: number) => ler(p.rosto, q, i); const h = cabeca(p, q); const base = Math.min(1920, B(25)[1] + h.h);
  const ys = mistura(h.topo - 20, base, rampa(t, T.varredura_inicio, T.varredura_duracao, Easing.inOut(Easing.quad))), on = (y: number) => Math.max(0, Math.min(1, (ys - y) / 40 + 0.5)) * vida;
  const desl = (a: P3, dx: number, dy: number): P3 => [a[0] + dx * h.h, a[1] + dy * h.h, 0]; const e = Math.max(1.4, h.h * 0.011);
  const o1 = B(12), o2 = B(11), c1 = B(14), c2 = B(13), q1 = B(24), q2 = B(23), esq = o1[0] < o2[0] ? [o1, c1, q1] : [o2, c2, q2], dir = o1[0] < o2[0] ? [o2, c2, q2] : [o1, c1, q1];
  const junta = (a: P3, r: number, k: number, v: number) => <group position={mundo(a[0], a[1])} key={k}><group rotation={[0, 0, v * t]}>{[0, 2.1, 4.2].map((s) => <Traco key={s} pontos={arco(r * h.h, s, s + 1.5, 14)} cor={c.cores.azul} espessura={e * 1.3} opacidade={on(a[1])} />)}</group><Traco pontos={arco(r * 0.6 * h.h, 0, 6.3, 28)} cor={c.cores.branco} espessura={e * 0.8} opacidade={on(a[1]) * 0.8} /><Circulo r={r * 0.2 * h.h} cor={c.cores.amarelo} op={on(a[1])} /></group>;
  const tm = F(127), mand = F(172); const olhoK = rampa(t, T.varredura_inicio + 0.35, 0.5) * vida;
  return <>
    <MalhaRosto p={p} q={q} malha={malha} cor={c.cores.azul} op={on} />
    <Circuito pts={[tm, desl(tm, 0.02, 0.2), F(58), mand]} esp={e} c={c} t={t} op={on(tm[1])} />
    <Circuito pts={[F(21), desl(F(21), 0.1, -0.02), F(104), F(105)]} esp={e} c={c} t={t} op={on(tm[1])} fase={0.4} />
    <group position={mundo(tm[0], tm[1])}><Traco pontos={arco(h.h * 0.055, 0, 6.3)} cor={c.cores.branco} espessura={e} opacidade={on(tm[1])} /><Circulo r={h.h * 0.022} cor={c.cores.amarelo} op={on(tm[1])} /></group>
    <Olho p={p} q={q} c={c} k={olhoK} />
    <Circuito pts={[desl(esq[0], 0.22, -0.05), esq[0], [mistura(esq[0][0], esq[1][0], 0.5), mistura(esq[0][1], esq[1][1], 0.5), 0], esq[1]]} esp={e * 1.2} c={c} t={t} op={on(esq[0][1])} fase={0.2} />
    <Circuito pts={[[mistura(dir[0][0], dir[1][0], 0.5), mistura(dir[0][1], dir[1][1], 0.5), 0], dir[1]]} esp={e * 1.2} c={c} t={t} op={on(dir[0][1])} fase={0.6} />
    <Circuito pts={[desl(esq[0], 0.26, 0.15), desl(esq[0], 0.26, 0.75), desl(esq[2], 0.06, -0.55), desl(esq[2], 0.06, 0.1)]} esp={e} c={c} t={t} op={on(esq[0][1] + h.h * 0.6) * 0.8} fase={0.1} />
    <Circuito pts={[desl(dir[0], -0.18, 0.4), desl(dir[0], -0.18, 0.95), desl(dir[2], 0.02, -0.4), desl(dir[2], 0.02, 0.1)]} esp={e} c={c} t={t} op={on(dir[0][1] + h.h * 0.6) * 0.8} fase={0.8} />
    {junta(esq[0], 0.16, 1, 0.8)}{junta(esq[1], 0.13, 2, -1)}{junta(dir[1], 0.13, 4, 1)}
  </>;
};

const CardHolo: React.FC<{k: Card; c: ConfigCiborgue; t: number; foco: number}> = ({k, c, t, foco}) => {
  const L = c.grade.largura, A = c.grade.altura, x = -L / 2 + 26, d = t - k.inicio, on = rampa(d, 0.22, 0.35), quente = k.tipo === 'relogio' || k.tipo === 'alerta', n = k.tipo === 'bateria' ? Math.round(mistura(68, k.ate ?? 0, rampa(d, 0.15, 0.55))) : Math.round((k.ate ?? 0) * rampa(d, 0.3, k.tipo === 'digitando' ? 2.4 : 1.3, Easing.out(Easing.cubic)));
  const escrito = k.tipo === 'relogio' ? (() => { const [h, m, s] = k.frase.split(':').map(Number); const r = h * 3600 + m * 60 + s - Math.max(0, d); const f = (v: number) => String(Math.floor(v)).padStart(2, '0'); return `${f(r / 3600)}:${f((r / 60) % 60)}:${f(r % 60)}`; })() : k.frase.replace('{n}', String(n)).slice(0, Math.max(0, Math.floor((d - 0.25) * (k.tipo === 'digitando' ? 17 : k.inicio > 5 ? 60 : 34))));
  const cor = quente ? c.cores.alerta : k.tipo === 'bateria' ? c.cores.amarelo : c.cores.branco, tam = k.tipo === 'relogio' ? 58 : k.tipo === 'digitando' ? 29 : k.tipo === 'alerta' ? 44 : k.tipo === 'bateria' ? 38 : k.tipo === 'martelo' ? 35 : 33; const cursor = Math.floor(t * 3) % 2 === 0;
  const barra = k.tipo === 'relogio' ? 1 - 0.08 * d : (k.tipo === 'digitando' || k.tipo === 'bateria' || k.tipo === 'martelo' ? n / 100 : rampa(d, 0.3, 1.2)); const larg = L - 52;
  return <>
    <group position={[0, 0, 16]}>
      <Circulo2 x={x + 8} y={A / 2 - 33} cor={quente ? (Math.floor(t * 4) % 2 ? c.cores.alerta : c.cores.amarelo) : c.cores.amarelo} op={on} />
      <Texto texto={k.titulo} tamanho={27} cor={c.cores.azul} pos={[x + 28, A / 2 - 33, 0]} opacidade={on} espaco={2} />
      {k.tipo === 'mensagens' ? [0, 1, 2].map((i) => <Circulo2 key={i} x={L / 2 - 70 + i * 18} y={A / 2 - 33 + 5 * Math.max(0, Math.sin(t * 8 - i * 0.9))} cor={c.cores.branco} op={on} />) : null}
      {k.tipo === 'contador' ? <group position={[L / 2 - 46, A / 2 - 38, 0]} rotation={[0, 0, -t * 3]}><Traco pontos={arco(13, 0, 4.4, 20)} cor={c.cores.branco} espessura={3.5} opacidade={on} /></group> : null}
    </group>
    <group position={[0, 0, 40 + foco * 14]}>{escrito ? <Texto texto={escrito + (k.tipo === 'digitando' && cursor ? '|' : '')} tamanho={tam} cor={cor} pos={[x, k.tipo === 'relogio' ? 4 : 10, 0]} opacidade={on} /> : null}</group>
    <group position={[0, 0, 20]}>
      <Texto texto={k.texto.replace('{n}', String(n === 1 ? 2 : n))} tamanho={27} cor={c.cores.branco} peso={600} pos={[x, -A / 2 + 58, 0]} opacidade={on * 0.95} />
      <Traco pontos={[[x, -A / 2 + 26, 0], [x + larg, -A / 2 + 26, 0]]} cor={c.cores.azul} espessura={5} opacidade={0.35 * on} /><Traco pontos={[[x, -A / 2 + 26, 1], [x + larg, -A / 2 + 26, 1]]} cor={quente || k.tipo === 'bateria' ? c.cores.alerta : c.cores.amarelo} espessura={5} ate={Math.max(0, barra)} opacidade={on} />
    </group>
  </>;
};
const Circulo2: React.FC<{x: number; y: number; cor: string; op: number}> = ({x, y, cor, op}) => <group position={[x, y, 0]}><Circulo r={6} cor={cor} op={op} /></group>;

const Pensamentos: React.FC<{p: Pessoa; q: number; c: ConfigCiborgue; dens: boolean; fecha: number}> = ({p, q, c, dens, fecha}) => {
  const t = q / p.fps, G = c.grade, h = cabecaMacia(p, q), ref = cabecaMacia(p, 150); const dx = (h.x - ref.x) * G.acompanha_cabeca, dy = Math.max(-20, Math.min(40, (h.topo - ref.topo) * G.acompanha_cabeca));
  const org = mundo(h.topoX, h.topo + h.h * 0.12, -20), T = c.tempo;
  return <>{c.cards.map((k, i) => {
    const d = t - k.inicio; if (d <= 0 || fecha >= 1) return null; const lugar = i % 4, lado = lugar % 2 ? 1 : -1, lin2 = Math.floor(lugar / 2); const troca = c.cards[i + 4], sai = troca ? rampa(t, troca.inicio, 0.28) : 0; if (sai >= 0.999) return null;
    const ab = rampa(d, 0.05, 0.5, Easing.out(Easing.back(1.15))) * (1 - fecha); const foco = rampa(d, 0, 0.3) * (1 - rampa(d, T.foco, 0.35));
    const casa = mundo(G.centro_x + lado * (G.largura + G.vao) / 2 + dx, G.topo + G.altura / 2 + lin2 * (G.altura + G.vao) + dy + Math.sin(t * 1.5 + i * 1.7) * 5, 0);
    const pos = casa.map((v, j) => mistura(org[j], v, ab) - (j === 2 ? sai * 160 : 0)) as V3, s = Math.max(0.001, ab) * (1 + foco * 0.035), sy = s * Math.max(0.001, 1 - sai); const alvo: V3 = [casa[0] - lado * G.largura * 0.18, casa[1] - G.altura / 2, -10];
    const curva = Array.from({length: 26}, (_, j): V3 => { const u = j / 25, a = 1 - u; const m: V3 = [org[0] + (alvo[0] - org[0]) * 0.25, mistura(org[1], alvo[1], 0.75), -20]; return [a * a * org[0] + 2 * a * u * m[0] + u * u * alvo[0], a * a * org[1] + 2 * a * u * m[1] + u * u * alvo[1], -15]; });
    const abaixo = lin2 ? null : c.cards[lugar + 2]; const liga = rampa(d, 0, 0.3, lin) * (1 - fecha) * (1 - sai), some = abaixo ? 1 - rampa(t, Math.max(abaixo.inicio, k.inicio + 0.25), 0.35) : 1, pu = (t * 0.9 + i * 0.27) % 1;
    return <group key={i}>
      {dens ? null : <><Traco pontos={curva} cor={c.cores.azul} espessura={3.5} ate={liga} opacidade={0.85 * some} /><group position={curva[Math.floor(pu * 25)]}><Circulo r={6} cor={c.cores.branco} op={liga * some} /></group></>}
      <group position={pos} rotation={[0.05, -lado * 0.17, lado * -0.012]} scale={[s, sy, s]}>
        <Vidro largura={G.largura} altura={G.altura} cor={k.tipo === 'relogio' || k.tipo === 'alerta' ? c.cores.alerta : k.tipo === 'bateria' ? c.cores.amarelo : c.cores.azul} t={t + i} forca={(dens ? Math.min(1, ab) : 0.8 + foco * 0.5) * (1 - sai)} densidade={dens} />
        {dens ? null : <><Cantos largura={G.largura - 14} altura={G.altura - 14} cor={c.cores.branco} k={Math.min(1, ab) * 0.6} /><CardHolo k={k} c={c} t={t} foco={foco} /></>}
      </group>
    </group>;
  })}</>;
};

/** Coroa neural atrás da cabeça: arcos que reagem a cada pensamento novo. */
const Coroa: React.FC<{p: Pessoa; q: number; c: ConfigCiborgue; k: number}> = ({p, q, c, k}) => {
  const h = cabeca(p, q), t = q / p.fps, pulso = c.cards.reduce((a, x) => a + (t > x.inicio ? Math.exp(-(t - x.inicio) * 4) : 0), 0), r = h.h * (0.98 + 0.06 * pulso), y = h.y - h.h * 0.16;
  return <group position={mundo(h.x - h.h * 0.03, y, -10)}>
    <Traco pontos={arco(r, 0.45, 2.7, 60)} cor={c.cores.azul} espessura={3} opacidade={k * (0.7 + 0.3 * pulso)} ate={k} />
    <group rotation={[0, 0, Math.sin(t * 0.8) * 0.35]}>{[0.75, 1.4, 2.05].map((a) => <Traco key={a} pontos={arco(r * 1.09, a, a + 0.32, 12)} cor={c.cores.branco} espessura={5} opacidade={k} />)}</group>
    {Array.from({length: 25}, (_, i) => { const a = 0.5 + i * 0.09, l = r * (1.16 + 0.05 * Math.abs(Math.sin(t * 5 + i * 1.3)) + 0.06 * pulso); return <Traco key={i} pontos={[[Math.cos(a) * r * 1.15, Math.sin(a) * r * 1.15, 0], [Math.cos(a) * l, Math.sin(a) * l, 0]]} cor={i % 6 ? c.cores.azul : c.cores.amarelo} espessura={2.5} opacidade={k * 0.9} />; })}
  </group>;
};

const Etiqueta: React.FC<{c: ConfigCiborgue; t: number; dens: boolean}> = ({c, t, dens}) => {
  const E = c.etiqueta, k = rampa(t, c.tempo.varredura_inicio + 0.15, 0.4) * (1 - rampa(t, E.fim, 0.3)); if (k <= 0) return null; const L = 372, A = 104;
  return <group position={mundo(E.x + L / 2 + 8, E.y)} scale={[Math.max(0.01, k), 1, 1]}><Vidro largura={L} altura={A} cor={c.cores.azul} t={t} forca={dens ? k : 0.9 * k} densidade={dens} />
    {dens ? null : <><Texto texto={E.titulo} tamanho={34} cor={c.cores.branco} pos={[-L / 2 + 20, 18, 10]} opacidade={k} /><Texto texto={E.linha.slice(0, Math.floor((t - c.tempo.varredura_inicio - 0.3) * 24))+' '} tamanho={26} cor={c.cores.amarelo} pos={[-L / 2 + 20, -22, 10]} opacidade={k} /></>}</group>;
};

export const Ciborgue: React.FC<PropsCiborgue> = ({config: c, pessoa: p, malha, amostras, passe}) => {
  const f = useCurrentFrame(), {width, height} = useVideoConfig(), ok = useFontes(); if (!p || !ok) return <AbsoluteFill style={{backgroundColor: '#000'}} />;
  const q = Math.min(p.total - 1, Math.floor(f / amostras) + ((f % amostras) / amostras) * c.obturador), t = q / p.fps, T = c.tempo; const fecha = rampa(t, T.saida_inicio, T.saida_duracao, Easing.in(Easing.quad)), vida = 1 - rampa(t, T.saida_inicio + 0.25, 0.35, lin);
  return <AbsoluteFill style={{backgroundColor: '#000'}}><ThreeCanvas width={width} height={height} flat gl={{antialias: true, preserveDrawingBuffer: true}} camera={{fov: THREE.MathUtils.radToDeg(2 * Math.atan(960 / 1344)), position: [0, 0, 1344], near: 10, far: 5000}}>
    <color attach="background" args={['#000']} />
    {passe === 'corpo' ? (t >= T.varredura_inicio && vida > 0 ? <Corpo p={p} q={q} c={c} malha={malha} vida={vida} /> : null) : <>
      {passe === 'luz' ? <Coroa p={p} q={q} c={c} k={rampa(t, T.varredura_inicio + 0.6, 0.7) * vida} /> : null}
      <Etiqueta c={c} t={t} dens={passe === 'densidade'} /><Pensamentos p={p} q={q} c={c} dens={passe === 'densidade'} fecha={fecha} /></>}
  </ThreeCanvas></AbsoluteFill>;
};
