import { BufferAttribute, BufferGeometry, Vector3, Ray, DoubleSide, Box3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { ROOT, Tri2 } from './tree';

export type P3 = [number, number, number];
export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: P3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: P3): P3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const dist = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const lerp = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export interface Hit { p: P3; n: P3; t: number; d: number; }

export class Mesh {
  n: number; vid: Uint32Array; nv = 0; nb: Int32Array; fn: Float32Array; ang: Float32Array;
  geo: BufferGeometry; bvh: MeshBVH; min: P3; max: P3; diag: number;
  openEdges = 0; badEdges = 0; private vn?: Float32Array; private _part?: Int32Array; parts = 0;
  constructor(public pos: Float32Array) {
    const n = this.n = pos.length / 9;
    const min: P3 = [Infinity, Infinity, Infinity], max: P3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < min[k]) min[k] = pos[i]; if (pos[i] > max[k]) max[k] = pos[i]; }
    this.min = min; this.max = max; this.diag = dist(min, max) || 1;
    this.vid = weld(pos, this.diag); for (let i = 0; i < this.vid.length; i++) if (this.vid[i] >= this.nv) this.nv = this.vid[i] + 1;
    this.fn = new Float32Array(n * 3);
    for (let t = 0; t < n; t++) { const c = norm(cross(sub(this.v(t, 1), this.v(t, 0)), sub(this.v(t, 2), this.v(t, 0)))); this.fn.set(c, t * 3); }
    this.nb = new Int32Array(n * 3).fill(-1); this.ang = new Float32Array(n * 3);
    const m = new Map<number, number>(), extra = new Set<number>();
    for (let t = 0; t < n; t++) for (let e = 0; e < 3; e++) {
      const a = this.vid[t * 3 + e], b = this.vid[t * 3 + (e + 1) % 3]; if (a === b) continue;
      const k = Math.min(a, b) * this.nv + Math.max(a, b), o = m.get(k);
      if (o === undefined) m.set(k, t * 3 + e);
      else if (this.nb[o] < 0) { this.nb[o] = t * 3 + e; this.nb[t * 3 + e] = o; }
      else { extra.add(k); m.set(k, t * 3 + e); }
    }
    this.badEdges = extra.size;
    // angolo con segno: positivo = spigolo sporgente, negativo = piega rientrante
    for (let i = 0; i < n * 3; i++) {
      const j = this.nb[i]; if (j < 0) { this.openEdges++; this.ang[i] = 180; continue; } if (j < i) { this.ang[i] = this.ang[j]; continue; }
      const t = (i / 3) | 0, u = (j / 3) | 0, na = this.nrm(t), a = Math.acos(Math.max(-1, Math.min(1, dot(na, this.nrm(u))))) * 180 / Math.PI;
      const opp = this.v(u, (j % 3 + 2) % 3); this.ang[i] = dot(sub(opp, this.v(t, i % 3)), na) > 0 ? -a : a;
    }
    this.geo = new BufferGeometry(); this.geo.setAttribute('position', new BufferAttribute(pos, 3));
    this.bvh = new MeshBVH(this.geo, { indirect: true } as any);
  }
  v(t: number, i: number): P3 { const o = t * 9 + i * 3; return [this.pos[o], this.pos[o + 1], this.pos[o + 2]]; }
  nrm(t: number): P3 { return [this.fn[t * 3], this.fn[t * 3 + 1], this.fn[t * 3 + 2]]; }
  cen(t: number): P3 { const o = t * 9, p = this.pos; return [(p[o] + p[o + 3] + p[o + 6]) / 3, (p[o + 1] + p[o + 4] + p[o + 7]) / 3, (p[o + 2] + p[o + 5] + p[o + 8]) / 3]; }
  at(t: number, b: number, c: number): P3 {
    const o = t * 9, p = this.pos, a = 1 - b - c;
    return [a * p[o] + b * p[o + 3] + c * p[o + 6], a * p[o + 1] + b * p[o + 4] + c * p[o + 7], a * p[o + 2] + b * p[o + 5] + c * p[o + 8]];
  }
  bary(t: number, p: P3): [number, number] {
    const a = this.v(t, 0), u = sub(this.v(t, 1), a), w = sub(this.v(t, 2), a), q = sub(p, a);
    const uu = dot(u, u), uw = dot(u, w), ww = dot(w, w), qu = dot(q, u), qw = dot(q, w), D = uu * ww - uw * uw || 1e-20;
    let b = (ww * qu - uw * qw) / D, c = (uu * qw - uw * qu) / D;
    b = Math.max(0, Math.min(1, b)); c = Math.max(0, Math.min(1 - b, c)); return [b, c];
  }
  area(t: number) { return len(cross(sub(this.v(t, 1), this.v(t, 0)), sub(this.v(t, 2), this.v(t, 0)))) / 2; }
  ray(o: P3, d: P3, near = 0, ok?: (h: Hit) => boolean): Hit | null {
    const r = new Ray(new Vector3(...o), new Vector3(...d).normalize());
    const mk = (h: any): Hit => ({ p: h.point.toArray(), n: this.nrm(h.faceIndex), t: h.faceIndex, d: h.distance });
    if (!ok && near <= 0) { const h = this.bvh.raycastFirst(r, DoubleSide); return h ? mk(h) : null; }
    for (const h of this.bvh.raycast(r, DoubleSide).sort((a, b) => a.distance - b.distance)) { const k = mk(h); if (k.d >= near && (!ok || ok(k))) return k; }
    return null;
  }
  closest(p: P3, max = Infinity): Hit | null {
    const h: any = this.bvh.closestPointToPoint(new Vector3(...p), {} as any, 0, max);
    return h ? { p: h.point.toArray(), n: this.nrm(h.faceIndex), t: h.faceIndex, d: h.distance } : null;
  }
  /** Triangoli il cui riquadro tocca il box dato. */
  inBox(min: P3, max: P3, cb: (t: number) => void) {
    const box = new Box3(new Vector3(...min), new Vector3(...max)), p = this.pos;
    this.bvh.shapecast({
      intersectsBounds: (b: Box3) => b.intersectsBox(box),
      intersectsTriangle: (_: any, t: number) => {
        const o = t * 9;
        for (let k = 0; k < 3; k++) { const a = p[o + k], b = p[o + 3 + k], c = p[o + 6 + k]; if (Math.min(a, b, c) > max[k] || Math.max(a, b, c) < min[k]) return false; }
        cb(t); return false;
      }
    } as any);
  }
  vnormals() {
    if (this.vn) return this.vn;
    const v = new Float32Array(this.nv * 3);
    for (let t = 0; t < this.n; t++) { const a = this.area(t); for (let i = 0; i < 3; i++) { const o = this.vid[t * 3 + i] * 3; for (let k = 0; k < 3; k++) v[o + k] += this.fn[t * 3 + k] * a; } }
    return this.vn = v;
  }
  smoothN(t: number, b: number, c: number): P3 {
    const v = this.vnormals(), r: P3 = [0, 0, 0], w = [1 - b - c, b, c];
    for (let i = 0; i < 3; i++) { const o = this.vid[t * 3 + i] * 3, l = Math.hypot(v[o], v[o + 1], v[o + 2]) || 1; for (let k = 0; k < 3; k++) r[k] += v[o + k] / l * w[i]; }
    return norm(r);
  }
  part() {
    if (this._part) return this._part;
    const p = this._part = new Int32Array(this.n).fill(-1);
    for (let s = 0; s < this.n; s++) if (p[s] < 0) {
      const q = [s]; p[s] = this.parts;
      while (q.length) { const t = q.pop()!; for (let e = 0; e < 3; e++) { const j = this.nb[t * 3 + e]; if (j >= 0) { const u = (j / 3) | 0; if (p[u] < 0) { p[u] = this.parts; q.push(u); } } } }
      this.parts++;
    }
    return p;
  }
  volume() { let v = 0; for (let t = 0; t < this.n; t++) v += dot(this.v(t, 0), cross(this.v(t, 1), this.v(t, 2))) / 6; return v; }
  corners(t: number, k: Tri2 = ROOT): [P3, P3, P3] { return [this.at(t, k[0], k[1]), this.at(t, k[2], k[3]), this.at(t, k[4], k[5])]; }
}

