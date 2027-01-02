/** Movimento do mundo em metros, no espaço da câmera (x direita, y baixo, z fundo). Apoiado na palma ou em voo balístico. */
import {Easing} from 'remotion';
import {rampa} from './dados';

export type V = [number, number, number];
export type Mao3D = {fps: number; total: number; largura: number; altura: number; foco: number; arremessos: {soltar: number; pegar: number}[]; posicao: V[]; normal: V[]};
export type ConfigMundo = {
  camera: {inclinacao_graus: number}; gravidade: number; obturador: number;
  mundo: {raio_m: number; apoio_normal: number; giro_inicial: number; giro_por_segundo: number; giro_no_ar: number; eixo_graus: number; nuvens: number; atmosfera: number};
  aparecer: {inicio: number; duracao: number};
  luz: {direcao: V; principal: number; ambiente: number; rebatida: number; exposicao: number};
};
const mais = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: V): V => { const m = Math.hypot(...a); return [a[0] / m, a[1] / m, a[2] / m]; };
const ler = (v: V[], q: number): V => { const i = Math.max(0, Math.min(v.length - 1, q)), a = Math.floor(i), b = Math.min(v.length - 1, a + 1); return mais(v[a], mais(v[b], v[a], -1), i - a); };

export const cimaDaCamera = (c: ConfigMundo): V => { const t = (c.camera.inclinacao_graus * Math.PI) / 180; return [0, -Math.cos(t), -Math.sin(t)]; };

/** Subquadros por quadro: muitos nos arremessos, poucos com o mundo parado. `fino` = false usa 1 (prévia). */
export const amostragem = (m: Mao3D, fino: boolean) => Array.from({length: m.total}, (_, i) => (!fino ? 1 : m.arremessos.some((a) => i >= a.soltar - 7 && i <= a.pegar + 5) || i < 45 ? 10 : 2));
export const instantes = (m: Mao3D, c: ConfigMundo, fino: boolean) => amostragem(m, fino).flatMap((s, i) => Array.from({length: s}, (_, k) => i + ((k + 0.5) / s) * c.obturador));

export const estado = (m: Mao3D, c: ConfigMundo, q: number) => {
  const cima = cimaDaCamera(c), R = c.mundo.raio_m;
  const apoiado = (k: number): V => mais(ler(m.posicao, k), norm(mais([cima[0] * (1 - c.mundo.apoio_normal), cima[1] * (1 - c.mundo.apoio_normal), cima[2] * (1 - c.mundo.apoio_normal)], ler(m.normal, k), c.mundo.apoio_normal)), R * 1.02);
  let centro = apoiado(q), giro = c.mundo.giro_inicial + (c.mundo.giro_por_segundo * q) / m.fps, noAr = false;
  for (const a of m.arremessos) {
    const i = a.soltar - 1, f = a.pegar - 1, T = (f - i) / m.fps, t = (q - i) / m.fps;
    // p(t) = p0 + v0 t - g t²/2, com v0 escolhido para cair exatamente na palma no quadro de pegar
    if (q > i && q < f) { const p0 = apoiado(i), p1 = apoiado(f), k = t / T; centro = mais(mais(p0, mais(p1, p0, -1), k), cima, 0.5 * c.gravidade * t * (T - t)); noAr = true; }
    // giro extra: constante no ar (sem torque), freado pela mão ao pegar
    if (t > 0) giro += c.mundo.giro_no_ar * (Math.min(t, T) + (t > T ? 0.12 * (1 - Math.exp(-(t - T) / 0.12)) : 0));
  }
  const s = q / m.fps, surge = rampa(s, c.aparecer.inicio, c.aparecer.duracao, Easing.inOut(Easing.cubic));
  const tamanho = rampa(s, c.aparecer.inicio, c.aparecer.duracao * 0.55, Easing.out(Easing.back(1.4)));
  return {centro: mais(ler(m.posicao, q), mais(centro, ler(m.posicao, q), -1), Math.max(tamanho, 0.001)), raio: R * tamanho, giro: giro - 220 * (1 - surge), surge, noAr};
};
