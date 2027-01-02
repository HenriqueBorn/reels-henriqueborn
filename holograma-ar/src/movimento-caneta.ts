import {Easing} from 'remotion';
import * as THREE from 'three';
import C from '../config/caneta.json';
import {CENTRO_BIC, CENTRO_MONT, IDS, Id} from './canetas3d';
import {mistura, rampa} from './dados';

/** Movimento puro (sem desenho): onde está cada peça e a câmera em um instante. Unidade: cm. Usado pelo Blender e pelas letras. */
type V3 = [number, number, number]; type Passo = {t: number; d: number; p: V3; s?: number; e?: (x: number) => number};
export const sai = Easing.bezier(0.16, 1, 0.3, 1), vaivem = Easing.bezier(0.7, 0, 0.2, 1); const pousa = Easing.bezier(0.3, 0.9, 0.35, 1), bate = Easing.in(Easing.cubic), salto = Easing.out(Easing.back(1.1));
export const FOV = 16, ALTURA_PAPEL = 26, CHAO = {papel: -0.56, noite: -0.87}; const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
// posição na mesa, tamanho e giro; z apoia cada peça na superfície
const MESA: Record<Id, {bic: V3; mont: V3; sb: number; sm: number; gb: number; gm: number}> = {
  tampa: {bic: [-4.9, 3.1, 0], mont: [-4.9, 3.1, -0.1], sb: 1, sm: 0.92, gb: -0.55, gm: -0.5}, tampinha: {bic: [-4.9, -4.3, 0.37], mont: [-4.9, -4.3, 0.22], sb: 2.5, sm: 1.5, gb: 0.3, gm: 0.3},
  corpo: {bic: [-1.55, 0, -0.19], mont: [-1.55, 0, -0.14], sb: 1, sm: 1, gb: 0, gm: 0.2}, carga: {bic: [1.35, 0, -0.39], mont: [1.35, 0, -0.42], sb: 1, sm: 1, gb: 0, gm: 0},
  ponta: {bic: [4.6, 3.9, 0.22], mont: [4.6, 3.9, -0.3], sb: 2.1, sm: 1.5, gb: 0.3, gm: -0.1}, esfera: {bic: [4.6, -3.1, 0.15], mont: [4.6, -3.1, 0.55], sb: 14, sm: 1.35, gb: 0, gm: 0.2},
};
const E = C.etapas.map((e) => e.t), ALTO = 7.6, F = C.final.t, W = C.varredura, DE = E[1] - E[0];
const PASSOS: Record<Id, Passo[]> = (() => {
  const c = (id: Id, dy = 0): V3 => [0, CENTRO_MONT[id] + dy, 0], cai = {t: C.clique - 0.3, d: 0.3, e: bate}, fora = (x: number, y: number): Passo => ({t: E[0] - 0.05, d: 0.4, p: [x, y, 1], e: vaivem}), muda = (t: number, p: V3): Passo => ({t, d: 0.001, p});
  return {
    ponta: [{t: E[0], d: 0.5, p: c('ponta'), e: vaivem}],
    carga: [fora(1.35, -24), muda(E[1] - 0.1, [0, -20, 0]), {t: E[1], d: 0.4, p: c('carga')}],
    corpo: [fora(-1.55, -24), muda(E[1] - 0.1, [0, -24, 0]), {t: E[1] + 0.22, d: 0.42, p: c('corpo'), e: vaivem}],
    tampa: [fora(-16, 3), muda(E[2] - 0.2, c('tampa', 26)), {t: E[2] - 0.05, d: 0.4, p: c('tampa', ALTO)}, {...cai, p: c('tampa')}],
    esfera: [fora(16, -3), muda(E[2] - 0.2, c('esfera', -24)), {t: E[2] + 0.02, d: 0.62, p: c('esfera', ALTO), e: salto}, {...cai, p: c('esfera')}],
    tampinha: [fora(-16, -4), muda(E[3] - 0.2, c('tampinha', 22)), {t: E[3] + 0.18, d: 0.34, p: c('tampinha', ALTO), e: bate}, {...cai, p: c('tampinha')}],
  };
})();
const cameraNoite = (t: number) => {
  const k: [number, number, number, number, number][] = [[E[0], 0.5, 9.5, 5.9, 0], [E[1], 0.5, 23, 2.6, 0], [E[2] - 0.05, 0.5, 11.5, 12.15, 0.12], [E[3], 0.5, 9.5, 15, 0.62], [E[4] - 0.05, 0.5, 26.5, 3.1, 0], [F, 0.6, 27.5, 0.95, 0]];
  let h = ALTURA_PAPEL, y = -0.15, el = 0; for (const [a, d, hh, yy, e] of k) { const u = rampa(t, a, d, vaivem); h = Math.exp(mistura(Math.log(h), Math.log(hh), u)); y = mistura(y, yy, u); el = mistura(el, e, u); }
  // aproximação lenta dentro de cada etapa, como câmera na mão de um operador
  for (const a of E) h *= 1 - 0.04 * rampa(t, a + 0.4, DE - 0.4, Easing.linear) * (1 - rampa(t, a + DE, 0.3));
  if (t > C.clique) y += Math.exp(-(t - C.clique) * 16) * Math.sin((t - C.clique) * 75) * 0.12 * (t < F ? 1 : 0);
  const d = h / 2 / TAN; return {pos: [0, y + Math.sin(el) * d, Math.cos(el) * d] as V3, alvo: [0, y, 0] as V3, h};
};
const matriz = (pais: THREE.Matrix4, p: V3, r: V3, s: number, cy: number) => pais.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(s, s, s))).multiply(new THREE.Matrix4().makeTranslation(0, -cy, 0));
const grupo = (x: number, y: number, rz: number, ry: number) => new THREE.Matrix4().makeTranslation(x, y, 0).multiply(new THREE.Matrix4().makeRotationZ(rz)).multiply(new THREE.Matrix4().makeRotationY(ry));

