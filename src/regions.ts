// Tutti gli strumenti producono una "maschera": per ogni triangolo toccato, un albero 0/1.
import { Mesh, P3, add, cross, dist, dot, len, lerp, norm, sub, Hit } from './mesh';
import { N, Mask, MAXD, ROOT, Tri2, along, child, leaves, locate, mapLeaves, mapN, simp, some, zip } from './tree';

export interface Seg { a: P3; b: P3; r: number; n: P3; ta: number; tb: number; }
export interface Dense { p: P3; n: P3; t: number; }
export interface Wall { a: P3; b: P3; dir?: P3; }
const KEY = 4 ** (MAXD + 1);

export function segDist(p0: number, p1: number, p2: number, a: P3, b: P3) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = dx * dx + dy * dy + dz * dz;
  let t = L ? ((p0 - a[0]) * dx + (p1 - a[1]) * dy + (p2 - a[2]) * dz) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(p0 - a[0] - dx * t, p1 - a[1] - dy * t, p2 - a[2] - dz * t);
}
export function polyDist(x: number, y: number, P: number[][]) {
  let d = Infinity, s = 1;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j], ex = b[0] - a[0], ey = b[1] - a[1], wx = x - a[0], wy = y - a[1], L = ex * ex + ey * ey;
    const k = L ? Math.max(0, Math.min(1, (wx * ex + wy * ey) / L)) : 0; d = Math.min(d, (wx - ex * k) ** 2 + (wy - ey * k) ** 2);
    const c1 = y >= a[1], c2 = y < b[1], c3 = ex * wy > ey * wx; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}
export function sdfTree(a: P3, b: P3, c: P3, f: (x: number, y: number, z: number) => number, min: number, d = 0): N {
  const x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3, z = (a[2] + b[2] + c[2]) / 3;
  const r = Math.max(Math.hypot(a[0] - x, a[1] - y, a[2] - z), Math.hypot(b[0] - x, b[1] - y, b[2] - z), Math.hypot(c[0] - x, c[1] - y, c[2] - z));
  const v = f(x, y, z);
  if (v <= -r) return 1; if (v >= r) return 0;
  if (d >= MAXD || r * 1.75 <= min) return v <= 0 ? 1 : 0;
  const p = lerp(a, b, .5), q = lerp(b, c, .5), s = lerp(c, a, .5);
  return simp([sdfTree(a, p, s, f, min, d + 1), sdfTree(p, b, q, f, min, d + 1), sdfTree(q, c, s, f, min, d + 1), sdfTree(p, q, s, f, min, d + 1)]);
}
/** Come sopra, ma in coordinate locali: f riceve (b,c) e il raggio del pezzetto e risponde 1, 0 o -1 (= dividi). */
export function testTree(edge: number, f: (b: number, c: number, r: number, leaf: boolean) => number, min: number, t: Tri2 = ROOT, d = 0): N {
  const last = d >= MAXD || edge <= min, v = f((t[0] + t[2] + t[4]) / 3, (t[1] + t[3] + t[5]) / 3, edge * .6, last);
  if (v >= 0 || last) return Math.max(0, v);
  return simp([0, 1, 2, 3].map(i => testTree(edge / 2, f, min, child(t, i), d + 1)));
}
export const union = (A: Mask, B: Mask) => { const r = new Map(A); B.forEach((n, t) => { const o = r.get(t); r.set(t, o === undefined ? n : zip(o, n, (a, b) => a || b)); }); return r; };
export const minus = (A: Mask, B: Mask) => { const r: Mask = new Map(); A.forEach((n, t) => { const o = B.get(t), x = o === undefined ? n : zip(n, o, (a, b) => b ? 0 : a); if (x !== 0) r.set(t, x); }); return r; };
export const inter = (A: Mask, B: Mask) => { const r: Mask = new Map(); A.forEach((n, t) => { const o = B.get(t); if (o !== undefined) { const x = zip(n, o, (a, b) => b ? a : 0); if (x !== 0) r.set(t, x); } }); return r; };

export class SegGrid {
  g = new Map<string, number[]>(); segs: { a: P3; b: P3; n: P3; c: number }[] = [];
  constructor(public s: number) { }
  k(x: number, y: number, z: number) { return Math.floor(x / this.s) + ',' + Math.floor(y / this.s) + ',' + Math.floor(z / this.s); }
  add(a: P3, b: P3, n: P3, c: number) {
    const i = this.segs.push({ a, b, n, c }) - 1, m = Math.ceil(dist(a, b) / this.s * 2) || 1; let last = '';
    for (let j = 0; j <= m; j++) { const p = lerp(a, b, j / m), k = this.k(p[0], p[1], p[2]); if (k !== last) { last = k; const l = this.g.get(k); if (l) l.push(i); else this.g.set(k, [i]); } }
  }
  near(x: number, y: number, z: number, n?: P3, lim = -.2): { d: number; c: number } {
    let d = this.s, c = -1;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
      const l = this.g.get(this.k(x + i * this.s, y + j * this.s, z + k * this.s)); if (!l) continue;
      for (const q of l) { const s = this.segs[q]; if (n && dot(n, s.n) < lim) continue; const e = segDist(x, y, z, s.a, s.b); if (e < d) { d = e; c = s.c; } }
    }
    return { d, c };
  }
}

export class Regions {
  res = .2;
  constructor(public m: Mesh) { this.res = Math.max(.06, Math.min(.3, m.diag / 500)); }

