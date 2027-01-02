/** Grava a física por quadro para o compositor usar exatamente as mesmas posições do render. */
import {readFileSync, writeFileSync} from 'node:fs';
import {amostragem, estado, type ConfigMundo, type Mao3D} from './fisica';
const c = JSON.parse(readFileSync('config/mundo.json', 'utf8')) as ConfigMundo, m = JSON.parse(readFileSync('public/mao3d.json', 'utf8')) as Mao3D, S = amostragem(m, process.argv[2] === 'final');
writeFileSync('trabalho/mundo/estados.json', JSON.stringify(Array.from({length: m.total}, (_, i) => { const e = estado(m, c, i + c.obturador * 0.5); return {...e, amostras: S[i], raio: Math.max(e.raio, 1e-4), tamanho: e.raio / c.mundo.raio_m}; })));
