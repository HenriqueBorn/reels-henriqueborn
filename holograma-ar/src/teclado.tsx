/** Teclado holográfico preso à mesa e texto digitado: cada toque rastreado aperta uma tecla e escreve uma letra. */
import {useMemo} from 'react';
import {Easing} from 'remotion';
import {Luz, Texto, Traco, V3} from './componentes';
import {Config, Series, mistura, rampa} from './dados';

const mundo = (x: number, y: number, z = 0): V3 => [x - 540, 960 - y, z];
const letras = (c: Config) => (c.digitacao.ativo ? [...c.digitacao.texto] : []);
/** Aperto: ataque de 1 quadro e soltura suave. */
const aperto = (d: number) => (d < -1 ? 0 : d < 0 ? 1 + d : Math.exp(-d / 4.5));

const Tecla: React.FC<{x: number; y: number; w: number; h: number; k: number; op: number; letra?: string; cores: Config['cores']}> = ({x, y, w, h, k, op, letra, cores}) => {
  const borda = useMemo((): V3[] => { const a = w / 2, b = h / 2, r = 6; return [[-a + r, b, 0], [a - r, b, 0], [a, b - r, 0], [a, -b + r, 0], [a - r, -b, 0], [-a + r, -b, 0], [-a, -b + r, 0], [-a, b - r, 0], [-a + r, b, 0]]; }, [w, h]);
  const cor = k > 0.12 ? cores.amarelo : cores.azul;
  return <group position={[x, y, 12 - 18 * k]}>
    <mesh><planeGeometry args={[w, h]} /><Luz cor={cor} opacidade={op * (0.07 + 0.75 * k)} /></mesh>
    <Traco pontos={borda} cor={k > 0.12 ? cores.amarelo : cores.azul} espessura={2.4 + 2 * k} opacidade={op * (0.62 + 0.38 * k)} />
    {letra && k > 0.05 ? <Texto texto={letra} tamanho={h * 0.72} cor={cores.branco} pos={[0, 0, 4]} alinhar="centro" opacidade={op * Math.min(1, k * 1.6)} /> : null}
  </group>;
};

export const Teclado: React.FC<{s: Series; q: number; c: Config; sai: number}> = ({s, q, c, sai}) => {
  const T = c.teclado, t = q / s.fps; if (!T.ativo || t < T.inicio) return null;
  const v = 7, w = (T.largura - v * (T.colunas - 1)) / T.colunas, n = T.linhas + 1, h = (T.profundidade - v * (n - 1)) / n, txt = letras(c);
  const col = (x: number) => Math.max(0, Math.min(T.colunas - 1, Math.floor((x - (T.centro_x - T.largura / 2)) / (T.largura / T.colunas))));
  // os dedos encostam na fileira de trás, junto à borda da mesa
  const hits = s.toques.map((k, i) => ({d: q - (k.quadro - 1), c: col(k.x), l: 0, letra: txt[i] ?? '\u2022'})).filter((k) => k.d > -1 && k.d < 26);
  const teclas = [];
  for (let l = 0; l < n; l++) for (let a = 0; a < (l === n - 1 ? 1 : T.colunas); a++) {
    const barra = l === n - 1, cx = barra ? 0 : -T.largura / 2 + w / 2 + a * (w + v), y = -h / 2 - l * (h + v);
    const dist = Math.abs(a - (T.colunas - 1) / 2) + l; const op = rampa(t, T.inicio + dist * 0.03, 0.3) * (1 - rampa(sai, dist * 0.05, 0.4, Easing.linear)); if (op <= 0) continue;
    let k = 0, letra: string | undefined, onda = 0;
    for (const e of hits) {
      if (!barra && e.c === a && e.l === l) { const p = aperto(e.d); if (p > k) { k = p; letra = e.letra; } }
      else { const r = Math.hypot(a - e.c, (l - e.l) * 1.1); onda += Math.exp(-Math.pow(r - e.d * 0.62, 2) * 1.4) * Math.exp(-Math.max(0, e.d) / 7) * 0.75; }
    }
    teclas.push(<Tecla key={`${l}-${a}`} x={cx} y={y} w={barra ? T.largura * 0.5 : w} h={h} k={k} op={op * (0.8 + Math.min(1.1, onda * 1.5))} letra={letra} cores={c.cores} />);
  }
  return <group position={mundo(T.centro_x, s.mesa + 6)} rotation={[-(T.inclinacao * Math.PI) / 180, 0, 0]}>{teclas}</group>;
};

/** Letra que salta da tecla e voa até o painel. */
export const LetrasVoando: React.FC<{s: Series; q: number; c: Config; destino: V3}> = ({s, q, c, destino}) => <>{letras(c).map((l, i) => {
  const k = s.toques[i]; if (!k || l === ' ') return null; const d = (q - k.quadro + 1) / s.fps; if (d < 0 || d > 0.36) return null;
  const e = rampa(d, 0, 0.36, Easing.inOut(Easing.quad)), o = mundo(k.x - 30, s.mesa - 40, 40);
  return <Texto key={i} texto={l} tamanho={mistura(44, 70, e)} cor={c.cores.amarelo} alinhar="centro" opacidade={Math.sin(Math.PI * Math.min(1, e * 0.9 + 0.1))} pos={[mistura(o[0], destino[0], e) - Math.sin(Math.PI * e) * 50, mistura(o[1], destino[1], e), 60]} />;
})}</>;

/** Texto grande do painel, uma palavra por linha, com cursor. */
export const TextoDigitado: React.FC<{s: Series; q: number; c: Config; op: number}> = ({s, q, c, op}) => {
  const L = c.painel.largura - 84, topo = c.painel.altura / 2, tam = c.digitacao.tamanho, txt = c.digitacao.texto;
  const atraso = 0.26 * s.fps, feitas = Math.min(txt.length, s.toques.filter((k) => q >= k.quadro - 1 + atraso).length);
  const ult = feitas ? s.toques[feitas - 1].quadro - 1 + atraso : -99, novo = Math.exp(-(q - ult) / 3.5), pronto = feitas === txt.length;
  const linhas = txt.slice(0, feitas).split(' '), larg = useMemo(() => { const x = document.createElement('canvas').getContext('2d')!; x.font = `600 ${tam}px Chakra`; return (v: string) => x.measureText(v).width; }, [tam]);
  const u = linhas.length - 1, y = (i: number) => topo - 158 - i * tam * 0.96, pisca = pronto ? 0 : Math.floor(q / 7) % 2 || novo > 0.3 ? 1 : 0.15;
  const total = txt.split(' ').length;
  return <group position={[-L / 2 - 4, 0, 44]}>
    {linhas.map((p, i) => <Texto key={i} texto={p || ' '} tamanho={tam} cor={pronto && novo > 0.35 ? c.cores.amarelo : c.cores.branco} pos={[0, y(i), novo * (i === u ? 14 : 0)]} opacidade={op} />)}
    {pisca ? <mesh position={[larg(linhas[u]) + 14, y(u), 0]}><planeGeometry args={[7, tam * 0.7]} /><Luz cor={c.cores.amarelo} opacidade={op * pisca} /></mesh> : null}
    {pronto ? <Traco pontos={[[4, y(total - 1) - tam * 0.52, 0], [L * 0.9, y(total - 1) - tam * 0.52, 0]]} cor={c.cores.amarelo} espessura={5} ate={rampa(q - ult, 0, 12)} opacidade={op} /> : null}
  </group>;
};
