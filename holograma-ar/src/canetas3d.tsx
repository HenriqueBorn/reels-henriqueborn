import {useThree} from '@react-three/fiber';
import {useMemo} from 'react';
import * as THREE from 'three';

/** Unidade: 1 = 1 cm. Ponta para cima; a caneta montada e fechada vai de -7.3 a 7.3 no eixo Y. */
export type Id = 'tampa' | 'tampinha' | 'ponta' | 'esfera' | 'carga' | 'corpo';
export const IDS: Id[] = ['tampa', 'tampinha', 'ponta', 'esfera', 'carga', 'corpo'];
export const CENTRO_BIC: Record<Id, number> = {tampa: 4.4, tampinha: -7.1, ponta: 6.1, esfera: 7.02, carga: -0.4, corpo: -0.7};
export const CENTRO_MONT: Record<Id, number> = {tampa: 4.0, tampinha: 7.2, ponta: 5.1, esfera: 1.45, carga: -2.2, corpo: -2.0};

const V = (p: [number, number][]) => p.map(([x, y]) => new THREE.Vector2(x, y));
const torno = (p: [number, number][], n = 72) => new THREE.LatheGeometry(V(p), n);
/** Perfil suave que passa pelos pontos. */
const suave = (p: [number, number][], n = 60) => new THREE.LatheGeometry(new THREE.CatmullRomCurve3(p.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'catmullrom', 0.35).getPoints(n).map((v) => new THREE.Vector2(Math.max(0.0001, v.x), v.y)), 96);

/** Estúdio virtual: caixas de luz que aparecem como reflexos compridos. */
const estudio = (claro: boolean, quente = false) => {
  const s = new THREE.Scene(); s.background = new THREE.Color(claro ? 0.62 : 0.012, claro ? 0.65 : 0.012, claro ? 0.7 : 0.014);
  const luz = (x: number, y: number, z: number, w: number, h: number, v: number, cor = '#ffffff') => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(cor).multiplyScalar(v), side: THREE.DoubleSide})); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  if (claro) { luz(-7, 3, 5, 5, 14, 5); luz(8, 0, 2, 2.5, 14, 4); luz(0, 10, 2, 12, 5, 4); luz(3, 0, 9, 1.2, 12, 0.02, '#223'); luz(-9, 0, -3, 2, 14, 0.02); }
  else { luz(-7, 1, 4.5, 2.6, 16, 9); luz(8, 0, 1.5, 1.2, 16, 11, '#ffe9c8'); luz(3.2, 2, 9, 0.5, 12, 3); luz(0, 11, 3, 9, 3, 7); luz(0, -10, 3, 8, 2, 1.5, '#ffd9a0'); }
  if (quente) { s.background = new THREE.Color(0.3, 0.25, 0.19); luz(0, 4, 10, 5, 7, 1.3, '#fff0d4'); luz(-4, -6, 7, 5, 6, 0.9, '#ffe2b0'); }
  return s;
};

