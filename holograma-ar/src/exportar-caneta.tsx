/** Gera trabalho/caneta/cena.json: malhas das peças e movimento quadro a quadro para o Blender. */
import {writeFileSync} from 'node:fs';
import * as THREE from 'three';
import C from '../config/caneta.json';
import {IDS, PecaBic, PecaMont} from './canetas3d';
import {CHAO, FOV, linha, noite, papel} from './movimento-caneta';
const nomes = new Proxy({}, {get: (_, k) => k}) as never; const malhas: object[] = [];
const anda = (el: any, caneta: string, id: string) => {
  if (!el) return; if (Array.isArray(el)) return el.forEach((x) => anda(x, caneta, id)); const q = el.props; if (!q) return;
  if (q.g || el.type === 'mesh') {
    const g: THREE.BufferGeometry = q.g ?? new THREE.CircleGeometry(0.13, 32), p = q.p ?? q.position ?? [0, 0, 0], r = q.r ?? q.rotation ?? [0, 0, 0], s = q.s ?? [1, 1, 1];
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r as [number, number, number]))), new THREE.Vector3(...s)), h = g.clone().applyMatrix4(m), a = h.attributes.position;
    const anel = caneta === 'mont' && id === 'esfera' ? Math.sign(Math.round((p[1] - 1.45) * 100)) : 0;
    malhas.push({caneta, id, mat: q.m ?? q.material, anel, v: Array.from(a.array, (x) => +x.toFixed(5)), f: h.index ? Array.from(h.index.array) : Array.from({length: a.count}, (_, i) => i)}); return;
  }
  anda(q.children, caneta, id);
};
for (const id of IDS) { anda((PecaBic as any)({id, m: nomes}), 'bic', id); anda((PecaMont as any)({id, m: nomes, k: 1}), 'mont', id); }
const n = Math.round(C.duracao * C.fps), W = C.varredura, F = C.final.t; const q = (sub: number) => Array.from({length: n}, (_, i) => { const t = (i + sub) / C.fps; return {papel: t < W.t + W.dur + 0.05 || t >= F - 0.05 ? papel(t) : null, noite: t >= W.t - 0.05 ? noite(t) : null, linha: t > W.t - 0.05 && t < W.t + W.dur + 0.05 ? linha(t) : null}; });
writeFileSync('trabalho/caneta/cena.json', JSON.stringify({fps: C.fps, fov: FOV, chao: CHAO, malhas, quadros: q(0), depois: q(0.4)})); console.log(malhas.length, 'malhas', n, 'quadros');
