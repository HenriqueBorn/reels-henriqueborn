/** Peças reutilizáveis do holograma. Tudo emite luz (soma); 1 unidade = 1 pixel no plano z = 0. */
import {useEffect, useMemo} from 'react';
import {random} from 'remotion';
import * as THREE from 'three';

export type V3 = [number, number, number];
const soma = {transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false} as const;
export const Luz: React.FC<{cor: string; opacidade?: number}> = ({cor, opacidade = 1}) => <meshBasicMaterial {...soma} color={cor} opacity={opacidade} />;

/** O R3F copia `uniforms` só na criação; o material próprio garante que cada quadro leia os valores atuais. */
const Shader: React.FC<{uni: Record<string, THREE.IUniform>; v: string; f: string}> = ({uni, v, f}) => {
  const mat = useMemo(() => new THREE.ShaderMaterial({...soma, uniforms: uni, vertexShader: v, fragmentShader: f}), [uni, v, f]);
  useEffect(() => () => mat.dispose(), [mat]);
  return <primitive object={mat} attach="material" />;
};

export const Texto: React.FC<{texto: string; tamanho: number; cor: string; pos: V3; opacidade?: number; alinhar?: 'esq' | 'dir' | 'centro'; peso?: 400 | 600; espaco?: number}> = ({texto, tamanho, cor, pos, opacidade = 1, alinhar = 'esq', peso = 600, espaco = 0}) => {
  const {tex, w, h} = useMemo(() => {
    const r = 3, cv = document.createElement('canvas'); let c = cv.getContext('2d')!;
    const est = () => { c.font = `${peso} ${tamanho * r}px Chakra`; (c as unknown as {letterSpacing: string}).letterSpacing = `${espaco * r}px`; };
    est(); const lw = Math.max(1, Math.ceil(c.measureText(texto).width)), lh = Math.ceil(tamanho * r * 1.4);
    cv.width = lw; cv.height = lh; c = cv.getContext('2d')!; est(); c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.fillText(texto, 0, lh / 2);
    const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
    return {tex: t, w: lw / r, h: lh / r};
  }, [texto, tamanho, peso, espaco]);
  useEffect(() => () => tex.dispose(), [tex]);
  const dx = alinhar === 'esq' ? w / 2 : alinhar === 'dir' ? -w / 2 : 0;
  return <mesh position={[pos[0] + dx, pos[1], pos[2]]}><planeGeometry args={[w, h]} /><meshBasicMaterial {...soma} map={tex} color={cor} opacity={opacidade} /></mesh>;
};