export const useMateriais = () => {
  const {gl} = useThree();
  return useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl), eC = pm.fromScene(estudio(true), 0.02).texture, eE = pm.fromScene(estudio(false), 0.012).texture, eO = pm.fromScene(estudio(false, true), 0.02).texture;
    const P = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial({side: THREE.DoubleSide, ...o});
    const cristal = (cor: string, base: number, borda: number) => {
      const m = P({color: cor, roughness: 0.06, metalness: 0, envMap: eC, envMapIntensity: 0.9, transparent: true, depthWrite: false, opacity: 1, flatShading: true});
      m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float bq = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 1.6); diffuseColor.a = clamp(mix(${base.toFixed(2)}, ${borda.toFixed(2)}, bq) + max(0.0, dot(totalEmissiveRadiance + reflectedLight.indirectSpecular + reflectedLight.directSpecular, vec3(0.33))) * 0.35, 0.0, 1.0);\n#include <opaque_fragment>`); };
      return m;
    };
    return {
      azul: P({color: '#0b3fb5', roughness: 0.3, envMap: eC, envMapIntensity: 0.85, clearcoat: 0.3, clearcoatRoughness: 0.25}),
      tinta: P({color: '#0a1f7a', roughness: 0.4, envMap: eC, envMapIntensity: 0.6}),
      cristal: cristal('#a9c3dc', 0.24, 0.95), tubo: cristal('#c6d6e6', 0.2, 0.75),
      leite: P({color: '#e9eef2', roughness: 0.35, envMap: eC, envMapIntensity: 0.8}),
      latao: P({color: '#c9973f', metalness: 1, roughness: 0.22, envMap: eC, envMapIntensity: 1}),
      aco: P({color: '#c3c9d1', metalness: 1, roughness: 0.08, envMap: eC, envMapIntensity: 1}),
      furo: new THREE.MeshBasicMaterial({color: '#071b52'}),
      resina: P({color: '#050506', roughness: 0.045, envMap: eE, envMapIntensity: 1.15, clearcoat: 1, clearcoatRoughness: 0.02}),
      ouro: P({color: '#f0b64c', metalness: 1, roughness: 0.15, envMap: eO, envMapIntensity: 1.35}),
      rodio: P({color: '#e6e8ec', metalness: 1, roughness: 0.18, envMap: eO, envMapIntensity: 1.1}),
      fosco: P({color: '#0c0c0e', roughness: 0.42, envMap: eE, envMapIntensity: 0.9}),
      marfim: P({color: '#f7f4ec', roughness: 0.2, envMap: eE, envMapIntensity: 0.5, emissive: '#f7f4ec', emissiveIntensity: 0.42, clearcoat: 1}),
      preto: new THREE.MeshBasicMaterial({color: '#050505', side: THREE.DoubleSide}),
    };
  }, [gl]);
};
export type Mats = ReturnType<typeof useMateriais>;
const M: React.FC<{g: THREE.BufferGeometry; m: THREE.Material; sombra?: boolean; p?: [number, number, number]; r?: [number, number, number]; s?: [number, number, number]; o?: number}> = ({g, m, sombra = true, p, r, s, o}) => <mesh geometry={g} material={m} castShadow={sombra} position={p} rotation={r} scale={s} renderOrder={o} />;