export function weld(pos: Float32Array, diag: number) {
  const tol = Math.max(diag * 1e-6, 1e-5), m = new Map<string, number>(), out = new Uint32Array(pos.length / 3);
  for (let i = 0; i < out.length; i++) {
    const k = Math.round(pos[i * 3] / tol) + ',' + Math.round(pos[i * 3 + 1] / tol) + ',' + Math.round(pos[i * 3 + 2] / tol);
    let v = m.get(k); if (v === undefined) m.set(k, v = m.size); out[i] = v;
  }
  return out;
}

/** Ripara: toglie triangoli nulli e doppi, orienta le facce, chiude i buchi. `src[t]` = triangolo di origine (-1 se nuovo). */
export function repair(m: Mesh): { pos: Float32Array; src: Int32Array; log: string[] } {
  const log: string[] = [], seen = new Set<string>(), keep: number[] = [];
  let nul = 0, dup = 0;
  for (let t = 0; t < m.n; t++) {
    const v = [0, 1, 2].map(i => m.vid[t * 3 + i]);
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) { nul++; continue; }
    const k = v.slice().sort((a, b) => a - b).join(); if (seen.has(k)) { dup++; continue; } seen.add(k); keep.push(t);
  }
  if (nul) log.push(`${nul} triangoli nulli tolti`); if (dup) log.push(`${dup} triangoli doppi tolti`);
  const VP: P3[] = []; for (let t = 0; t < m.n; t++) for (let i = 0; i < 3; i++) VP[m.vid[t * 3 + i]] ??= m.v(t, i);
  const F = keep.map(t => [m.vid[t * 3], m.vid[t * 3 + 1], m.vid[t * 3 + 2]]), src = keep.slice();
  const em = new Map<string, number[]>(), ek = (a: number, b: number) => a < b ? a + ',' + b : b + ',' + a;
  F.forEach((f, i) => { for (let e = 0; e < 3; e++) { const k = ek(f[e], f[(e + 1) % 3]); (em.get(k) || em.set(k, []).get(k)!).push(i); } });
  const done = new Uint8Array(F.length); let flips = 0;
  for (let s = 0; s < F.length; s++) if (!done[s]) {
    const comp = [s]; done[s] = 1;
    for (let q = 0; q < comp.length; q++) {
      const f = F[comp[q]];
      for (let e = 0; e < 3; e++) {
        const a = f[e], b = f[(e + 1) % 3], l = em.get(ek(a, b))!; if (l.length !== 2) continue;
        const o = l[0] === comp[q] ? l[1] : l[0]; if (done[o]) continue;
        const g = F[o]; for (let j = 0; j < 3; j++) if (g[j] === a && g[(j + 1) % 3] === b) { g.reverse(); flips++; break; }
        done[o] = 1; comp.push(o);
      }
    }
    let vol = 0; for (const i of comp) vol += dot(VP[F[i][0]], cross(VP[F[i][1]], VP[F[i][2]]));
    const closed = comp.every(i => [0, 1, 2].every(e => em.get(ek(F[i][e], F[i][(e + 1) % 3]))!.length === 2));
    if (closed && vol < 0) { let inside = false; if (!inside && m.part() && m.parts === 1) { comp.forEach(i => F[i].reverse()); flips += comp.length; } }
  }
  if (flips) log.push(`${flips} facce girate dal verso giusto`);
  // buchi: catene di bordi aperti chiuse a ventaglio (con punto centrale)
  const nx = new Map<number, number[]>(); let holes = 0;
  F.forEach(f => { for (let e = 0; e < 3; e++) { const a = f[e], b = f[(e + 1) % 3]; if (em.get(ek(a, b))!.length === 1) (nx.get(b) || nx.set(b, []).get(b)!).push(a); } });
  const take = (v: number) => { const l = nx.get(v); if (!l) return -1; const r = l.pop()!; if (!l.length) nx.delete(v); return r; };
  const close = (loop: number[]) => {
    if (loop.length < 3) return; holes++; if (loop.length === 3) { F.push(loop); src.push(-1); return; }
    const m0: P3 = [0, 0, 0]; loop.forEach(i => { for (let k = 0; k < 3; k++) m0[k] += VP[i][k] / loop.length; });
    const id = VP.length; VP.push(m0); loop.forEach((a, i) => { F.push([a, loop[(i + 1) % loop.length], id]); src.push(-1); });
  };
  while (nx.size) { const path = [nx.keys().next().value as number]; for (; ;) { const c = take(path[path.length - 1]); if (c < 0) break; const i = path.indexOf(c); if (i >= 0) { close(path.splice(i)); if (!nx.has(c)) break; } path.push(c); } }
  if (holes) log.push(`${holes} buchi chiusi`);
  const pos = new Float32Array(F.length * 9); F.forEach((f, i) => f.forEach((v, j) => pos.set(VP[v], i * 9 + j * 3)));
  return { pos, src: Int32Array.from(src), log };
}