/** Papel: a câmera fica fixa, de cima, e a caneta é um objeto deitado no caderno. */
export const papel = (t: number) => {
  const d = ALTURA_PAPEL / 2 / TAN, cam = {pos: [0, -0.15, d] as V3, alvo: [0, -0.15, 0] as V3, h: ALTURA_PAPEL}; const fim = t >= F, rola = rampa(t, -0.15, 0.85, pousa), vira = rampa(t, 1.72, 0.42, vaivem);
  const g = fim ? grupo(-3.68, -1.1, 0.09, -0.85) : grupo(mistura(mistura(5, 0, rola), 0, vira), mistura(-2.5, 0, vira), -0.34 * (1 - vira), mistura(-0.8 + (1 - rola) * 9, 0, vira));
  return {cam, pecas: Object.fromEntries(IDS.map((id) => { const k = C.pecas.find((x) => x.id === id)!, u = fim ? 0 : rampa(t, k.t, 0.38, pousa), m = MESA[id], cy = CENTRO_BIC[id], arco = Math.sin(Math.PI * u) * 2; return [id, matriz(g, [mistura(0, m.bic[0], u), mistura(cy, m.bic[1], u), mistura(0, m.bic[2], u) + arco], [0, u * m.gb + Math.sin(Math.PI * u) * (id === 'corpo' ? 0 : 1.1), 0], mistura(1, m.sb, u), cy).toArray()]; }))};
};
export const noite = (t: number) => {
  const kF = rampa(t, F, 0.6, vaivem), g = grupo(4.0 * kF - 0.57 * rampa(t, C.final.t2 + 0.25, 0.6, vaivem), 0, -0.09 * kF, 0), monta = rampa(t, E[0], 0.5);
  return {cam: cameraNoite(t), abre: rampa(t, E[2] + 0.5, 0.28, salto), pecas: Object.fromEntries(IDS.map((id) => {
    const m = MESA[id], cy = CENTRO_MONT[id]; if (id === 'carga' && t > E[1] + 0.75) return [id, null]; let p = m.mont, s = m.sm; for (const k of PASSOS[id]) { const u = rampa(t, k.t, k.d, k.e ?? sai); p = p.map((v, i) => mistura(v, k.p[i], u)) as V3; s = mistura(s, k.s ?? 1, u); }
    const giro = mistura(m.gm, id === 'ponta' ? Math.sin((t - E[0]) * 2.2) * 0.3 * Math.max(0, 1 - (t - E[1])) : id === 'corpo' ? 0 : mistura(-0.5, -0.3, rampa(t, E[2], 2.2, Easing.linear)), monta), tomba = id === 'esfera' ? 0.62 : id === 'tampinha' ? 0.5 : 0;
    return [id, matriz(g, p, [tomba * (1 - monta), giro, 0], s, cy).toArray()]; }))};
};
/** Altura da linha dourada (cm, no plano da mesa) durante a troca. */
export const linha = (t: number) => mistura(13.6, -13.9, rampa(t, W.t, W.dur, Easing.inOut(Easing.quad)));
/** Borda entre papel e noite no encerramento, em px. */
export const divisa = (t: number) => 540 * rampa(t, F, 0.6, vaivem) - 80 * rampa(t, C.final.t2 + 0.25, 0.6, vaivem);
