import {useMemo} from 'react';
import {interpolate} from 'remotion';
import {Bloco, Texto, Traco, V3, arco} from './componentes';
import {Config, Grafico, Series, amostrar, lerDado, lim, mistura, rampa} from './dados';

type P = {g: Grafico; s: Series; q: number; k: number; op: number; cores: Config['cores']; largura: number; altura: number};

/** Curva ao vivo dos últimos 3 s (ou `valores` fixos), desenhada progressivamente. */
const Linha: React.FC<P> = ({g, s, q, k, op, cores, largura: L, altura: A}) => {
  const N = 72, max = useMemo(() => (g.valores ? Math.max(...g.valores) : 900), [g.valores]);
  const pts: V3[] = Array.from({length: N}, (_, i) => {
    const v = g.valores ? amostrar(g.valores, (i / (N - 1)) * (g.valores.length - 1)) : q - (N - 1 - i) < 0 ? 0 : lerDado(s, g.dado ?? 'velocidade', q - (N - 1 - i));
    return [-L / 2 + (L * i) / (N - 1), Math.min(1, v / max) * A * 0.92, 0];
  });
  const fim = pts[Math.min(N - 1, Math.max(0, Math.round(k * (N - 1))))];
  return <>
    {[0, 0.5, 1].map((y) => <Traco key={y} pontos={[[-L / 2, y * A, -20], [L / 2, y * A, -20]]} cor={cores.azul} espessura={1.5} opacidade={0.3 * op} ate={k} />)}
    <Traco pontos={pts.map(([x, y]): V3 => [x, y, -26])} cor={cores.azul} espessura={7} ate={k} opacidade={0.22 * op} />
    <Traco pontos={pts} cor={cores.branco} espessura={3.5} ate={k} opacidade={op} />
    <group position={[fim[0], fim[1], 6]}><Traco pontos={arco(8, 0, 6.3)} cor={cores.amarelo} espessura={4} opacidade={op} /></group>
  </>;
};

const Barras3D: React.FC<P> = ({g, s, q, k, op, cores, largura: L, altura: A}) => {
  const n = g.valores?.length ?? g.quantidade ?? 8, passo = L / n;
  const alvo = useMemo(() => {
    if (g.valores) { const m = Math.max(...g.valores); return g.valores.map((v) => v / m); }
    return null;
  }, [g.valores]);
  const vals = alvo ?? Array.from({length: n}, (_, i) => { const a = Math.round(i * s.fps), b = Math.min(q, a + s.fps); if (b <= a) return 0; let t = 0, c = 0; for (let f = a; f < b; f += 2) { t += amostrar(s.velocidade, f); c++; } return Math.min(1, t / c / 400); });
  const atual = alvo ? -1 : Math.floor(q / s.fps);
  return <group rotation={[0.3, -0.42 + 0.16 * Math.sin(q / 30), 0]} position={[0, 4, 24]}>
    <Traco pontos={[[-L / 2, 0, -30], [L / 2, 0, -30], [L / 2, 0, 30], [-L / 2, 0, 30], [-L / 2, 0, -30]]} cor={cores.azul} espessura={1.5} opacidade={0.45 * op} ate={k} />
    {vals.map((v, i) => { const e = rampa(k, i * 0.07, 0.5); return <Bloco key={i} pos={[-L / 2 + passo * (i + 0.5), 0, 0]} tam={[passo * 0.56, Math.max(4, v * A * 0.86) * e, 34]} cor={i === atual ? cores.amarelo : cores.azul} opacidade={op * e * (v > 0 ? 1 : 0.35)} />; })}
  </group>;
};

/** Caminho real da mão: x, y da imagem e o tempo como profundidade. */
const Trajetoria3D: React.FC<P> = ({s, q, k, op, cores, largura: L, altura: A}) => {
  const pts = useMemo(() => {
    const o: V3[] = []; for (let i = 0; i < s.n; i += 1) if (s.bruto[i].visivel && s.bruto[i].velocidade < 1400 && s.x[i] > 420 && s.x[i] < 900) o.push([(s.x[i] - 640) * 0.7, Math.max(6, Math.min(A, (960 - s.y[i]) * 0.85 + A * 0.45)), (i / s.n - 0.42) * 420]);
    return o;
  }, [s, A]);
  const vivos = s.bruto.filter((b, i) => i <= q && b.visivel && b.velocidade < 1400 && s.x[i] > 420 && s.x[i] < 900).length, ate = Math.max(2, Math.round(vivos * k));
  const usa = pts.slice(0, ate), fim = usa[usa.length - 1]; const w = L * 0.42;
  return <group rotation={[0.34, 1.12 - (q - 145) / 260, 0]} position={[0, 0, 20]} scale={0.9}>
    {[-1, -0.5, 0, 0.5, 1].map((v) => <group key={v}><Traco pontos={[[-w * 0.6, 0, v * 180], [w * 0.6, 0, v * 180]]} cor={cores.azul} espessura={1.5} opacidade={0.4 * op} ate={k} /><Traco pontos={[[v * w * 0.6, 0, -180], [v * w * 0.6 + 0.5, 0.5, 180]]} cor={cores.azul} espessura={1.5} opacidade={0.4 * op} ate={k} /></group>)}
    <Traco pontos={usa} cor={cores.azul} espessura={9} opacidade={0.25 * op} /><Traco pontos={usa} cor={cores.branco} espessura={3.5} opacidade={op} />
    {fim ? <><Traco pontos={[[fim[0], 0, fim[2]], [fim[0] + 0.1, fim[1], fim[2]]]} cor={cores.amarelo} espessura={2} opacidade={0.7 * op} /><group position={fim}><Traco pontos={arco(9, 0, 6.3)} cor={cores.amarelo} espessura={5} opacidade={op} /></group></> : null}
  </group>;
};

/** Medidor circular: `valores[0]` de 0 a 100, ou um dado de 0 a 100. */
const Medidor: React.FC<P> = ({g, s, q, k, op, cores, altura: A}) => {
  const v = (g.valores ? g.valores[0] : lerDado(s, g.dado ?? 'progresso', q)) / 100, r = A * 0.44, a0 = Math.PI * 1.25, a1 = -Math.PI * 0.25; const p = useMemo(() => arco(r, a0, a1), [r, a0, a1]);
  return <group position={[0, A * 0.46, 20]}><Traco pontos={p} cor={cores.azul} espessura={10} opacidade={0.25 * op} ate={k} /><Traco pontos={p} cor={cores.branco} espessura={10} opacidade={op} ate={mistura(0, v, k)} />
    <group position={[0, 0, 30]}><Texto texto={`${Math.round(v * k * 100)}%`} tamanho={r * 0.55} cor={cores.branco} pos={[0, 0, 0]} alinhar="centro" opacidade={op} /></group></group>;
};

export const GraficoHolo: React.FC<P> = (p) => {
  const C = {linha: Linha, barras3d: Barras3D, trajetoria3d: Trajetoria3D, medidor: Medidor}[p.g.tipo];
  return <><Texto texto={p.g.titulo} tamanho={24} cor={p.cores.azul} pos={[-p.largura / 2, p.altura + 34, 8]} opacidade={p.op * interpolate(p.k, [0, 0.3], [0, 1], lim)} espaco={1} /><C {...p} /></>;
};
