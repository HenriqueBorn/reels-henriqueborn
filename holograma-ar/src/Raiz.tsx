import {Composition, staticFile} from 'remotion';
import configPadrao from '../config/holograma.json';
import {Holograma, PropsHolograma} from './Holograma';
import type {Movimento} from './dados';

const padrao: PropsHolograma = {config: configPadrao as PropsHolograma['config'], movimento: null, amostras: 1, passe: 'luz'};

// amostras > 1 gera subquadros dentro do tempo de obturador; o compositor faz a média (motion blur real).
export const Raiz: React.FC = () => (
  <Composition id="Holograma" component={Holograma} width={1080} height={1920} fps={24} durationInFrames={242} defaultProps={padrao}
    calculateMetadata={async ({props}) => {
      const movimento: Movimento = await (await fetch(staticFile('movimento.json'))).json();
      return {props: {...props, movimento}, fps: movimento.fps * props.amostras, durationInFrames: movimento.total * props.amostras};
    }}
  />
);