  /** Vicini di una foglia attraverso i suoi tre lati. */
  neigh(t: number, k: Tri2, path: number, get: (t: number) => N, cb: (t: number, v: number, k: Tri2, path: number, e: number, a: [number, number], b: [number, number]) => void) {
    const m = this.m;
    for (let e = 0; e < 3; e++) {
      const f = (e + 1) % 3, px = k[e * 2], py = k[e * 2 + 1], qx = k[f * 2], qy = k[f * 2 + 1];
      const side = py === 0 && qy === 0 ? 0 : px + py === 1 && qx + qy === 1 ? 1 : px === 0 && qx === 0 ? 2 : -1;
      const mk = (t0: number, t1: number): [[number, number], [number, number]] => [[px + (qx - px) * t0, py + (qy - py) * t0], [px + (qx - px) * t1, py + (qy - py) * t1]];
      if (side < 0) along(get(t), px, py, qx, qy, (v, kk, pp, t0, t1) => { if (pp !== path) cb(t, v, kk, pp, -1, ...mk(t0, t1)); });
      else {
        const j = m.nb[t * 3 + side]; if (j < 0) continue;
        const u = (j / 3) | 0, g = j % 3, n = get(u), same = m.vid[t * 3 + side] === m.vid[u * 3 + g];
        const s = (x: number, y: number) => side === 0 ? x : side === 1 ? y : 1 - y;
        let a = s(px, py), b = s(qx, qy); if (!same) { a = 1 - a; b = 1 - b; }
        if (typeof n === 'number') { cb(u, n, ROOT, 1, side, ...mk(0, 1)); continue; }
        const P = (x: number): [number, number] => g === 0 ? [x, 0] : g === 1 ? [1 - x, x] : [0, 1 - x];
        const A = P(a), B = P(b); along(n, A[0], A[1], B[0], B[1], (v, kk, pp, t0, t1) => cb(u, v, kk, pp, side, ...mk(t0, t1)));
      }
    }
  }
  /** Allagamento foglia per foglia. pass: 1 prosegui · 2 prendi ma fermati · 0 no */
  flood(seeds: { t: number; b: number; c: number }[], get: (t: number) => N, pass: (v: number, t: number) => number, cross?: (t: number, e: number, u: number) => boolean): Mask {
    const seen = new Map<number, Set<number>>(), full = new Uint8Array(this.m.n), full2: number[] = [];
    const st: [number, Tri2, number][] = [];
    const visit = (t: number, v: number, k: Tri2, path: number) => {
      const p = pass(v, t); if (!p) return;
      if (path === 1) { if (full[t]) return; full[t] = 1; full2.push(t); }
      else { let s = seen.get(t); if (!s) seen.set(t, s = new Set()); if (s.has(path)) return; s.add(path); }
      if (p === 1) st.push([t, k, path]);
    };
    for (const s of seeds) {
      const l = locate(get(s.t), s.b, s.c); let k = ROOT; const ds: number[] = []; for (let p = l.path; p > 1; p = Math.floor(p / 4)) ds.push(p % 4);
      while (ds.length) k = child(k, ds.pop()!); if (pass(l.v, s.t) === 1) visit(s.t, l.v, k, l.path);
    }
    while (st.length) { const [t, k, path] = st.pop()!; this.neigh(t, k, path, get, (u, v, kk, pp, e) => { if (e >= 0 && cross && !cross(t, e, u)) return; visit(u, v, kk, pp); }); }
    const out: Mask = new Map(); for (const t of full2) out.set(t, 1);
    seen.forEach((s, t) => out.set(t, mapLeaves(get(t), (_, p) => s.has(p) ? 1 : 0)));
    return out;
  }
  floodTris(seeds: number[], ok: (t: number, e: number, u: number) => boolean): Set<number> {
    const s = new Set(seeds), q = [...seeds];
    while (q.length) { const t = q.pop()!; for (let e = 0; e < 3; e++) { const j = this.m.nb[t * 3 + e]; if (j < 0) continue; const u = (j / 3) | 0; if (!s.has(u) && ok(t, e, u)) { s.add(u); q.push(u); } } }
    return s;
  }
  // ---- Pennello, linee ----
  stroke(segs: Seg[], o: { through?: boolean; tip?: string } = {}): Mask {
    const m = this.m, by = new Map<number, number[]>(), out: Mask = new Map();
    segs.forEach((s, i) => {
      const R = o.tip === 'square' ? s.r * 1.45 : s.r;
      m.inBox([0, 1, 2].map(k => Math.min(s.a[k], s.b[k]) - R) as P3, [0, 1, 2].map(k => Math.max(s.a[k], s.b[k]) + R) as P3, t => {
        if (!o.through && dot(m.nrm(t), s.n) < -.15) return; const l = by.get(t); if (l) l.push(i); else by.set(t, [i]);
      });
    });
    const frames = o.tip && o.tip !== 'round' ? segs.map(s => { const u = norm(Math.abs(s.n[2]) < .9 ? cross([0, 0, 1], s.n) : [1, 0, 0]); return { u, v: cross(s.n, u) }; }) : null;
    by.forEach((l, t) => {
      const f = (x: number, y: number, z: number) => {
        let d = Infinity;
        for (const i of l) {
          const s = segs[i]; let e;
          if (frames) {
            const L = dist(s.a, s.b), k = Math.max(1, Math.ceil(L / (s.r * .2))); e = Infinity;
            for (let j = 0; j <= k; j++) {
              const c = lerp(s.a, s.b, j / k), q: P3 = [x - c[0], y - c[1], z - c[2]], u = dot(q, frames[i].u), v = dot(q, frames[i].v), w = Math.abs(dot(q, s.n));
              e = Math.min(e, o.tip === 'square' ? Math.max(Math.abs(u), Math.abs(v), w) - s.r : (Math.hypot(u, v * 2, w) - s.r) / 2);
            }
          } else e = segDist(x, y, z, s.a, s.b) - s.r;
          if (e < d) d = e;
        }
        return d;
      };
      const [a, b, c] = m.corners(t), n = sdfTree(a, b, c, f, this.res); if (n !== 0) out.set(t, n);
    });
    if (o.through || !out.size) return out;
    // solo ciò che è collegato alla linea percorsa, così non passa dietro alle pareti sottili
    const con = this.floodTris([...new Set(segs.flatMap(s => [s.ta, s.tb]))].filter(t => out.has(t)), (_, __, u) => out.has(u));
    out.forEach((_, t) => { if (!con.has(t)) out.delete(t); }); return out;
  }
  dense(pts: { p: P3; n: P3; t: number; h?: P3; corner?: boolean }[], curve: boolean, closed: boolean, step = this.res * 2.5): Dense[] {
    const k = pts.length; if (k < 2) return pts.slice(); const out: Dense[] = [], M = closed ? k : k - 1;
    const tan = (i: number): P3 => { const p = pts[i]; if (p.corner) return [0, 0, 0]; if (p.h) return p.h; const a = pts[closed ? (i - 1 + k) % k : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % k : Math.min(k - 1, i + 1)]; return sub(b.p, a.p).map(x => x / 6) as P3; };
    for (let i = 0; i < M; i++) {
      const a = pts[i], b = pts[(i + 1) % k], L = dist(a.p, b.p), s = Math.max(1, Math.min(400, Math.ceil(L / step))), c1 = add(a.p, tan(i)), c2 = add(b.p, tan((i + 1) % k), -1);
      for (let j = i ? 1 : 0; j <= s; j++) {
        const t = j / s, q = curve ? [0, 1, 2].map(x => (1 - t) ** 3 * a.p[x] + 3 * (1 - t) ** 2 * t * c1[x] + 3 * (1 - t) * t * t * c2[x] + t ** 3 * b.p[x]) as P3 : lerp(a.p, b.p, t);
        if (j === 0) { out.push(a); continue; } if (j === s) { out.push(b); continue; }
        // direzione media: si proietta lungo la normale, poi sul punto più vicino
        const h = this.m.closest(q); if (h) out.push(h);
      }
    }
    return out;
  }
  segs(d: Dense[], r: number): Seg[] { if (d.length === 1) return [{ a: d[0].p, b: d[0].p, r, n: d[0].n, ta: d[0].t, tb: d[0].t }]; return d.slice(1).map((q, i) => ({ a: d[i].p, b: q.p, r, n: norm(add(d[i].n, q.n)), ta: d[i].t, tb: q.t })); }
  inside(d: Dense[]): Mask {
    let n: P3 = [0, 0, 0], c: P3 = [0, 0, 0]; d.forEach((q, i) => { const r = d[(i + 1) % d.length]; n = add(n, cross(q.p, r.p)); c = add(c, q.p, 1 / d.length); });
    n = norm(n); let av: P3 = [0, 0, 0]; d.forEach(q => av = add(av, q.n)); if (dot(av, n) < 0) n = n.map(x => -x) as P3;
    const u = norm(Math.abs(n[2]) < .9 ? cross([0, 0, 1], n) : cross([1, 0, 0], n)), v = cross(n, u);
    const st = Math.max(1, Math.floor(d.length / 300)), P = d.filter((_, i) => i % st === 0).map(q => { const w = sub(q.p, c); return [dot(w, u), dot(w, v)]; });
    const m = this.m, out: Mask = new Map(), tested = new Set<number>(), q = [...new Set(d.map(x => x.t))];
    const f = (x: number, y: number, z: number) => polyDist((x - c[0]) * u[0] + (y - c[1]) * u[1] + (z - c[2]) * u[2], (x - c[0]) * v[0] + (y - c[1]) * v[1] + (z - c[2]) * v[2], P);
    while (q.length) { const t = q.pop()!; if (tested.has(t)) continue; tested.add(t); if (dot(m.nrm(t), n) < -.3) continue; const [a, b, e] = m.corners(t), x = sdfTree(a, b, e, f, this.res); if (x === 0) continue; out.set(t, x); for (let k = 0; k < 3; k++) { const j = m.nb[t * 3 + k]; if (j >= 0) q.push((j / 3) | 0); } }
    return out;
  }
  height(z0: number, z1: number, up: P3): Mask {
    const m = this.m, out: Mask = new Map(), lo = Math.min(z0, z1), hi = Math.max(z0, z1), f = (x: number, y: number, z: number) => { const h = x * up[0] + y * up[1] + z * up[2]; return Math.max(lo - h, h - hi); };
    for (let t = 0; t < m.n; t++) { const [a, b, c] = m.corners(t), n = sdfTree(a, b, c, f, this.res * .6); if (n !== 0) out.set(t, n); } return out;
  }
  // ---- Riempi ----
  area(t: number, deg: number): Mask { return new Map([...this.floodTris([t], (a, e) => Math.abs(this.m.ang[a * 3 + e]) < deg)].map(x => [x, 1])); }
  precise(h: Hit, deg: number): Mask {
    const m = this.m, [b, c] = m.bary(h.t, h.p), s = m.smoothN(h.t, b, c), k = Math.cos(Math.min(170, deg * 1.5) * Math.PI / 180), memo = new Map<number, N>();
    const get = (t: number): N => {
      let n = memo.get(t); if (n !== undefined) return n;
      const v = [[0, 0], [1, 0], [0, 1], [.5, 0], [.5, .5], [0, .5]].map(q => dot(m.smoothN(t, q[0], q[1]), s) > k);
      if (v.every(x => x === v[0])) n = v[0] ? 1 : 0;
      else { const [p, q, r] = m.corners(t), E = Math.max(dist(p, q), dist(q, r), dist(r, p)), cs = [m.smoothN(t, 0, 0), m.smoothN(t, 1, 0), m.smoothN(t, 0, 1)].map(x => Math.acos(Math.max(-1, Math.min(1, dot(x, s))))), A = Math.acos(k), g = Math.max(Math.abs(cs[0] - cs[1]), Math.abs(cs[1] - cs[2]), Math.abs(cs[2] - cs[0])) / E * 1.6; n = testTree(E, (x, y, R, last) => { const d = Math.acos(Math.max(-1, Math.min(1, dot(m.smoothN(t, x, y), s)))) - A; return last || Math.abs(d) > g * R ? d <= 0 ? 1 : 0 : -1; }, this.res); }
      memo.set(t, n); return n;
    };
    return this.flood([{ t: h.t, b, c }], get, v => v, (t, e) => Math.abs(m.ang[t * 3 + e]) < Math.max(deg, 45));
  }
  relief(t: number, steps: number): Mask {
    const m = this.m, cost = new Map<number, number>([[t, 0]]); let cur = [t];
    for (let s = 0; s <= steps; s++) {
      const next: number[] = [];
      while (cur.length) { const a = cur.pop()!; if (cost.get(a)! < s) continue; for (let e = 0; e < 3; e++) { const j = m.nb[a * 3 + e]; if (j < 0) continue; const u = (j / 3) | 0, conc = m.ang[a * 3 + e] < -22; if (cost.has(u) && cost.get(u)! <= s) continue; if (conc) next.push(u); else { cost.set(u, s); cur.push(u); } } }
      if (s < steps) { cur = next.filter(u => !cost.has(u)); cur.forEach(u => cost.set(u, s + 1)); }
    }
    return new Map([...cost.keys()].map(x => [x, 1]));
  }
  partOf(t: number): Mask { const p = this.m.part(), k = p[t], o: Mask = new Map(); for (let i = 0; i < p.length; i++) if (p[i] === k) o.set(i, 1); return o; }
  /** Fessure: aggiunge le briciole non prese, circondate dalla zona e più strette di mm. */
  gaps(M: Mask, mm: number): Mask {
    const m = this.m, out = new Map(M), seen = new Set<number>(), lim = 4000;
    M.forEach((_, t) => {
      for (let e = 0; e < 3; e++) {
        const j = m.nb[t * 3 + e]; if (j < 0) continue; const s = (j / 3) | 0; if (M.has(s) || seen.has(s)) continue;
        const c = [s]; seen.add(s); let A = 0, P = 0, bad = false;
        for (let q = 0; q < c.length && !bad; q++) { A += m.area(c[q]); for (let k = 0; k < 3; k++) { const w = m.nb[c[q] * 3 + k]; if (w < 0) continue; const u = (w / 3) | 0; if (M.has(u)) P += dist(m.v(c[q], k), m.v(c[q], (k + 1) % 3)); else if (!seen.has(u)) { seen.add(u); c.push(u); if (c.length > lim) bad = true; } } }
        if (!bad && P > 0 && 2.5 * A / P <= mm) c.forEach(u => out.set(u, 1));
      }
    });
    return out;
  }
  // ---- Forme ----
  shape(s: { p: P3; n: P3; u: P3; t: number; wrap: boolean }, R: number, sd: (x: number, y: number) => number): Mask {
    const m = this.m, out: Mask = new Map(), v = cross(s.n, s.u);
    if (!s.wrap) {
      const f = (x: number, y: number, z: number) => { const q: P3 = [x - s.p[0], y - s.p[1], z - s.p[2]]; return sd(dot(q, s.u), dot(q, v)); }, q = [s.t], seen = new Set(q);
      while (q.length) { const t = q.pop()!, [a, b, c] = m.corners(t); let n = sdfTree(a, b, c, f, this.res); const near = n !== 0 || Math.min(dist(a, s.p), dist(b, s.p), dist(c, s.p)) < R; if (n !== 0) out.set(t, n); if (near) for (let e = 0; e < 3; e++) { const j = m.nb[t * 3 + e]; if (j < 0) continue; const u = (j / 3) | 0; if (!seen.has(u) && dot(m.nrm(u), s.n) > .08) { seen.add(u); q.push(u); } } }
      return out;
    }
    const fine = this.wrapFine(s, R, sd); if (fine) return fine;
    // facce grandi: si srotolano i triangoli uno accanto all'altro partendo dal centro
    type U = [number, number][]; const uv = new Map<number, U>(), heap: [number, number, U][] = [];
    const push = (d: number, t: number, u: U) => { heap.push([d, t, u]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break;[heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const r = heap[0], l = heap.pop()!; if (heap.length) { heap[0] = l; let i = 0; for (; ;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break;[heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
    const fn = m.nrm(s.t), u0 = norm(sub(s.u, fn.map(x => x * dot(s.u, fn)) as P3)), v0 = cross(fn, u0);
    push(0, s.t, m.corners(s.t).map(c => { const q = sub(c, s.p); return [dot(q, u0), dot(q, v0)]; }) as U);
    while (heap.length) {
      const [, t, U] = pop(); if (uv.has(t)) continue;
      // srotolata, la distanza non può essere più corta che in linea d'aria: se lo è, il giro si è richiuso su sé stesso
      const cc = m.cen(t), sp = Math.max(dist(m.v(t, 0), m.v(t, 1)), dist(m.v(t, 1), m.v(t, 2)), dist(m.v(t, 2), m.v(t, 0))); if (t !== s.t && Math.hypot((U[0][0] + U[1][0] + U[2][0]) / 3, (U[0][1] + U[1][1] + U[2][1]) / 3) < dist(cc, s.p) * .85 - sp * .1) continue;
      uv.set(t, U); const [a, b, c] = m.corners(t), E = Math.max(dist(a, b), dist(b, c), dist(c, a));
      const n = testTree(E, (x, y, r, last) => { const w = 1 - x - y, d = sd(w * U[0][0] + x * U[1][0] + y * U[2][0], w * U[0][1] + x * U[1][1] + y * U[2][1]); return last || Math.abs(d) > r ? d <= 0 ? 1 : 0 : -1; }, this.res);
      if (n !== 0) out.set(t, n);
      for (let e = 0; e < 3; e++) {
        const j = m.nb[t * 3 + e]; if (j < 0) continue; const o = (j / 3) | 0; if (uv.has(o)) continue; const g = j % 3;
        const A = U[e], B = U[(e + 1) % 3], same = m.vid[t * 3 + e] === m.vid[o * 3 + g], pa = m.v(o, g), pb = m.v(o, (g + 1) % 3), pc = m.v(o, (g + 2) % 3);
        const G = same ? A : B, H = same ? B : A, dx = H[0] - G[0], dy = H[1] - G[1], L = Math.hypot(dx, dy) || 1e-9, ab = norm(sub(pb, pa)), ac = sub(pc, pa), al = dot(ac, ab), h = len(cross(ab, ac));
        const O = U[(e + 2) % 3], sg = (dx * (O[1] - G[1]) - dy * (O[0] - G[0])) > 0 ? -1 : 1, X: [number, number] = [G[0] + dx / L * al - dy / L * h * sg, G[1] + dy / L * al + dx / L * h * sg];
        const W: U = [[0, 0], [0, 0], [0, 0]]; W[g] = G; W[(g + 1) % 3] = H; W[(g + 2) % 3] = X; const dd = Math.hypot((W[0][0] + W[1][0] + W[2][0]) / 3, (W[0][1] + W[1][1] + W[2][1]) / 3);
        if (Math.min(Math.hypot(...G), Math.hypot(...H), Math.hypot(...X)) < R) push(dd, o, W);
      }
    }
    return out;
  }
  /** Superfici fitte: ogni vertice riceve una posizione sul foglio, mediata dai vicini già stesi. Vertici in comune = nessuno strappo. */
  private wrapFine(s: { p: P3; n: P3; u: P3; t: number }, R: number, sd: (x: number, y: number) => number): Mask | null {
    const m = this.m, L = R * 1.6, tris = [s.t], seen = new Set(tris), nb = new Map<number, Set<number>>(), pos = new Map<number, P3>(), nr = new Map<number, P3>(); let E = 0;
    for (let q = 0; q < tris.length; q++) {
      const t = tris[q], V = m.corners(t), I = [0, 1, 2].map(i => m.vid[t * 3 + i]), n = m.nrm(t), A = m.area(t), l = Math.max(dist(V[0], V[1]), dist(V[1], V[2]), dist(V[2], V[0])); E = Math.max(E, l); if (l > R * .4) return null;
      I.forEach((v, i) => { pos.set(v, V[i]); nr.set(v, add(nr.get(v) || [0, 0, 0], n, A)); let k = nb.get(v); if (!k) nb.set(v, k = new Set()); k.add(I[(i + 1) % 3]); k.add(I[(i + 2) % 3]); });
      for (let e = 0; e < 3; e++) { const j = m.nb[t * 3 + e]; if (j < 0) continue; const u = (j / 3) | 0; if (!seen.has(u) && Math.min(...m.corners(u).map(c => dist(c, s.p))) < L) { seen.add(u); tris.push(u); } }
    }
    // direzioni ammorbidite: le pieghe piccole non fanno girare il foglio
    let N = new Map([...nr].map(([v, n]) => [v, norm(n)] as [number, P3])); for (let i = 0; i < 6; i++) { const M = new Map<number, P3>(); N.forEach((n, v) => { let r = n; nb.get(v)!.forEach(u => { r = add(r, N.get(u)!, .5); }); M.set(v, norm(r)); }); N = M; }
    const seed = [0, 1, 2].map(i => m.vid[s.t * 3 + i]), flat = (d: P3, n: P3) => { const q = add(d, n, -dot(d, n)), l = len(q); return l > 1e-9 ? q.map(x => x * len(d) / l) as P3 : [0, 0, 0] as P3; };
    const n0 = norm(seed.reduce((r, v) => add(r, N.get(v)!), [0, 0, 0] as P3)), put = (n: P3, u: P3) => norm(add(u, n, -dot(u, n)));
    const u0 = put(n0, s.u), v0 = cross(n0, u0), U = new Map<number, P3>(), P = new Map<number, [number, number]>(), D = new Map<number, number>(), B: number[][] = [], st = Math.max(E, 1e-6) / 6;
    const queue = (v: number, d: number) => { if (d >= (D.get(v) ?? Infinity) || d > L) return; D.set(v, d); (B[Math.floor(d / st)] ||= []).push(v); }; seed.forEach(v => queue(v, dist(pos.get(v)!, s.p)));
    for (let b = 0; b < B.length; b++) for (let i = 0; i < (B[b]?.length || 0); i++) {
      const v = B[b][i], d = D.get(v)!; if (P.has(v) || Math.floor(d / st) < b) continue; const x = pos.get(v)!, n = N.get(v)!;
      if (seed.includes(v)) { const q = flat(sub(x, s.p), n0); P.set(v, [dot(q, u0), dot(q, v0)]); U.set(v, put(n, u0)); }
      else {
        let W = 0, X = 0, Y = 0, uu: P3 = [0, 0, 0];
        nb.get(v)!.forEach(k => { const c = P.get(k); if (!c || D.get(k)! > d) return; const e = sub(x, pos.get(k)!), nm = norm(add(N.get(k)!, n)), ku = put(nm, U.get(k)!), q = flat(e, nm), w = 1 / (len(e) + 1e-9); W += w; X += w * (c[0] + dot(q, ku)); Y += w * (c[1] + dot(q, cross(nm, ku))); uu = add(uu, ku, w); });
        if (!W) continue; P.set(v, [X / W, Y / W]); U.set(v, put(n, uu));
      }
      nb.get(v)!.forEach(k => { if (!P.has(k)) queue(k, d + dist(x, pos.get(k)!)); });
    }
    const out: Mask = new Map();
    for (const t of tris) {
      const Q = [0, 1, 2].map(i => P.get(m.vid[t * 3 + i])); if (Q.some(q => !q)) continue; const [a, b, c] = Q as [number, number][], el = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1]));
      const V = m.corners(t); if (el > 3 * Math.max(dist(V[0], V[1]), dist(V[1], V[2]), dist(V[2], V[0]))) continue; // punto di richiusura dietro al modello
      const n = testTree(Math.max(el, E * .2), (x, y, r, last) => { const w = 1 - x - y, d = sd(w * a[0] + x * b[0] + y * c[0], w * a[1] + x * b[1] + y * c[1]); return last || Math.abs(d) > r ? d <= 0 ? 1 : 0 : -1; }, this.res); if (n !== 0) out.set(t, n);
    }
    // solo il pezzo unito al centro
    const con = this.floodTris([s.t], (_, __, u) => out.has(u)); if (out.has(s.t)) out.forEach((_, t) => { if (!con.has(t)) out.delete(t); });
    return out;
  }
  // ---- Confine ----
  private wc = new WeakMap<object, Map<number, number[]>>();
  private wallTris(w: Wall[]) {
    let r = this.wc.get(w); if (r) return r; r = new Map(); const e = this.res;
    w.forEach((s, i) => { const P = s.dir ? [s.a, s.b, add(s.a, s.dir), add(s.b, s.dir)] : [s.a, s.b]; this.m.inBox([0, 1, 2].map(k => Math.min(...P.map(p => p[k])) - e) as P3, [0, 1, 2].map(k => Math.max(...P.map(p => p[k])) + e) as P3, t => { const l = r!.get(t); if (l) l.push(i); else r!.set(t, [i]); }); });
    this.wc.set(w, r); return r;
  }
  /** Tiene solo la parte della maschera raggiungibile dai semi senza attraversare i muri. */
  restrict(M: Mask, seeds: { t: number; p: P3 }[], walls: Wall[][]): Mask {
    if (!walls.length) return M; const W = walls.map(w => ({ w, m: this.wallTris(w) })); let touch = false;
    M.forEach((_, t) => { if (!touch && W.some(x => x.m.has(t))) touch = true; }); if (!touch) return M;
    const memo = new Map<number, N>(), e = this.res * .62, get = (t: number): N => {
      let n = memo.get(t); if (n !== undefined) return n; n = M.get(t) ?? 0;
      if (n !== 0) { const L = W.flatMap(x => (x.m.get(t) || []).map(i => x.w[i])); if (L.length) { const [a, b, c] = this.m.corners(t); const wt = sdfTree(a, b, c, (x, y, z) => { let d = Infinity; for (const s of L) d = Math.min(d, s.dir ? quadDist([x, y, z], s) : segDist(x, y, z, s.a, s.b)); return d - e; }, this.res); n = zip(n, wt, (p, q) => p ? q ? 2 : 1 : 0); } }
      memo.set(t, n); return n;
    };
    const F = this.flood(seeds.map(s => { const [b, c] = this.m.bary(s.t, s.p); return { t: s.t, b, c }; }), get, v => v);
    // la fascia della linea è larga un paio di foglie: la si prende tutta, così i due lati si toccano senza lasciare briciole
    const has = new Map<number, Set<number>>(), add2: [number, Tri2, number][] = [];
    const put = (t: number, v: number, k: Tri2, p: number) => { if (v !== 2) return; let q = has.get(t); if (!q) has.set(t, q = new Set()); if (!q.has(p)) { q.add(p); add2.push([t, k, p]); } };
    F.forEach((f, t) => { if (some(get(t), v => v === 2)) leaves(get(t), (v, k, p) => { if (v === 2 && locate(f, (k[0] + k[2] + k[4]) / 3, (k[1] + k[3] + k[5]) / 3).v) put(t, v, k, p); }); });
    for (let i = 0; i < 2; i++) for (const [t, k, p] of add2.splice(0)) this.neigh(t, k, p, get, (u, v, kk, pp) => put(u, v, kk, pp));
    has.forEach((q, t) => { const x = mapLeaves(get(t), (_, p) => q.has(p) ? 1 : 0), o = F.get(t); F.set(t, o === undefined ? x : zip(o, x, (a, b) => a || b)); });
    return F;
  }
  /** Briciole: macchie più piccole di `eps` mm² nate accanto a una pittura appena fatta. fill = da coprire, drop = pittura isolata da togliere. */
  crumbs(tris: Iterable<number>, get: (t: number) => N, val: number, eps: number): { fill: Mask; drop: Mask } {
    const m = this.m, set = new Set<number>(), done = new Map<number, number>(), fill: [number, number][] = [], drop: [number, number][] = [];
    for (const t of tris) { set.add(t); for (let e = 0; e < 3; e++) { const j = m.nb[t * 3 + e]; if (j >= 0) set.add((j / 3) | 0); } }
    for (const t0 of set) {
      const n0 = get(t0); if (typeof n0 === 'number' && [0, 1, 2].every(e => { const j = m.nb[t0 * 3 + e]; return j < 0 || get((j / 3) | 0) === n0; })) continue;
      leaves(n0, (v0, k0, p0) => {
        if (done.has(t0 * KEY + p0)) return; const st: [number, Tri2, number][] = [[t0, k0, p0]], got: [number, number][] = [[t0, p0]]; let A = 0, big = false, near = false; done.set(t0 * KEY + p0, 1);
        while (st.length && !big) {
          const [t, k, p] = st.pop()!, [a, b, c] = m.corners(t, k); A += len(cross(sub(b, a), sub(c, a))) / 2; if (A > eps) { big = true; break; }
          this.neigh(t, k, p, get, (u, v, kk, pp) => { if (v === val) near = true; if (v !== v0) return; const q = u * KEY + pp, d = done.get(q); if (d === 2) big = true; else if (!d) { done.set(q, 1); got.push([u, pp]); st.push([u, kk, pp]); } });
        }
        if (big) got.forEach(([t, p]) => done.set(t * KEY + p, 2)); else if (v0 === val) drop.push(...got); else if (near) fill.push(...got);
      });
    }
    const mk = (l: [number, number][]) => { const by = new Map<number, Set<number>>(), o: Mask = new Map(); for (const [t, p] of l) { let s = by.get(t); if (!s) by.set(t, s = new Set()); s.add(p); } by.forEach((s, t) => o.set(t, mapLeaves(get(t), (_, p) => s.has(p) ? 1 : 0))); return o; };
    return { fill: mk(fill), drop: mk(drop) };
  }
  // ---- Bordi fra colori ----
  borders(get: (t: number) => N, tris: Iterable<number>, cell: number, f: (a: number, b: number) => boolean): SegGrid {
    const g = new SegGrid(cell);
    for (const t of tris) {
      const nt = get(t); if (typeof nt === 'number' && [0, 1, 2].every(e => { const j = this.m.nb[t * 3 + e]; return j < 0 || get((j / 3) | 0) === nt; })) continue;
      leaves(nt, (v, k, path) => this.neigh(t, k, path, get, (u, w, _k, pp, _e, a, b) => { if (v !== w && f(v, w) && (path > pp || (path === pp && t < u) || !f(w, v))) g.add(this.m.at(t, a[0], a[1]), this.m.at(t, b[0], b[1]), this.m.nrm(t), w); }));
    }
    return g;
  }
  near(g: SegGrid, r: number, f: (t: number, x: number, y: number, z: number, d: number, c: number) => number, lim = -.2): Map<number, N> {
    const ts = new Set<number>(), out: Mask = new Map(); g.segs.forEach(s => this.m.inBox([0, 1, 2].map(k => Math.min(s.a[k], s.b[k]) - r) as P3, [0, 1, 2].map(k => Math.max(s.a[k], s.b[k]) + r) as P3, t => { ts.add(t); }));
    for (const t of ts) {
      const n = this.m.nrm(t), rec = (a: P3, b: P3, c: P3, d: number): N => {
        const x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3, z = (a[2] + b[2] + c[2]) / 3, R = Math.max(dist(a, [x, y, z]), dist(b, [x, y, z]), dist(c, [x, y, z])), q = g.near(x, y, z, n, lim);
        if ((q.d - r >= R && q.d < g.s) || (q.d >= g.s && g.s - r >= R)) return 0; if (d >= MAXD || R * 1.75 <= this.res) return q.d <= r ? f(t, x, y, z, q.d, q.c) : 0;
        const p = lerp(a, b, .5), s = lerp(b, c, .5), w = lerp(c, a, .5); return simp([rec(a, p, w, d + 1), rec(p, b, s, d + 1), rec(s, c, w, d + 1), rec(p, s, w, d + 1)]);
      };
      const [a, b, c] = this.m.corners(t), x = rec(a, b, c, 0); if (x !== 0) out.set(t, x);
    }
    return out;
  }
  colorAt(get: (t: number) => N, t: number, p: P3, r: number, guess = true): number {
    const m = this.m, a = m.v(t, 0), u = sub(m.v(t, 1), a), w = sub(m.v(t, 2), a), q = sub(p, a), uu = dot(u, u), uw = dot(u, w), ww = dot(w, w), D = uu * ww - uw * uw || 1e-20, b = (ww * dot(q, u) - uw * dot(q, w)) / D, c = (uu * dot(q, w) - uw * dot(q, u)) / D;
    if (b >= 0 && c >= 0 && b + c <= 1) return locate(get(t), b, c).v; if (!guess) return -1;
    const h = m.closest(p, r * 2); if (!h) return -1; const [x, y] = m.bary(h.t, h.p); return locate(get(h.t), x, y).v;
  }
  /** Colore più presente attorno a ogni punto vicino ai bordi: i dentini spariscono. Valori +1 (0 = non toccare). */
  smooth(get: (t: number) => N, tris: Iterable<number>, r: number): Mask {
    const g = this.borders(get, tris, r * 1.5, () => true), off: [number, number][] = [[0, 0]]; for (let i = 0; i < 18; i++) { const a = i * 2.39996, q = Math.sqrt((i + .5) / 18); off.push([Math.cos(a) * q, Math.sin(a) * q]); }
    return this.near(g, r, (t, x, y, z) => { const n = this.m.nrm(t), u = norm(Math.abs(n[2]) < .9 ? cross([0, 0, 1], n) : [1, 0, 0]), v = cross(n, u), c = new Map<number, number>(); let b = 0, bv = 0; for (const o of off) { const k = this.colorAt(get, t, add(add([x, y, z], u, o[0] * r), v, o[1] * r), r); if (k < 0) continue; const s = (c.get(k) || 0) + 1; c.set(k, s); if (s > b) { b = s; bv = k; } } return bv + 1; });
  }
}
function quadDist(p: P3, s: Wall) {
  // parete verticale sotto la linea: distanza dal parallelogramma a, b, a+dir, b+dir
  const d = s.dir!, u = sub(s.b, s.a), n = norm(cross(u, d)), q = sub(p, s.a), uu = dot(u, u), ud = dot(u, d), dd = dot(d, d), D = uu * dd - ud * ud || 1e-20;
  const a = (dd * dot(q, u) - ud * dot(q, d)) / D, b = (uu * dot(q, d) - ud * dot(q, u)) / D;
  if (a >= 0 && a <= 1 && b >= 0 && b <= 1) return Math.abs(dot(q, n));
  const c = add(s.a, d), e = add(s.b, d); return Math.min(segDist(p[0], p[1], p[2], s.a, s.b), segDist(p[0], p[1], p[2], c, e), segDist(p[0], p[1], p[2], s.a, c), segDist(p[0], p[1], p[2], s.b, e));
}

// ---- Macchie di colore ----
export interface Blob { id: number; color: number; area: number; per: number; width: number; tris: Map<number, Set<number>>; seed: P3; nrm: P3; around: number; }
export function blobs(R: Regions, get: (t: number) => N, maxArea = Infinity, only?: (v: number) => boolean): Blob[] {
  const m = R.m, seen = new Set<number>(), out: Blob[] = [];
  for (let t0 = 0; t0 < m.n; t0++) leaves(get(t0), (v0, k0, p0) => {
    if (seen.has(t0 * KEY + p0) || (only && !only(v0))) return; seen.add(t0 * KEY + p0);
    const st: [number, Tri2, number][] = [[t0, k0, p0]], tr = new Map<number, Set<number>>(), ar = new Map<number, number>(); let A = 0, P = 0, big = false;
    while (st.length) {
      const [t, k, p] = st.pop()!, [a, b, c] = m.corners(t, k); A += len(cross(sub(b, a), sub(c, a))) / 2; if (A > maxArea) { big = true; tr.clear(); }
      if (!big) { let s = tr.get(t); if (!s) tr.set(t, s = new Set()); s.add(p); }
      R.neigh(t, k, p, get, (u, v, kk, pp, _e, x, y) => { if (v === v0) { const key = u * KEY + pp; if (!seen.has(key)) { seen.add(key); st.push([u, kk, pp]); } } else if (!big) { const l = dist(m.at(t, x[0], x[1]), m.at(t, y[0], y[1])); P += l; ar.set(v, (ar.get(v) || 0) + l); } });
    }
    if (big || !P) return; const pe = P * .85, comp = Math.min(1, 4 * Math.PI * A / (pe * pe));
    out.push({ id: out.length, color: v0, area: A, per: pe, width: 2 * A / pe * (1 + comp), tris: tr, seed: m.at(t0, (k0[0] + k0[2] + k0[4]) / 3, (k0[1] + k0[3] + k0[5]) / 3), nrm: m.nrm(t0), around: [...ar].sort((a, b) => b[1] - a[1])[0][0] });
  });
  return out;
}
export const blobMask = (b: Blob, get: (t: number) => N, val = 1): Mask => { const o: Mask = new Map(); b.tris.forEach((s, t) => o.set(t, mapLeaves(get(t), (_, p) => s.has(p) ? val : 0))); return o; };

// ---- Celle ----
export function cells(m: Mesh, count: number, within?: { lab: Uint32Array; set: Set<number>; next: number }): Uint32Array {
  // Unione progressiva dalle pieghe più dolci (le rientranti separano di più); la soglia si cerca da sola per arrivare a circa `count` parti.
  const n = m.n, inn = (t: number) => !within || within.set.has(within.lab[t]), ar = new Float32Array(n), es: number[] = [], w = new Float32Array(n * 3); let A = 0;
  for (let i = 0; i < n; i++) if (inn(i)) A += ar[i] = m.area(i);
  const cv = new Float32Array(m.nv), cn = new Uint16Array(m.nv);
  for (let i = 0; i < n * 3; i++) { const g = m.ang[i]; if (m.nb[i] < 0) continue; const x = g < 0 ? -g * 1.6 : g * .5; for (const k of [i, ((i / 3) | 0) * 3 + (i % 3 + 1) % 3]) { cv[m.vid[k]] += x; cn[m.vid[k]]++; } }
  for (let i = 0; i < n * 3; i++) { const j = m.nb[i]; if (j > i) { const a = (i / 3) | 0, b = (j / 3) | 0; if (within && (within.lab[a] !== within.lab[b] || !inn(a))) continue; const g = m.ang[i], v0 = m.vid[i], v1 = m.vid[a * 3 + (i % 3 + 1) % 3]; w[i] = (g < 0 ? -g * 1.6 : g * .5) * .6 + (cv[v0] / cn[v0] + cv[v1] / cn[v1]) * .2; es.push(i); } }
  es.sort((a, b) => w[a] - w[b]); const par = new Int32Array(n), sz = new Float32Array(n), mx = new Float32Array(n), f = (x: number) => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  const run = (k: number) => {
    let c = 0; for (let i = 0; i < n; i++) { par[i] = i; sz[i] = ar[i]; mx[i] = 0; if (inn(i)) c++; }
    const join = (a: number, b: number, v: number) => { par[b] = a; sz[a] += sz[b]; mx[a] = Math.max(mx[a], mx[b], v); c--; };
    for (const i of es) { const a = f((i / 3) | 0), b = f((m.nb[i] / 3) | 0); if (a !== b && w[i] <= Math.min(mx[a] + k / sz[a], mx[b] + k / sz[b])) join(a, b, w[i]); }
    const mn = A / count * .06; for (const i of es) { const a = f((i / 3) | 0), b = f((m.nb[i] / 3) | 0); if (a !== b && (sz[a] < mn || sz[b] < mn)) join(a, b, w[i]); } return c;
  };
  let lo = Math.log(A * 1e-6), hi = Math.log(A * 400); for (let i = 0; i < 13; i++) { const q = (lo + hi) / 2, c = run(Math.exp(q)); if (Math.abs(c - count) <= count * .06) break; if (c > count) lo = q; else hi = q; }
  const out = new Uint32Array(n), id = new Map<number, number>(); let nx = within ? within.next : 0;
  for (let i = 0; i < n; i++) { if (!inn(i)) { out[i] = within!.lab[i]; continue; } const r = f(i); let v = id.get(r); if (v === undefined) id.set(r, v = nx++); out[i] = v; } return out;
}
/** Ogni triangolo va al seme "più vicino" camminando sul modello: attraversare una piega costa di più. */
export function grow(m: Mesh, seeds: { t: number; v: number }[], crease = 1, max = Infinity): Int32Array {
  const D = new Float64Array(m.n).fill(Infinity), L = new Int32Array(m.n).fill(-1), B: number[][] = [], q = m.diag / 400; let hi = 0;
  const put = (t: number, d: number, v: number) => { if (d < D[t] && d <= max) { D[t] = d; L[t] = v; const b = Math.min(200000, Math.floor(d / q)); (B[b] ||= []).push(t); hi = Math.max(hi, b); } }; seeds.forEach(s => put(s.t, 0, s.v));
  for (let b = 0; b <= hi; b++) { const l = B[b]; if (!l) continue; for (let i = 0; i < l.length; i++) { const t = l[i]; if (Math.floor(D[t] / q) < b) continue; const c = m.cen(t); for (let e = 0; e < 3; e++) { const j = m.nb[t * 3 + e]; if (j < 0) continue; const u = (j / 3) | 0, g = m.ang[t * 3 + e]; put(u, D[t] + dist(c, m.cen(u)) + crease * m.diag * (g < 0 ? Math.max(0, -g - 6) * .012 : Math.max(0, g - 25) * .002), L[t]); } } B[b] = []; }
  return L;
}
