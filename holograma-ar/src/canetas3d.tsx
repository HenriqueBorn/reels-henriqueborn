import * as THREE from 'three';
import {mistura} from './dados';

/** Unidade: 1 = 1 cm. Ponta para cima; a caneta montada e fechada vai de -7.3 a 7.3 no eixo Y. */
export type Id = 'tampa' | 'tampinha' | 'ponta' | 'esfera' | 'carga' | 'corpo';
export const IDS: Id[] = ['tampa', 'tampinha', 'ponta', 'esfera', 'carga', 'corpo'];
export const CENTRO_BIC: Record<Id, number> = {tampa: 4.4, tampinha: -7.1, ponta: 6.1, esfera: 7.02, carga: -0.4, corpo: -0.7};
export const CENTRO_MONT: Record<Id, number> = {tampa: 4.0, tampinha: 7.2, ponta: 5.1, esfera: 1.45, carga: -2.2, corpo: -2.0};

const V = (p: [number, number][]) => p.map(([x, y]) => new THREE.Vector2(x, y));
const torno = (p: [number, number][], n = 72) => new THREE.LatheGeometry(V(p), n);
/** Perfil suave que passa pelos pontos. */
const suave = (p: [number, number][], n = 60) => new THREE.LatheGeometry(new THREE.CatmullRomCurve3(p.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'catmullrom', 0.35).getPoints(n).map((v) => new THREE.Vector2(Math.max(0.0001, v.x), v.y)), 96);

type Nome = 'azul' | 'tinta' | 'cristal' | 'tubo' | 'leite' | 'latao' | 'aco' | 'furo' | 'resina' | 'ouro' | 'rodio' | 'fosco' | 'marfim' | 'preto' | 'janela';
/** Os materiais de verdade ficam em blender/caneta.py; aqui só passa o nome de cada um. */
export type Mats = Record<Nome, THREE.Material>;
const M: React.FC<{g: THREE.BufferGeometry; m: THREE.Material; sombra?: boolean; p?: [number, number, number]; r?: [number, number, number]; s?: [number, number, number]; o?: number}> = ({g, m, sombra = true, p, r, s, o}) => <mesh geometry={g} material={m} castShadow={sombra} position={p} rotation={r} scale={s} renderOrder={o} />;

