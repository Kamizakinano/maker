// Modello di esempio: un pulcino costruito con forme matematiche (superficie chiusa).
import { P3 } from './mesh';
export function demo(): Float32Array {
  const el = (p: P3, c: P3, r: P3) => { const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2], k = Math.hypot(x, y, z); return (k - 1) * Math.min(...r); };
  const sm = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
  const f = (x: number, y: number, z: number) => {
    const ax = Math.abs(x), p: P3 = [ax, y, z]; let d = el(p, [0, 0, 20], [18, 17, 17]);
    d = sm(d, el(p, [0, -2, 42], [13.5, 13, 13]), 7); d = sm(d, el(p, [0, 18, 24], [7, 8, 5]), 5);
    d = sm(d, el(p, [18, 1, 22], [4, 11, 8.5]), 1.6); d = sm(d, el(p, [5.2, -13.6, 45], [2.6, 2.2, 3]), 1.6);
    const t = Math.max(0, Math.min(1, (-13 - y) / 9)); d = Math.min(d, Math.max((Math.hypot(x, (z - 40.5) * 1.25) - 4.4 * (1 - t)) * .7, y + 11, -23 - y));
    d = sm(d, el(p, [8, -8, 2.4], [5.2, 9, 3.6]), 1.6); d = sm(d, el(p, [2.5, -1, 56], [1.8, 2.4, 4.5]), 2.5);
    return Math.max(d, .35 - z);
  };
  const s = .9, O: P3 = [-25, -26, -1.2], D = [56, 60, 72], id = (i: number, j: number, k: number) => (i * D[1] + j) * D[2] + k, V = new Float32Array(D[0] * D[1] * D[2]);
  for (let i = 0; i < D[0]; i++) for (let j = 0; j < D[1]; j++) for (let k = 0; k < D[2]; k++) V[id(i, j, k)] = f(O[0] + i * s, O[1] + j * s, O[2] + k * s);
  const vx = new Map<number, P3>();
  for (let i = 0; i < D[0] - 1; i++) for (let j = 0; j < D[1] - 1; j++) for (let k = 0; k < D[2] - 1; k++) {
    let n = 0; const c: P3 = [0, 0, 0];
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) { const q = a | b, g = (m: number) => V[id(i + (m & 1), j + (m >> 1 & 1), k + (m >> 2))], u = g(a), w = g(q); if (u < 0 !== w < 0) { const t = u / (u - w); n++; c[0] += (a & 1) + (b === 1 ? t : 0); c[1] += (a >> 1 & 1) + (b === 2 ? t : 0); c[2] += (a >> 2) + (b === 4 ? t : 0); } }
    if (n) vx.set(id(i, j, k), [O[0] + (i + c[0] / n) * s, O[1] + (j + c[1] / n) * s, O[2] + (k + c[2] / n) * s]);
  }
  const out: number[] = [], st = [D[1] * D[2], D[2], 1];
  for (let i = 1; i < D[0] - 1; i++) for (let j = 1; j < D[1] - 1; j++) for (let k = 1; k < D[2] - 1; k++) for (let a = 0; a < 3; a++) {
    const o = id(i, j, k), u = V[o] < 0, w = V[o + st[a]] < 0; if (u === w) continue; const b = st[(a + 1) % 3], c = st[(a + 2) % 3], q = [o - b - c, o - c, o, o - b].map(x => vx.get(x)!); if (!u) q.reverse(); out.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
  }
  let z = Infinity; for (let i = 2; i < out.length; i += 3) z = Math.min(z, out[i]); for (let i = 2; i < out.length; i += 3) out[i] -= z; return new Float32Array(out);
}
