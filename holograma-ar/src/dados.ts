import {Easing, interpolate} from 'remotion';

export type Quadro = {x: number; y: number; escala: number; rotacao: number; inclinacao_x: number; inclinacao_y: number; visivel: boolean; velocidade: number};
export type Movimento = {fps: number; total: number; linha_mesa_y: number; toques: {quadro: number; x: number; y: number}[]; quadros: Quadro[]};
export type Valor = {dado?: string; de?: number; ate?: number; casas?: number; digitos?: number; prefixo?: string; sufixo?: string};
export type Grafico = {tipo: 'linha' | 'barras3d' | 'trajetoria3d' | 'medidor'; dado?: string; valores?: number[]; quantidade?: number; titulo: string};
export type Tela = {inicio: number; etiqueta: string; numero: Valor; legenda: string; grafico: Grafico; rodape: {rotulo: string; valor: Valor}[]};
export type Config = {
  cores: {azul: string; branco: string; amarelo: string; vidro: string};
  tempo: {entrada_inicio: number; entrada_duracao: number; saida_inicio: number; saida_duracao: number; transicao: number};
  painel: {largura: number; altura: number; centro_x: number; centro_y: number; giro_y: number; giro_x: number; acompanhamento: number; limite_x: number; limite_y: number};
  digitacao: {ativo: boolean; texto: string; tamanho: number};
  teclado: {ativo: boolean; centro_x: number; largura: number; profundidade: number; inclinacao: number; colunas: number; linhas: number; inicio: number};
  projetor: {deslocamento_x: number; deslocamento_y: number};
  particulas: number; obturador: number; telas: Tela[];
};

export const lim = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
export const rampa = (t: number, ini: number, dur: number, easing = Easing.bezier(0.16, 1, 0.3, 1)) => interpolate(t, [ini, ini + Math.max(dur, 1e-4)], [0, 1], {...lim, easing});
export const mistura = (a: number, b: number, k: number) => a + (b - a) * k;

export const amostrar = (v: number[], q: number) => {
  const i = Math.max(0, Math.min(v.length - 1, q)), a = Math.floor(i), b = Math.min(v.length - 1, a + 1);
  return mistura(v[a], v[b], i - a);
};

const gauss = (v: number[], s: number) => v.map((_, i) => {
  let soma = 0, peso = 0;
  for (let k = -Math.ceil(3 * s); k <= 3 * s; k++) {
    const w = Math.exp(-(k * k) / (2 * s * s)); soma += w * v[Math.max(0, Math.min(v.length - 1, i + k))]; peso += w;
  }
  return soma / peso;
});

/** Séries derivadas do rastreamento, calculadas uma vez e lidas por quadro (determinístico). */
export const preparar = (m: Movimento, c: Config) => {
  const q = m.quadros, n = q.length;
  const ini = Math.round(c.tempo.entrada_inicio * m.fps), corte = 1400;
  const segue = q.map((k) => k.visivel && k.velocidade < corte);
  // referência = posição da mão quando o holograma nasce
  const ref = q[Math.min(n - 1, ini + 8)];
  const alvo = (ch: 'x' | 'y' | 'rotacao' | 'escala', base: number) => {
    const r: number[] = []; let u = base;
    for (let i = 0; i < n; i++) { u = segue[i] ? q[i][ch] : mistura(u, base, 0.06); r.push(u); }
    return r;
  };
  const macio = (v: number[], base: number, l: number) => gauss(v.map((k) => l * Math.tanh(((k - base) * c.painel.acompanhamento) / l)), 1.6);
  const vel = q.map((k) => (k.visivel ? Math.min(k.velocidade, 2200) : 0));
  let d = 0; const distancia = q.map((k, i) => (i && k.visivel && q[i - 1].visivel ? (d += Math.hypot(k.x - q[i - 1].x, k.y - q[i - 1].y)) : d));
  return {
    n, fps: m.fps, bruto: q,
    x: q.map((k) => k.x), y: q.map((k) => k.y),
    presenca: gauss(q.map((k) => (k.visivel && k.velocidade < corte ? 1 : 0)), 1.2),
    dx: macio(alvo('x', ref.x), ref.x, c.painel.limite_x), dy: macio(alvo('y', ref.y), ref.y, c.painel.limite_y),
    giro: gauss(alvo('rotacao', 0), 2), escala: gauss(alvo('escala', 1), 2),
    velocidade: gauss(vel, 1), distancia, toques: m.toques, mesa: m.linha_mesa_y,
  };
};
export type Series = ReturnType<typeof preparar>;

export const lerDado = (s: Series, nome: string, q: number): number => {
  switch (nome) {
    case 'toques': return s.toques.filter((k) => k.quadro - 1 <= q).length;
    case 'distancia': return amostrar(s.distancia, q);
    case 'velocidade': return amostrar(s.velocidade, q);
    case 'quadro': return Math.min(s.n, Math.floor(q) + 1);
    case 'progresso': return Math.min(100, ((q + 1) / s.n) * 100);
    case 'x': return amostrar(s.x, q);
    case 'y': return amostrar(s.y, q);
    case 'rotacao': return amostrar(s.giro, q);
    case 'escala': return amostrar(s.escala, q);
    default: throw new Error(`Dado desconhecido: ${nome}`);
  }
};

/** k = progresso 0..1 da entrada da tela: o contador sobe até o valor atual. */
export const formatar = (v: Valor, s: Series, q: number, k: number) => {
  const n = v.dado ? lerDado(s, v.dado, q) * (v.dado === 'toques' ? 1 : k) : mistura(v.de ?? 0, v.ate ?? 0, k);
  const t = n.toLocaleString('pt-BR', {minimumFractionDigits: v.casas ?? 0, maximumFractionDigits: v.casas ?? 0});
  return `${v.prefixo ?? ''}${t.padStart(v.digitos ?? 0, '0')}${v.sufixo ?? ''}`.replace(/^-(0(,0+)?)(\D*)$/, '$1$3');
};
