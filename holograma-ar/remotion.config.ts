import {existsSync} from 'node:fs';
import {Config} from '@remotion/cli/config';
Config.setEntryPoint('src/index.ts');
// Na nuvem usa o Chromium já instalado; em outra máquina o Remotion baixa o próprio.
const nuvem = '/opt/pw-browsers/chromium_headless_shell';
if (existsSync(nuvem)) {
  Config.setBrowserExecutable(nuvem);
  Config.setChromiumOpenGlRenderer('swangle');
}
