import {ThreeCanvas} from '@remotion/three';
import {useEffect, useMemo, useState} from 'react';
import {AbsoluteFill, Easing, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {Cantos, Feixe, Particulas, Texto, Traco, V3, Vidro, arco} from './componentes';
import {Config, Movimento, Series, Tela, amostrar, formatar, mistura, preparar, rampa} from './dados';
import {GraficoHolo} from './graficos';
import {LetrasVoando, Teclado, TextoDigitado} from './teclado';

export type PropsHolograma = {config: Config; movimento: Movimento | null; amostras: number; passe: 'luz' | 'densidade' | 'mesa'};
const FOCO = 1344; // mesma distância focal usada no PnP do rastreamento
const mundo = (x: number, y: number, z = 0): V3 => [x - 540, 960 - y, z];

const useFontes = () => {
  const [ok, set] = useState(false); const [h] = useState(() => delayRender('fontes'));
  useEffect(() => {
    Promise.all(['400', '600'].map((w) => new FontFace('Chakra', `url(${staticFile(`fontes/chakra-${w}.woff2`)})`, {weight: w}).load().then((f) => document.fonts.add(f)))).then(() => { set(true); continueRender(h); });
  }, [h]);
  return ok;
};

const TelaHolo: React.FC<{tela: Tela; s: Series; q: number; c: Config; entra: number; sai: number}> = ({tela, s, q, c, entra, sai}) => {
  const L = c.painel.largura - 84, A = c.painel.altura; const op = Math.min(1, entra * 1.4) * (1 - sai); const topo = A / 2;
  const ult = s.toques.filter((k) => k.quadro - 1 <= q).pop(); const pulso = ult && tela.numero.dado === 'toques' ? Math.exp(-(q - ult.quadro + 1) / 3.2) : 0;
  const numero = formatar(tela.numero, s, q, rampa(entra, 0, 1));
  // transição: a tela que sai recua em profundidade, a que entra vem da frente
  return <group position={[sai * -46, 0, (1 - rampa(entra, 0, 1)) * 150 - sai * 170]}>
    <group position={[0, 0, 10]}>
      <Texto texto={tela.etiqueta} tamanho={28} cor={c.cores.azul} pos={[-L / 2, topo - 48, 0]} opacidade={op} espaco={2} />
      <Traco pontos={[[-L / 2, topo - 76, 0], [L / 2, topo - 76, 0]]} cor={c.cores.azul} ate={entra} opacidade={0.6 * op} />
      <Traco pontos={[[-L / 2, topo - 76, 1], [-L / 2 + 54, topo - 76, 1]]} cor={c.cores.amarelo} espessura={5} ate={entra} opacidade={op} />
    </group>
    {c.digitacao.ativo ? null : <group position={[0, 0, 34]}>
      <Texto texto={numero} tamanho={124} cor={pulso > 0.45 ? c.cores.amarelo : c.cores.branco} pos={[-L / 2 - 5, topo - 170, pulso * 30]} opacidade={op} />
      <Texto texto={tela.legenda} tamanho={32} cor={c.cores.branco} peso={400} pos={[-L / 2, topo - 256, -10]} opacidade={op * 0.9} />
    </group>}
    <group position={[0, -topo + 118, 18]}><GraficoHolo g={tela.grafico} s={s} q={q} k={rampa(entra, 0.15, 0.85, Easing.inOut(Easing.cubic))} op={op} cores={c.cores} largura={L} altura={186} /></group>
    <group position={[0, -topo + 46, 10]}>
      <Traco pontos={[[-L / 2, 34, 0], [L / 2, 34, 0]]} cor={c.cores.azul} ate={entra} opacidade={0.4 * op} />
      {tela.rodape.map((r, i) => <group key={i} position={[-L / 2 + (i * L) / tela.rodape.length, 0, 0]}><Texto texto={r.rotulo} tamanho={24} cor={c.cores.azul} pos={[0, 0, 0]} opacidade={op} espaco={1} /><Texto texto={formatar(r.valor, s, q, rampa(entra, 0, 1))} tamanho={30} cor={c.cores.branco} pos={[L / tela.rodape.length - 30, 0, 10]} alinhar="dir" opacidade={op} /></group>)}
    </group>
  </group>;
};

const Projetor: React.FC<{pos: V3; t: number; forca: number; c: Config}> = ({pos, t, forca, c}) => <group position={pos} rotation={[0, 1.02, 0]}>
  {[34, 48].map((r, i) => <group key={r} rotation={[0, 0, t * (i ? -1.1 : 1.6)]}>{[0, 2.1, 4.2].map((a) => <Traco key={a} pontos={arco(r, a, a + (i ? 0.9 : 1.6), 16)} cor={i ? c.cores.amarelo : c.cores.branco} espessura={i ? 3 : 4} opacidade={forca * (i ? 0.8 : 1)} />)}</group>)}
  <Traco pontos={arco(9, 0, 6.3)} cor={c.cores.branco} espessura={9} opacidade={forca} />
</group>;

/** Onda no tampo a cada toque detectado. */
const Ondas: React.FC<{s: Series; q: number; c: Config; forca: number}> = ({s, q, c, forca}) => <>{s.toques.map((k) => {
  const d = (q - k.quadro + 1) / s.fps; if (d < 0 || d > 0.55) return null; const e = rampa(d, 0, 0.55, Easing.out(Easing.cubic));
  return <group key={k.quadro} position={mundo(k.x, k.y + 4)} rotation={[-1.42, 0, 0]}><Traco pontos={arco(14 + e * 92, 0, 6.3)} cor={c.cores.azul} espessura={5} opacidade={(1 - e) * forca * 0.9} /></group>;
})}</>;

const Cena: React.FC<{c: Config; s: Series; q: number; dens: boolean; mesa: boolean; px: number}> = ({c, s, q, dens, mesa, px}) => {
  const t = q / s.fps, T = c.tempo, p = c.painel;
  const abreX = rampa(t, T.entrada_inicio, T.entrada_duracao, Easing.out(Easing.cubic)), abreY = rampa(t, T.entrada_inicio + T.entrada_duracao * 0.12, T.entrada_duracao * 0.88, Easing.out(Easing.cubic));
  const fecha = rampa(t, T.saida_inicio, T.saida_duracao, Easing.in(Easing.quad)), vivo = t >= T.entrada_inicio && fecha < 1;
  if (!vivo) return null;
  if (mesa) return <><Teclado s={s} q={q} c={c} sai={fecha} /><Ondas s={s} q={q} c={c} forca={1 - fecha} /></>;
  const fx = rampa(fecha, 0.35, 0.65, Easing.linear), fy = rampa(fecha, 0, 0.6, Easing.linear);
  const ax = amostrar(s.x, q) + c.projetor.deslocamento_x, ay = amostrar(s.y, q) + c.projetor.deslocamento_y; const anc = mundo(ax, ay, 0);
  const presente = amostrar(s.presenca, q), dx = amostrar(s.dx, q), dy = amostrar(s.dy, q);
  const flut = Math.sin(t * 1.7) * 5, casa = mundo(p.centro_x + dx, p.centro_y + dy + flut, 0);
  const va = rampa(t, T.entrada_inicio, T.entrada_duracao, Easing.out(Easing.cubic)) * (1 - fecha); const nasce = mundo(ax - c.projetor.deslocamento_x * Math.min(1, fecha * 3), ay, 0); const pos = casa.map((v, i) => mistura(nasce[i], v, va)) as V3;
  const sx = Math.max(0.004, abreX * (1 - fx)), sy = Math.max(0.006, abreY * (1 - fy * 0.99)), esc = 1 + (amostrar(s.escala, q) - 1) * 0.4;
  const rot: V3 = [THREE.MathUtils.degToRad(p.giro_x + dy * 0.05), THREE.MathUtils.degToRad(p.giro_y + dx * 0.09 + (1 - va) * 50), THREE.MathUtils.degToRad(-amostrar(s.giro, q) * 0.35)];
  const tela = c.telas.reduce((a, k, i) => (t >= k.inicio ? i : a), 0);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(sx * esc, sy * esc, esc));
  const canto = (x: number, y: number) => new THREE.Vector3((x * p.largura) / 2, (y * p.altura) / 2, 0).applyMatrix4(m).toArray() as V3;
  const cintila = 1 - 0.35 * Math.max(0, Math.sin(t * 90)) * (1 - rampa(t, T.entrada_inicio, T.entrada_duracao * 1.3, Easing.linear)); const forca = cintila * (1 - fecha * 0.4);
  const liga = Math.max(presente, fecha > 0 ? 1 : 0) * rampa(t, T.entrada_inicio, 0.15) * (1 - rampa(fecha, 0.8, 0.2));
  return <>
    <group position={pos} rotation={rot} scale={[sx * esc, sy * esc, esc]}>
      <Vidro largura={p.largura} altura={p.altura} cor={c.cores.azul} t={t} forca={dens ? Math.min(1, abreY) * (1 - fecha) : forca * 1.25} densidade={dens} />
      {dens ? null : <>
        <Cantos largura={p.largura} altura={p.altura} cor={c.cores.branco} k={abreY} />
        {c.telas.map((k, i) => { const fim = c.telas[i + 1]?.inicio; const entra = rampa(t, k.inicio + (i ? T.transicao * 0.2 : 0), i ? T.transicao * 2 : 0.8, Easing.out(Easing.quad)), sai = fim === undefined ? rampa(fecha, 0, 0.4) : rampa(t, fim, T.transicao); return i > tela || sai >= 1 || entra <= 0 ? null : <TelaHolo key={i} tela={k} s={s} q={q} c={c} entra={entra} sai={sai} />; })}
        {c.digitacao.ativo ? <TextoDigitado s={s} q={q} c={c} op={rampa(t, c.telas[0].inicio, 0.3) * (1 - rampa(fecha, 0, 0.4))} /> : null}
      </>}
    </group>
    {dens ? null : <>
      <Feixe de={anc} a={canto(1, -1)} b={canto(1, 1)} cor={c.cores.azul} forca={1.0 * liga * forca} t={t} />
      <Feixe de={anc} a={canto(-1, -1)} b={canto(1, -1)} cor={c.cores.azul} forca={0.6 * liga * forca} t={t} />
      <Projetor pos={anc} t={t} forca={liga} c={c} />
      {c.digitacao.ativo ? <LetrasVoando s={s} q={q} c={c} destino={canto(-0.35, 0.45)} /> : null}
      <Particulas total={c.particulas} t={t} origem={anc} destino={pos} area={[p.largura * 1.25, p.altura * 1.15]} forca={va * 0.9} cor={c.cores.branco} px={px} />
    </>}
  </>;
};

export const Holograma: React.FC<PropsHolograma> = ({config, movimento, amostras, passe}) => {
  const f = useCurrentFrame(), {width, height} = useVideoConfig(), fontes = useFontes();
  const s = useMemo(() => (movimento ? preparar(movimento, config) : null), [movimento, config]);
  const q = Math.floor(f / amostras) + ((f % amostras) / amostras) * config.obturador;
  if (!fontes || !s) return <AbsoluteFill style={{backgroundColor: '#000'}} />;
  return <AbsoluteFill style={{backgroundColor: '#000'}}>
    <ThreeCanvas width={width} height={height} flat gl={{antialias: true, preserveDrawingBuffer: true}} camera={{fov: THREE.MathUtils.radToDeg(2 * Math.atan(960 / FOCO)), position: [0, 0, FOCO], near: 10, far: 5000}}>
      <color attach="background" args={['#000']} />
      <Cena c={config} s={s} q={q} dens={passe === 'densidade'} mesa={passe === 'mesa'} px={typeof window === 'undefined' ? 1 : window.devicePixelRatio} />
    </ThreeCanvas>
  </AbsoluteFill>;
};