// ---------- Bic ----------
const gBic = () => {
  const hex = (r: number, h: number) => { const f = new THREE.Shape(); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3, b = a + 0.09, c = a - 0.09; (i ? f.lineTo(Math.cos(c) * r, Math.sin(c) * r) : f.moveTo(Math.cos(c) * r, Math.sin(c) * r)); f.lineTo(Math.cos(b) * r, Math.sin(b) * r); } const furo = new THREE.Path(); furo.absarc(0, 0, r * 0.6, 0, Math.PI * 2, true); f.holes.push(furo); const g = new THREE.ExtrudeGeometry(f, {depth: h, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.02, bevelSegments: 1, curveSegments: 28}); g.rotateX(-Math.PI / 2); return g; };
  /** Aba da tampa: lâmina curva que nasce na gola, acompanha o corpo e termina em ponta arredondada. */
  const aba = () => { const nu = 14, nv = 48, pos: number[] = [], idx: number[] = [], W = nu + 1, n = W * (nv + 1);
    for (const fora of [1, 0]) for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const v = j / nv, u = (i / nu) * 2 - 1, w = mistura(0.4, 0.2, v) * Math.sqrt(Math.max(0.0004, 1 - Math.max(0, (v - 0.86) / 0.14) ** 2)), x = u * w; pos.push(x, 4.25 - 2.75 * v, 0.5 + 0.1 * Math.sin(v * 2.6) + (fora ? 0.1 - 0.05 * v : 0) * (1 - 0.35 * u * u) - 0.62 * x * x * (1 - 0.4 * v)); }
    for (const l of [0, n]) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = l + j * W + i, b = a + W; l ? idx.push(a, a + 1, b, a + 1, b + 1, b) : idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const borda = [...Array.from({length: nv}, (_, j) => j * W), ...Array.from({length: nu}, (_, i) => nv * W + i), ...Array.from({length: nv}, (_, j) => (nv - j) * W + nu), ...Array.from({length: nu}, (_, i) => nu - i)];
    borda.forEach((a, k) => { const b = borda[(k + 1) % borda.length]; idx.push(a, a + n, b, b, a + n, b + n); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g; };
  /** Miolo estriado da tampinha, visível através do corpo. */
  const miolo = () => { const f = new THREE.Shape(); for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, r = i % 6 < 3 ? 0.3 : 0.22; i ? f.lineTo(Math.cos(a) * r, Math.sin(a) * r) : f.moveTo(r, 0); } const g = new THREE.ExtrudeGeometry(f, {depth: 0.55, bevelEnabled: false}); g.rotateX(-Math.PI / 2); g.translate(0, -7.05, 0); return g; };
  return {
    corpo: hex(0.42, 11.9), tampa: torno([[0.1, 7.3], [0.145, 7.29], [0.165, 7.24], [0.235, 6.8], [0.33, 6.2], [0.425, 5.5], [0.5, 4.8], [0.535, 4.25], [0.545, 4.02], [0.6, 3.99], [0.615, 3.93], [0.6, 3.86], [0.53, 3.84], [0.49, 3.86], [0.48, 4.3], [0.45, 4.8], [0.38, 5.5], [0.285, 6.2], [0.19, 6.8], [0.1, 7.2], [0.1, 7.3]], 96),
    aba: aba(), miolo: miolo(),
    tampinha: torno([[0.0001, -7.32], [0.34, -7.31], [0.385, -7.28], [0.4, -7.22], [0.4, -7.04], [0.0001, -7.02]]),
    adaptador: torno([[0.2, 4.3], [0.25, 4.35], [0.25, 4.92], [0.385, 4.94], [0.385, 5.02], [0.34, 5.25], [0.27, 5.4], [0.2, 5.4]]), nariz: torno([[0.24, 5.34], [0.262, 5.4], [0.257, 5.5], [0.135, 6.62], [0.12, 6.63], [0.1, 6.66], [0.085, 6.86], [0.045, 7.0], [0.036, 7.01]]),
    esfera: new THREE.SphereGeometry(0.05, 48, 32), tubo: torno([[0.13, -5.4], [0.16, -5.4], [0.16, 5.4], [0.13, 5.4], [0.13, -5.4]], 48), tinta: new THREE.CylinderGeometry(0.1285, 0.1285, 9.9, 48),
  };
};
// ---------- Montblanc ----------
const LP: [number, number][] = [[0, 0.36], [0.2, 0.42], [0.36, 0.56], [0.44, 0.585], [0.55, 0.5], [0.72, 0.29], [0.88, 0.12], [1, 0.03]];
const largPena = (v: number) => { const i = Math.max(0, LP.findIndex((q) => q[0] >= v) - 1), a = LP[i], b = LP[i + 1], u = (v - a[0]) / (b[0] - a[0]), m = (q: number) => { const x = LP[Math.max(0, q - 1)], y = LP[Math.min(LP.length - 1, q + 1)]; return (y[1] - x[1]) / (y[0] - x[0]); }, h = b[0] - a[0]; return (2 * u ** 3 - 3 * u * u + 1) * a[1] + (u ** 3 - 2 * u * u + u) * h * m(i) + (3 * u * u - 2 * u ** 3) * b[1] + (u ** 3 - u * u) * h * m(i + 1); };
/** Chapa curvada da pena; `dentro` gera a faixa de ródio, recuada da borda. */
const pena = (dentro: boolean, fora: number) => {
  const nu = 28, nv = 80, pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const v = dentro ? 0.3 + (j / nv) * 0.56 : j / nv, u = (i / nu) * 2 - 1, w = Math.max(0.004, largPena(v) - (dentro ? 0.15 - 0.06 * v : 0)) * (dentro ? Math.min(1, Math.sqrt(j / nv / 0.1)) : 1), x = u * w, curva = 0.62 - 0.1 * v; pos.push(x, 3.6 + v * 3.05, 0.36 - 0.2 * v * v + fora - curva * x * x * 1.5); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
};
/** Estrela branca de seis pontas arredondadas, moldada sobre a cúpula da tampa. */
const estrela = () => {
  const n = 180, a = 24, pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= a; j++) for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2, c = 0.5 + 0.5 * Math.cos(6 * t), R = 0.27 + 0.2 * Math.pow(c, 0.75), q = (j / a) * R; pos.push(Math.sin(t) * q, 7.545 - 0.78 * q * q - 0.6 * q ** 4, Math.cos(t) * q); }
  for (let j = 0; j < a; j++) for (let i = 0; i < n; i++) { const p = j * (n + 1) + i, k = p + n + 1; idx.push(p, k, p + 1, p + 1, k, k + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
};
const gMont = () => {
  const ali: [number, number][] = [[0.0001, 3.3], [0.3, 3.3]]; for (let i = 0; i < 16; i++) { const y = 3.9 + i * 0.1, r = 0.31 - i * 0.011; ali.push([r, y], [r, y + 0.055], [r - 0.05, y + 0.06], [r - 0.05, y + 0.095]); } ali.push([0.04, 6.1], [0.0001, 6.12]);
  // clipe chato, mais largo embaixo, de cantos arredondados e com um vinco fino no meio
  const gc = (() => { const nv = 70, sec: [number, number][] = [[-1, -0.3], [-1, 0.45], [-0.86, 0.8], [-0.5, 0.97], [-0.07, 1], [0, 0.78], [0.07, 1], [0.5, 0.97], [0.86, 0.8], [1, 0.45], [1, -0.3]], K = sec.length, pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) { const v = j / nv, y = 6.7 - 3.75 * v, fim = Math.max(0, (v - 0.955) / 0.045), w = mistura(0.12, 0.2, THREE.MathUtils.smoothstep(v, 0, 0.8)) * Math.sqrt(Math.max(0.02, 1 - fim ** 2.4)), z = mistura(0.68, 0.96, THREE.MathUtils.smoothstep(v, 0, 0.16)) - 0.07 * v * (1 - v); for (const [a, b] of sec) pos.push(a * w, y, z + b * 0.075); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < K; i++) { const a = j * K + i, b = j * K + ((i + 1) % K); idx.push(a, a + K, b, b, a + K, b + K); } for (let i = 1; i < K - 1; i++) { const q = nv * K; idx.push(0, i, i + 1, q, q + i + 1, q + i); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g; })();
  return {
    corpo: suave([[0.5, -5.62], [0.6, -4.6], [0.69, -2.6], [0.725, -0.6], [0.715, 1.0], [0.66, 1.72], [0.655, 1.9]]), anelCorpo: new THREE.TorusGeometry(0.505, 0.035, 20, 96),
    cone: suave([[0.0001, -7.33], [0.16, -7.3], [0.32, -7.1], [0.42, -6.6], [0.49, -5.72], [0.485, -5.66]]), rosca: torno([[0.6, 1.88], [0.6, 2.0], [0.56, 2.02], [0.6, 2.08], [0.56, 2.14], [0.6, 2.2], [0.56, 2.26], [0.58, 2.34]]),
    secao: suave([[0.58, 2.3], [0.54, 2.6], [0.49, 3.2], [0.5, 3.6], [0.53, 3.74]]), anelSecao: new THREE.TorusGeometry(0.515, 0.045, 20, 96), fundo: new THREE.CircleGeometry(0.5, 64),
    pena: pena(false, 0), rodio: pena(true, 0.012), ali: torno(ali, 48), fenda: new THREE.BoxGeometry(0.014, 1.55, 0.01), respiro: new THREE.CircleGeometry(0.055, 32), bola: new THREE.SphereGeometry(0.036, 24, 16),
    tampa: suave([[0.73, 0.85], [0.79, 0.95], [0.815, 1.6], [0.82, 3.2], [0.79, 5.2], [0.72, 6.5], [0.7, 6.72]]), dentro: new THREE.CylinderGeometry(0.7, 0.72, 5.6, 64, 1, true), clipe: gc, janela: new THREE.BoxGeometry(0.075, 0.46, 0.02), colar: new THREE.TorusGeometry(0.7, 0.05, 20, 96),
    topo: torno([[0.7, 6.76], ...Array.from({length: 40}, (_, i): [number, number] => { const q = 0.7 * Math.cos((i / 39) * Math.PI / 2); return [Math.max(0.0001, q), q > 0.62 ? 6.76 + (0.7 - q) * 4.4 : 7.53 - 0.78 * q * q - 0.6 * q ** 4]; })], 120), branco: estrela(),
    anelF: new THREE.TorusGeometry(0.815, 0.032, 20, 120), anelL: torno([[0.8, -0.16], [0.845, -0.15], [0.855, 0], [0.845, 0.15], [0.8, 0.16], [0.79, 0], [0.8, -0.16]], 120),
    haste: new THREE.CylinderGeometry(0.13, 0.13, 5.2, 32), vedacao: torno([[0.0001, 1.1], [0.4, 1.08], [0.44, 0.9], [0.36, 0.75], [0.44, 0.6], [0.4, 0.42], [0.0001, 0.4]]), fuso: torno(Array.from({length: 41}, (_, i): [number, number] => [0.2 + (i % 2) * 0.06, -4.9 + i * 0.07])),
  };
};
let cB: ReturnType<typeof gBic> | null = null, cM: ReturnType<typeof gMont> | null = null;

export const PecaBic: React.FC<{id: Id; m: Mats}> = ({id, m}) => {
  const g = (cB ??= gBic());
  if (id === 'corpo') return <><M g={g.corpo} m={m.cristal} p={[0, -7, 0]} sombra={false} o={3} /></>;
  if (id === 'tampa') return <><M g={g.tampa} m={m.azul} /><M g={g.aba} m={m.azul} /><mesh material={m.furo} position={[0, 7.22, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.13, 24]} /></mesh></>;
  if (id === 'tampinha') return <><M g={g.tampinha} m={m.azul} /><M g={g.miolo} m={m.azul} /></>;
  if (id === 'ponta') return <><M g={g.adaptador} m={m.leite} /><M g={g.nariz} m={m.latao} /></>;
  if (id === 'esfera') return <M g={g.esfera} m={m.aco} p={[0, 7.02, 0]} />;
  return <><M g={g.tinta} m={m.tinta} p={[0, 0.1, 0]} o={1} /><M g={g.tubo} m={m.tubo} p={[0, -0.4, 0]} sombra={false} o={2} /></>;
};
/** `k` abre os três anéis: 0 = separados, 1 = no lugar. */
export const PecaMont: React.FC<{id: Id; m: Mats; k?: number}> = ({id, m, k = 1}) => {
  const g = (cM ??= gMont()), deita: [number, number, number] = [Math.PI / 2, 0, 0];
  if (id === 'corpo') return <><M g={g.corpo} m={m.resina} /><M g={g.cone} m={m.resina} /><M g={g.anelCorpo} m={m.ouro} p={[0, -5.64, 0]} r={deita} />{Array.from({length: 18}, (_, i) => { const a = (i / 18) * Math.PI * 2; return <M key={i} g={g.janela} m={m.janela} p={[Math.sin(a) * 0.685, 1.4, Math.cos(a) * 0.685]} r={[0, a, 0]} />; })}<M g={g.rosca} m={m.resina} /><M g={g.secao} m={m.resina} /><M g={g.anelSecao} m={m.ouro} p={[0, 3.74, 0]} r={deita} /><M g={g.fundo} m={m.fosco} p={[0, 3.72, 0]} r={[-Math.PI / 2, 0, 0]} /></>;
  if (id === 'ponta') return <><M g={g.ali} m={m.fosco} p={[0, 0, -0.02]} /><M g={g.pena} m={m.ouro} /><M g={g.rodio} m={m.rodio} /><M g={g.respiro} m={m.preto} p={[0, 4.95, 0.345]} r={[-0.06, 0, 0]} /><M g={g.fenda} m={m.preto} p={[0, 5.78, 0.285]} r={[-0.093, 0, 0]} /><M g={g.bola} m={m.rodio} p={[0, 6.66, 0.15]} /></>;
  if (id === 'tampa') return <><M g={g.tampa} m={m.resina} /><M g={g.dentro} m={m.preto} p={[0, 3.7, 0]} sombra={false} /><M g={g.clipe} m={m.ouro} /><M g={g.colar} m={m.ouro} p={[0, 6.74, 0]} r={deita} /></>;
  if (id === 'tampinha') return <><M g={g.topo} m={m.resina} /><M g={g.branco} m={m.marfim} /></>;
  if (id === 'esfera') return <><M g={g.anelF} m={m.ouro} p={[0, 1.18 - (1 - k) * 0.75, 0]} r={deita} /><M g={g.anelL} m={m.ouro} p={[0, 1.45, 0]} /><M g={g.anelF} m={m.ouro} p={[0, 1.72 + (1 - k) * 0.75, 0]} r={deita} /></>;
  return <><M g={g.haste} m={m.ouro} p={[0, -2, 0]} /><M g={g.vedacao} m={m.fosco} /><M g={g.fuso} m={m.ouro} /></>;
};