// ---------- Bic ----------
const gBic = () => {
  const hex = (r: number, h: number) => { const f = new THREE.Shape(); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3, b = a + 0.09, c = a - 0.09; (i ? f.lineTo(Math.cos(c) * r, Math.sin(c) * r) : f.moveTo(Math.cos(c) * r, Math.sin(c) * r)); f.lineTo(Math.cos(b) * r, Math.sin(b) * r); } const furo = new THREE.Path(); furo.absarc(0, 0, r * 0.6, 0, Math.PI * 2, true); f.holes.push(furo); const g = new THREE.ExtrudeGeometry(f, {depth: h, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.02, bevelSegments: 1, curveSegments: 28}); g.rotateX(-Math.PI / 2); return g; };
  const clipe = new THREE.Shape(); clipe.moveTo(-0.15, 0); clipe.lineTo(0.15, 0); clipe.lineTo(0.11, -4.35); clipe.absarc(0, -4.35, 0.11, 0, Math.PI, true); clipe.lineTo(-0.15, 0);
  return {
    corpo: hex(0.42, 12.6), tampa: torno([[0.13, 7.3], [0.3, 7.28], [0.36, 7.15], [0.4, 6.4], [0.5, 4.8], [0.53, 1.55], [0.47, 1.55], [0.45, 4.8], [0.34, 6.4], [0.28, 7.1], [0.13, 7.2], [0.13, 7.3]]),
    clipe: new THREE.ExtrudeGeometry(clipe, {depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3}), ponte: new THREE.BoxGeometry(0.28, 0.5, 0.42),
    tampinha: torno([[0.0001, -7.32], [0.3, -7.3], [0.36, -7.24], [0.37, -7.05], [0.25, -7.03], [0.24, -6.75], [0.0001, -6.75]]),
    adaptador: torno([[0.24, 5.0], [0.25, 5.55], [0.37, 5.57], [0.36, 5.75], [0.2, 6.35], [0.12, 6.38]]), nariz: torno([[0.13, 6.2], [0.135, 6.42], [0.1, 6.5], [0.095, 6.75], [0.05, 7.0], [0.036, 7.01]]),
    esfera: new THREE.SphereGeometry(0.05, 48, 32), tubo: new THREE.CylinderGeometry(0.16, 0.16, 10.8, 40, 1, true), tinta: new THREE.CylinderGeometry(0.115, 0.115, 9.6, 32),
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
  const clipe = new THREE.CatmullRomCurve3([[0, 6.72, 0.66], [0, 6.66, 0.98], [0, 6.2, 1.04], [0, 4.6, 0.98], [0, 3.35, 0.9], [0, 3.05, 0.93]].map((p) => new THREE.Vector3(...(p as [number, number, number]))));
  const gc = new THREE.TubeGeometry(clipe, 80, 0.1, 16);
  { const p = gc.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = THREE.MathUtils.smoothstep(y, 3, 6.4); p.setX(i, p.getX(i) * (1.05 + 0.75 * k)); } gc.computeVertexNormals(); }
  return {
    corpo: suave([[0.5, -5.62], [0.6, -4.6], [0.69, -2.6], [0.725, -0.6], [0.715, 1.0], [0.66, 1.72], [0.655, 1.9]]), anelCorpo: new THREE.TorusGeometry(0.505, 0.035, 20, 96),
    cone: suave([[0.0001, -7.33], [0.16, -7.3], [0.32, -7.1], [0.42, -6.6], [0.49, -5.72], [0.485, -5.66]]), rosca: torno([[0.6, 1.88], [0.6, 2.0], [0.56, 2.02], [0.6, 2.08], [0.56, 2.14], [0.6, 2.2], [0.56, 2.26], [0.58, 2.34]]),
    secao: suave([[0.58, 2.3], [0.54, 2.6], [0.49, 3.2], [0.5, 3.6], [0.53, 3.74]]), anelSecao: new THREE.TorusGeometry(0.515, 0.045, 20, 96), fundo: new THREE.CircleGeometry(0.5, 64),
    pena: pena(false, 0), rodio: pena(true, 0.012), ali: torno(ali, 48), fenda: new THREE.BoxGeometry(0.014, 1.55, 0.01), respiro: new THREE.CircleGeometry(0.055, 32), bola: new THREE.SphereGeometry(0.036, 24, 16),
    tampa: suave([[0.73, 0.85], [0.79, 0.95], [0.815, 1.6], [0.82, 3.2], [0.79, 5.2], [0.72, 6.5], [0.7, 6.72]]), dentro: new THREE.CylinderGeometry(0.7, 0.72, 5.6, 64, 1, true), clipe: gc, gota: new THREE.SphereGeometry(0.15, 32, 24), colar: new THREE.TorusGeometry(0.7, 0.05, 20, 96),
    topo: torno([[0.7, 6.76], ...Array.from({length: 40}, (_, i): [number, number] => { const q = 0.7 * Math.cos((i / 39) * Math.PI / 2); return [Math.max(0.0001, q), q > 0.62 ? 6.76 + (0.7 - q) * 4.4 : 7.53 - 0.78 * q * q - 0.6 * q ** 4]; })], 120), branco: estrela(),
    anelF: new THREE.TorusGeometry(0.815, 0.032, 20, 120), anelL: torno([[0.8, -0.16], [0.845, -0.15], [0.855, 0], [0.845, 0.15], [0.8, 0.16], [0.79, 0], [0.8, -0.16]], 120),
    haste: new THREE.CylinderGeometry(0.13, 0.13, 5.2, 32), vedacao: torno([[0.0001, 1.1], [0.4, 1.08], [0.44, 0.9], [0.36, 0.75], [0.44, 0.6], [0.4, 0.42], [0.0001, 0.4]]), fuso: torno(Array.from({length: 41}, (_, i): [number, number] => [0.2 + (i % 2) * 0.06, -4.9 + i * 0.07])),
  };
};
let cB: ReturnType<typeof gBic> | null = null, cM: ReturnType<typeof gMont> | null = null;