/** Linha com espessura que se desenha de 0 a `ate`. Aceita pontos 3D. */
export const Traco: React.FC<{pontos: V3[]; cor: string; espessura?: number; ate?: number; opacidade?: number}> = ({pontos, cor, espessura = 2, ate = 1, opacidade = 1}) => {
  const geo = useMemo(() => {
    const pts = pontos.map((p) => new THREE.Vector3(...p)); const comp = [0];
    for (let i = 1; i < pts.length; i++) comp.push(comp[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const alvo = comp[comp.length - 1] * Math.max(0, Math.min(1, ate)); const usa: THREE.Vector3[] = [];
    for (let i = 0; i < pts.length; i++) {
      if (comp[i] <= alvo) usa.push(pts[i]);
      else { if (i) usa.push(pts[i - 1].clone().lerp(pts[i], (alvo - comp[i - 1]) / (comp[i] - comp[i - 1] || 1))); break; }
    }
    const pos: number[] = [], idx: number[] = [];
    usa.forEach((p, i) => {
      const a = usa[Math.max(0, i - 1)], b = usa[Math.min(usa.length - 1, i + 1)]; const nx = -(b.y - a.y), ny = b.x - a.x, m = Math.hypot(nx, ny) || 1, e = espessura / 2;
      pos.push(p.x + (nx / m) * e, p.y + (ny / m) * e, p.z, p.x - (nx / m) * e, p.y - (ny / m) * e, p.z);
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
  }, [pontos, espessura, ate]);
  useEffect(() => () => geo.dispose(), [geo]);
  return ate <= 0 ? null : <mesh geometry={geo} frustumCulled={false}><Luz cor={cor} opacidade={opacidade} /></mesh>;
};

const vs = 'varying vec2 u; void main(){u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const fsVidro = `varying vec2 u; uniform vec2 tam; uniform float t,forca,dens; uniform vec3 cor;
float cx(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){ vec2 p=(u-.5)*tam; float d=cx(p,tam*.5-14.,16.); float dentro=1.-smoothstep(-1.,1.,d);
 if(dens>.5){gl_FragColor=vec4(vec3(dentro*forca),1.);return;}
 float borda=1.-smoothstep(.8,2.4,abs(d)); float halo=exp(-max(-d,0.)/16.)*dentro*.16;
 float lin=.5+.5*sin((p.y+t*22.)*1.57); float varre=exp(-pow((fract(t*.28)*1.5-.25-(1.-u.y))*13.,2.));
 vec2 g=abs(fract(p/45.)-.5); float grade=smoothstep(.485,.5,max(g.x,g.y))*.045;
 float brilho=smoothstep(.10,.0,abs(u.x*.55+u.y-1.12))*.06+smoothstep(.03,.0,abs(u.x*.55+u.y-.93))*.04;
 float v=dentro*(.030+.018*lin+varre*.07+grade+brilho+.012*h(floor(p/2.)+floor(t*24.)))+halo+borda*(.42+.5*pow(abs(u.x-.5)*2.,3.)*u.y);
 gl_FragColor=vec4(mix(cor,vec3(1.),borda*.35)*v*forca,1.); }`;
/** Vidro digital: grade, varredura, reflexo diagonal e borda luminosa. No passe "densidade" devolve só a forma. */
export const Vidro: React.FC<{largura: number; altura: number; cor: string; t: number; forca: number; densidade: boolean}> = ({largura, altura, cor, t, forca, densidade}) => {
  const uni = useMemo(() => ({tam: {value: new THREE.Vector2()}, t: {value: 0}, forca: {value: 0}, dens: {value: 0}, cor: {value: new THREE.Color()}}), []);
  uni.tam.value.set(largura + 28, altura + 28); uni.t.value = t; uni.forca.value = forca; uni.dens.value = densidade ? 1 : 0; uni.cor.value.set(cor);
  return <mesh><planeGeometry args={[largura + 28, altura + 28]} /><Shader uni={uni} v={vs} f={fsVidro} /></mesh>;
};

export const Cantos: React.FC<{largura: number; altura: number; cor: string; k: number; z?: number}> = ({largura, altura, cor, k, z = 14}) => {
  const x = largura / 2 + 12, y = altura / 2 + 12, c = 44 * k;
  const l = useMemo(() => ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([a, b]): V3[] => [[a * (x - c), b * y, z], [a * x, b * y, z], [a * x, b * (y - c), z]]), [x, y, c, z]);
  return <>{l.map((p, i) => <Traco key={i} pontos={p} cor={cor} espessura={4} opacidade={k} />)}</>;
};

/** Paralelepípedo com faces tênues e arestas acesas. */
export const Bloco: React.FC<{pos: V3; tam: V3; cor: string; opacidade: number}> = ({pos, tam, cor, opacidade}) => {
  const [w, h, p] = tam;
  const ar = useMemo((): V3[][] => {
    const a = w / 2, b = p / 2; const base = (y: number): V3[] => [[-a, y, -b], [a, y, -b], [a, y, b], [-a, y, b], [-a, y, -b]];
    return [base(0), base(h), ...[[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, z]): V3[] => [[x, 0, z], [x + 0.01, h, z]])];
  }, [w, h, p]);
  return <group position={pos}><mesh position={[0, h / 2, 0]}><boxGeometry args={[w, Math.max(h, 0.1), p]} /><Luz cor={cor} opacidade={opacidade * 0.16} /></mesh>{ar.map((l, i) => <Traco key={i} pontos={l} cor={cor} espessura={2} opacidade={opacidade * 0.85} />)}</group>;
};

const fsPonto = 'varying float o; uniform vec3 cor; void main(){float d=length(gl_PointCoord-.5); gl_FragColor=vec4(cor*o*smoothstep(.5,.0,d),1.);}';
const vsPonto = 'attribute float tam,op; varying float o; uniform float px; void main(){o=op; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=tam*px*1344./-p.z;}';
/** Poeira luminosa que sai do projetor em direção ao painel. */
export const Particulas: React.FC<{total: number; t: number; origem: V3; destino: V3; area: [number, number]; forca: number; cor: string; px: number}> = ({total, t, origem, destino, area, forca, cor, px}) => {
  const {geo, uni} = useMemo(() => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    g.setAttribute('tam', new THREE.BufferAttribute(new Float32Array(total), 1)); g.setAttribute('op', new THREE.BufferAttribute(new Float32Array(total), 1));
    return {geo: g, uni: {cor: {value: new THREE.Color()}, px: {value: 1}}};
  }, [total]);
  uni.cor.value.set(cor); uni.px.value = px;
  const P = geo.attributes.position as THREE.BufferAttribute, T = geo.attributes.tam as THREE.BufferAttribute, O = geo.attributes.op as THREE.BufferAttribute;
  for (let i = 0; i < total; i++) {
    const r = (k: string) => random(`p${i}${k}`); const vida = 1.6 + r('v') * 2.4, f = (t / vida + r('f')) % 1; const e = Math.pow(f, 0.7), ab = 0.12 + e * 0.95;
    P.setXYZ(i, origem[0] + (destino[0] - origem[0]) * e + (r('x') - 0.5) * area[0] * ab + Math.sin(t * 1.3 + i) * 7, origem[1] + (destino[1] - origem[1]) * e + (r('y') - 0.5) * area[1] * ab, (r('z') - 0.35) * 170);
    T.setX(i, 5 + r('t') * r('t') * 9); O.setX(i, Math.sin(Math.PI * f) * (0.25 + 0.75 * r('o')) * forca);
  }
  P.needsUpdate = T.needsUpdate = O.needsUpdate = true;
  return <points geometry={geo} frustumCulled={false}><Shader uni={uni} v={vsPonto} f={fsPonto} /></points>;
};

const fsFeixe = 'varying vec2 u; uniform vec3 cor; uniform float f,t; void main(){float l=.75+.25*sin(u.y*46.+t*2.); float e=smoothstep(0.,.02,u.y)*smoothstep(1.,.98,u.y); gl_FragColor=vec4(cor*f*pow(1.-u.x,1.7)*l*(.25+.75*e),1.);}';
/** Cone de luz entre o ponto de projeção e a borda do painel. */
export const Feixe: React.FC<{de: V3; a: V3; b: V3; cor: string; forca: number; t: number}> = ({de, a, b, cor, forca, t}) => {
  const {geo, uni} = useMemo(() => {
    const g = new THREE.BufferGeometry(), N = 24, uv: number[] = [], id: number[] = [];
    for (let i = 0; i <= N; i++) { uv.push(0, i / N, 1, i / N); if (i) { const k = i * 2; id.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 6), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id);
    return {geo: g, uni: {cor: {value: new THREE.Color()}, f: {value: 0}, t: {value: 0}}};
  }, []);
  uni.cor.value.set(cor); uni.f.value = forca; uni.t.value = t; const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i <= 24; i++) { const k = i / 24; p.setXYZ(i * 2, de[0], de[1] + (k - 0.5) * 26, de[2]); p.setXYZ(i * 2 + 1, a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k); }
  p.needsUpdate = true;
  return <mesh geometry={geo} frustumCulled={false}><Shader uni={uni} v={vs} f={fsFeixe} /></mesh>;
};

export const arco = (r: number, a0: number, a1: number, n = 48): V3[] => Array.from({length: n + 1}, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [Math.cos(a) * r, Math.sin(a) * r, 0]; });
