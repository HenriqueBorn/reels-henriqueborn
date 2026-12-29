import {ThreeCanvas} from '@remotion/three';
import {useEffect, useMemo, useState} from 'react';
import {AbsoluteFill, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {ConfigMundo, Mao3D, estado, instantes} from './fisica';

export type {Mao3D};
export type PropsMundo = {config: ConfigMundo; mao: Mao3D | null; fino: boolean};

const vs = 'varying vec2 u; varying vec3 n,p,o; void main(){u=uv; o=position; n=normalize(normalMatrix*normal); vec4 q=modelViewMatrix*vec4(position,1.); p=q.xyz; gl_Position=projectionMatrix*q;}';
const fsTerra = `varying vec2 u; varying vec3 n,p,o; uniform sampler2D dia,ran; uniform vec3 luz; uniform float amb,pri,reb,expo,nuv,desl,surge,t;
vec3 sr(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));}
void main(){ vec3 V=normalize(-p),N=normalize(n);
 vec3 d=texture2D(dia,u).rgb, m=texture2D(ran,u).rgb;
 // relevo: inclina a normal pela derivada da altura
 vec3 dx=dFdx(p),dy=dFdy(p); vec3 r1=cross(dy,N),r2=cross(N,dx); float det=dot(dx,r1); float h=m.r*.0011; vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); vec3 Nr=normalize(abs(det)*N-g*.9);
 float nu=smoothstep(.18,.95,texture2D(ran,vec2(u.x+desl,u.y)).b)*nuv; float som=smoothstep(.18,.95,texture2D(ran,vec2(u.x+desl+.0035,u.y+.003)).b)*nuv;
 float agua=1.-smoothstep(.25,.6,m.g);
 vec3 alb=mix(d*1.06,d*vec3(.75,.92,1.18)+vec3(0.,.008,.03),agua); alb*=1.-.42*som;
 float w=dot(mix(Nr,N,agua),luz); float dif=smoothstep(-.28,1.,w)*max(w*.62+.38,0.);
 float ceu=.5+.5*N.y; vec3 I=vec3(1.,.985,.95)*pri*dif+amb*mix(vec3(.62,.58,.54),vec3(.98,1.,1.03),ceu)+reb*vec3(.95,.52,.38)*pow(max(-N.y*.8+.12*N.z,0.),1.4);
 vec3 c=alb*I; c=mix(c,vec3(.93)*(I*.92+.05),nu);
 vec3 H=normalize(luz+V); float F=.03+.97*pow(1.-max(dot(N,V),0.),5.); c+=(pow(max(dot(N,H),0.),70.)*.55+pow(max(dot(N,H),0.),12.)*.07)*agua*(1.-nu)*pri; c+=F*.22*vec3(.85,.92,1.)*(.35+.65*ceu);
 float b=pow(1.-max(dot(N,V),0.),2.6); c=mix(c,vec3(.32,.58,1.)*(.25+.95*dif+.3*amb),b*.62);
 c*=expo; c=c/(1.+max(c-.75,0.)*.55);
 // aparecer: grade holográfica que vira planeta de baixo para cima
 float y=normalize(o).y*.5+.5, corte=surge*1.12-.06, pronto=1.-smoothstep(corte-.02,corte+.02,y+.012*sin(u.x*60.+t*9.));
 vec2 gr=abs(fract(vec2(u.x*24.,u.y*12.))-.5); vec2 fw=fwidth(vec2(u.x*24.,u.y*12.))*1.1; float li=max(smoothstep(.5-fw.x,.5,gr.x),smoothstep(.5-fw.y,.5,gr.y)); float terra=(1.-agua)*.28;
 float ah=clamp(li*.75+terra+b*.8+.1,0.,1.); vec3 ch=vec3(.18,.55,1.)*ah*1.15; float faixa=exp(-pow((y-corte)*26.,2.))*step(.001,surge)*(1.-step(.999,surge));
 float a=mix(ah*.85,1.,pronto); vec3 f=mix(ch,c,pronto)+vec3(.55,.82,1.)*faixa; a=max(a,faixa);
 // o canvas guarda cor em sRGB com alfa pré-multiplicado
 gl_FragColor=vec4(sr(clamp(f/max(a,.001),0.,1.))*a,a); }`;
const fsAr = `varying vec3 n,p; uniform vec3 luz; uniform float forca; void main(){ vec3 N=normalize(n),V=normalize(-p); float c=max(dot(N,V),0.); float i=smoothstep(0.,.42,c)*(.35+.65*smoothstep(-.5,.8,dot(N,luz)))*forca; i*=.5; gl_FragColor=vec4(vec3(.42,.70,1.)*i,i*.75); }`;

const useTexturas = () => {
  const [t, set] = useState<THREE.Texture[] | null>(null); const [h] = useState(() => delayRender('texturas da Terra'));
  useEffect(() => { const l = new THREE.TextureLoader();
    Promise.all(['dia', 'relevo_agua_nuvens'].map((n) => l.loadAsync(staticFile(`terra/${n}.jpg`)))).then(([a, b]) => {
      for (const x of [a, b]) { x.wrapS = THREE.RepeatWrapping; x.anisotropy = 8; } a.colorSpace = THREE.SRGBColorSpace; set([a, b]); continueRender(h);
    }).catch(cancelRender); }, [h]);
  return t;
};

const Terra: React.FC<{m: Mao3D; c: ConfigMundo; q: number; tex: THREE.Texture[]}> = ({m, c, q, tex}) => {
  const e = estado(m, c, q), t = q / m.fps;
  const {terra, ar} = useMemo(() => {
    const luz = {value: new THREE.Vector3(...c.luz.direcao).normalize()};
    return {
      terra: new THREE.ShaderMaterial({vertexShader: vs, fragmentShader: fsTerra, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        uniforms: {dia: {value: tex[0]}, ran: {value: tex[1]}, luz, amb: {value: c.luz.ambiente}, pri: {value: c.luz.principal}, reb: {value: c.luz.rebatida}, expo: {value: c.luz.exposicao}, nuv: {value: c.mundo.nuvens}, desl: {value: 0}, surge: {value: 0}, t: {value: 0}}}),
      ar: new THREE.ShaderMaterial({vertexShader: vs, fragmentShader: fsAr, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, uniforms: {luz, forca: {value: 0}}}),
    };
  }, [tex, c]);
  terra.uniforms.surge.value = e.surge; terra.uniforms.t.value = t; terra.uniforms.desl.value = t * 0.004; ar.uniforms.forca.value = c.mundo.atmosfera * e.surge;
  if (e.raio < 1e-4) return null;
  const rad = Math.PI / 180;
  return <group position={[e.centro[0], -e.centro[1], -e.centro[2]]} scale={e.raio}>
    <mesh material={ar} renderOrder={0} scale={1.045}><sphereGeometry args={[1, 96, 64]} /></mesh>
    <group rotation={[0.35, 0, -c.mundo.eixo_graus * rad]}><mesh material={terra} renderOrder={1} rotation={[0, e.giro * rad, 0]}><sphereGeometry args={[1, 128, 96]} /></mesh></group>
  </group>;
};

export const Mundo: React.FC<PropsMundo> = ({config, mao, fino}) => {
  const f = useCurrentFrame(), {width, height} = useVideoConfig(), tex = useTexturas();
  const qs = useMemo(() => (mao ? instantes(mao, config, fino) : []), [mao, config, fino]);
  if (!mao || !tex) return null;
  const q = qs[Math.min(f, qs.length - 1)];
  return <AbsoluteFill><ThreeCanvas width={width} height={height} flat gl={{antialias: true, alpha: true, preserveDrawingBuffer: true}} camera={{fov: THREE.MathUtils.radToDeg(2 * Math.atan(height / 2 / mao.foco)), position: [0, 0, 0], near: 0.01, far: 5}}>
    <Terra m={mao} c={config} q={q} tex={tex} />
  </ThreeCanvas></AbsoluteFill>;
};