export const PecaBic: React.FC<{id: Id; m: Mats}> = ({id, m}) => {
  const g = (cB ??= gBic());
  if (id === 'corpo') return <><M g={g.corpo} m={m.cristal} p={[0, -7, 0]} sombra={false} o={3} /></>;
  if (id === 'tampa') return <><M g={g.tampa} m={m.azul} /><M g={g.ponte} m={m.azul} p={[0, 6.35, 0.5]} /><M g={g.clipe} m={m.azul} p={[0, 6.6, 0.68]} /><mesh material={m.furo} position={[0, 7.25, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.13, 24]} /></mesh></>;
  if (id === 'tampinha') return <M g={g.tampinha} m={m.azul} />;
  if (id === 'ponta') return <><M g={g.adaptador} m={m.leite} /><M g={g.nariz} m={m.latao} /></>;
  if (id === 'esfera') return <M g={g.esfera} m={m.aco} p={[0, 7.02, 0]} />;
  return <><M g={g.tinta} m={m.tinta} p={[0, 0.1, 0]} o={1} /><M g={g.tubo} m={m.tubo} p={[0, -0.4, 0]} sombra={false} o={2} /></>;
};
/** `k` abre os três anéis: 0 = separados, 1 = no lugar. */
export const PecaMont: React.FC<{id: Id; m: Mats; k?: number}> = ({id, m, k = 1}) => {
  const g = (cM ??= gMont()), deita: [number, number, number] = [Math.PI / 2, 0, 0];
  if (id === 'corpo') return <><M g={g.corpo} m={m.resina} /><M g={g.cone} m={m.resina} /><M g={g.anelCorpo} m={m.ouro} p={[0, -5.64, 0]} r={deita} /><M g={g.rosca} m={m.resina} /><M g={g.secao} m={m.resina} /><M g={g.anelSecao} m={m.ouro} p={[0, 3.74, 0]} r={deita} /><M g={g.fundo} m={m.fosco} p={[0, 3.72, 0]} r={[-Math.PI / 2, 0, 0]} /></>;
  if (id === 'ponta') return <><M g={g.ali} m={m.fosco} p={[0, 0, -0.02]} /><M g={g.pena} m={m.ouro} /><M g={g.rodio} m={m.rodio} /><M g={g.respiro} m={m.preto} p={[0, 4.95, 0.345]} r={[-0.06, 0, 0]} /><M g={g.fenda} m={m.preto} p={[0, 5.78, 0.285]} r={[-0.093, 0, 0]} /><M g={g.bola} m={m.rodio} p={[0, 6.66, 0.15]} /></>;
  if (id === 'tampa') return <><M g={g.tampa} m={m.resina} /><M g={g.dentro} m={m.preto} p={[0, 3.7, 0]} sombra={false} /><M g={g.clipe} m={m.ouro} /><M g={g.gota} m={m.ouro} p={[0, 3.05, 0.95]} s={[0.85, 1.25, 0.6]} /><M g={g.colar} m={m.ouro} p={[0, 6.74, 0]} r={deita} /></>;
  if (id === 'tampinha') return <><M g={g.topo} m={m.resina} /><M g={g.branco} m={m.marfim} /></>;
  if (id === 'esfera') return <><M g={g.anelF} m={m.ouro} p={[0, 1.18 - (1 - k) * 0.75, 0]} r={deita} /><M g={g.anelL} m={m.ouro} p={[0, 1.45, 0]} /><M g={g.anelF} m={m.ouro} p={[0, 1.72 + (1 - k) * 0.75, 0]} r={deita} /></>;
  return <><M g={g.haste} m={m.ouro} p={[0, -2, 0]} /><M g={g.vedacao} m={m.fosco} /><M g={g.fuso} m={m.ouro} /></>;
};
