import {Composition, staticFile} from 'remotion';
import configPadrao from '../config/holograma.json';
import {Holograma, PropsHolograma} from './Holograma';
import type {Movimento} from './dados';
import configMundo from '../config/mundo.json';
import configCiborgue from '../config/ciborgue.json';
import {Ciborgue, PropsCiborgue} from './Ciborgue';
import configCaneta from '../config/caneta.json';
import {Caneta, PropsCaneta} from './Caneta';
import {instantes} from './fisica';
import {Mao3D, Mundo, PropsMundo} from './Mundo';

const padrao: PropsHolograma = {config: configPadrao as PropsHolograma['config'], movimento: null, amostras: 1, passe: 'luz'};

// amostras > 1 gera subquadros dentro do tempo de obturador; o compositor faz a média (motion blur real).
export const Raiz: React.FC = () => (<>
  <Composition id="Holograma" component={Holograma} width={1080} height={1920} fps={24} durationInFrames={242} defaultProps={padrao}
    calculateMetadata={async ({props}) => {
      const movimento: Movimento = await (await fetch(staticFile('movimento.json'))).json();
      return {props: {...props, movimento}, fps: movimento.fps * props.amostras, durationInFrames: movimento.total * props.amostras};
    }}
  />
  <Composition id="Mundo" component={Mundo} width={1080} height={1920} fps={30} durationInFrames={452} defaultProps={{config: configMundo as unknown as PropsMundo['config'], mao: null, fino: false} as PropsMundo}
    calculateMetadata={async ({props}) => {
      const mao: Mao3D = await (await fetch(staticFile('mao3d.json'))).json();
      return {props: {...props, mao}, durationInFrames: instantes(mao, props.config, props.fino).length, fps: mao.fps, width: mao.largura, height: mao.altura};
    }}
  />
  <Composition id="Ciborgue" component={Ciborgue} width={1080} height={1920} fps={30} durationInFrames={276} defaultProps={{config: configCiborgue as unknown as PropsCiborgue['config'], pessoa: null, malha: [], amostras: 1, passe: 'luz'} as PropsCiborgue}
    calculateMetadata={async ({props}) => {
      const [pessoa, malha] = await Promise.all(['pessoa', 'malha_rosto'].map(async (n) => (await fetch(staticFile(`${n}.json`))).json()));
      return {props: {...props, pessoa, malha}, fps: pessoa.fps * props.amostras, durationInFrames: pessoa.total * props.amostras};
    }}
  />
  <Composition id="Caneta" component={Caneta} width={1080} height={1920} fps={configCaneta.fps} durationInFrames={Math.round(configCaneta.duracao * configCaneta.fps)} defaultProps={{amostras: 1} as PropsCaneta}
    calculateMetadata={({props}) => ({durationInFrames: Math.round(configCaneta.duracao * configCaneta.fps) * props.amostras})}
  />
</>);
