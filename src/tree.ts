// Albero di pittura di un triangolo: un numero (valore uniforme) oppure 4 figli
// ottenuti unendo i punti medi. È la stessa suddivisione usata dagli slicer.
export type N = number | N[];
export const ERASE = 255;
export const MAXD = 10;
export type Mask = Map<number, N>;

export function simp(c: N[]): N {
  const a = c[0];
  return typeof a === 'number' && a === c[1] && a === c[2] && a === c[3] ? a : c;
}
export function over(top: N, bot: N): N {
  if (typeof top === 'number') return top === 0 ? bot : top === ERASE ? 0 : top;
  const b = typeof bot === 'number' ? null : bot;
  return simp([0, 1, 2, 3].map(i => over(top[i], b ? b[i] : bot)));
}
export function mapN(n: N, f: (v: number) => number): N {
  return typeof n === 'number' ? f(n) : simp(n.map(c => mapN(c, f)));
}
export function zip(a: N, b: N, f: (a: number, b: number) => number): N {
  if (typeof a === 'number' && typeof b === 'number') return f(a, b);
  return simp([0, 1, 2, 3].map(i => zip(typeof a === 'number' ? a : a[i], typeof b === 'number' ? b : b[i], f)));
}
export const some = (n: N, f: (v: number) => boolean): boolean => typeof n === 'number' ? f(n) : n.some(c => some(c, f));
export const countLeaves = (n: N): number => typeof n === 'number' ? 1 : n.reduce<number>((s, c) => s + countLeaves(c), 0);

// Coordinate locali: v0=(0,0) v1=(1,0) v2=(0,1)
export type Tri2 = [number, number, number, number, number, number];
export const ROOT: Tri2 = [0, 0, 1, 0, 0, 1];
export function child(t: Tri2, i: number): Tri2 {
  const [ax, ay, bx, by, cx, cy] = t;
  const px = (ax + bx) / 2, py = (ay + by) / 2, qx = (bx + cx) / 2, qy = (by + cy) / 2, rx = (cx + ax) / 2, ry = (cy + ay) / 2;
  return i === 0 ? [ax, ay, px, py, rx, ry] : i === 1 ? [px, py, bx, by, qx, qy] : i === 2 ? [qx, qy, cx, cy, rx, ry] : [px, py, qx, qy, rx, ry];
}
export function leaves(n: N, cb: (v: number, t: Tri2, path: number, depth: number) => void, t: Tri2 = ROOT, path = 1, d = 0) {
  if (typeof n === 'number') { cb(n, t, path, d); return; }
  for (let i = 0; i < 4; i++) leaves(n[i], cb, child(t, i), path * 4 + i, d + 1);
}
export function mapLeaves(n: N, f: (v: number, path: number) => number, path = 1): N {
  return typeof n === 'number' ? f(n, path) : simp(n.map((c, i) => mapLeaves(c, f, path * 4 + i)));
}
export function locate(n: N, b: number, c: number): { v: number; path: number } {
  let path = 1;
  while (typeof n !== 'number') {
    let i;
    if (b + c <= 0.5) { i = 0; b *= 2; c *= 2; }
    else if (b >= 0.5) { i = 1; b = 2 * b - 1; c *= 2; }
    else if (c >= 0.5) { i = 2; const nb = 2 * c - 1, nc = 2 - 2 * b - 2 * c; b = nb; c = nc; }
    else { i = 3; const nc = 1 - 2 * b, nb = 2 * c - nc; b = nb; c = nc; }
    n = n[i]; path = path * 4 + i;
  }
  return { v: n, path };
}
/** Foglie attraversate (o toccate lungo un bordo) dal segmento p-q, con l'intervallo [t0,t1]. */
export function along(n: N, px: number, py: number, qx: number, qy: number,
  cb: (v: number, t: Tri2, path: number, t0: number, t1: number) => void, t: Tri2 = ROOT, path = 1) {
  let t0 = 0, t1 = 1;
  for (let e = 0; e < 3; e++) {
    const ax = t[e * 2], ay = t[e * 2 + 1], f = (e + 1) % 3, dx = t[f * 2] - ax, dy = t[f * 2 + 1] - ay;
    const fp = dx * (py - ay) - dy * (px - ax), fq = dx * (qy - ay) - dy * (qx - ax);
    if (fp < 0 && fq < 0) return;
    if (fp < 0) t0 = Math.max(t0, fp / (fp - fq)); else if (fq < 0) t1 = Math.min(t1, fp / (fp - fq));
  }
  if (t1 - t0 < 1e-9) return;
  if (typeof n === 'number') cb(n, t, path, t0, t1);
  else for (let i = 0; i < 4; i++) along(n[i], px, py, qx, qy, cb, child(t, i), path * 4 + i);
}

// ---- Codifica paint_color (Bambu Studio / OrcaSlicer) e mmu_segmentation (PrusaSlicer) ----
const HEX = '0123456789ABCDEF';
export function encode(n: N): string {
  const out: number[] = [];
  const go = (x: N) => {
    if (typeof x === 'number') { if (x < 3) out.push(x << 2); else out.push(12, x - 3); }
    else { out.push(3); for (let i = 3; i >= 0; i--) go(x[i]); }
  };
  go(n);
  return out.reverse().map(v => HEX[v]).join('');
}
type G = number | { k: number; s: number; c: G[] };
export function decode(str: string): N {
  let p = str.length - 1;
  const next = () => p >= 0 ? parseInt(str[p--], 16) || 0 : 0;
  const read = (d: number): G => {
    const v = next(), k = v & 3, s = v >> 2;
    if (!k) { if (s < 3) return s; const e = next(); return Math.min(16, e === 15 ? 18 + next() : 3 + e); }
    const c: G[] = [];
    if (d < 24) for (let i = k; i >= 0; i--) c[i] = read(d + 1);
    return { k, s, c };
  };
  return conv(read(0));
}
function corners(g: { k: number; s: number }): Tri2[] {
  if (g.k === 3) return [0, 1, 2, 3].map(i => child(ROOT, i));
  const P = [[0, 0], [1, 0], [0, 1]], v = [0, 1, 2].map(j => P[(g.s + j) % 3]);
  const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const T = (a: number[], b: number[], c: number[]) => [...a, ...b, ...c] as Tri2;
  if (g.k === 1) { const m = mid(v[1], v[2]); return [T(v[0], v[1], m), T(m, v[2], v[0])]; }
  const m = mid(v[0], v[1]), q = mid(v[2], v[0]);
  return [T(v[0], m, q), T(m, v[1], q), T(v[1], v[2], q)];
}
function evalAt(g: G, b: number, c: number): number {
  while (typeof g !== 'number') {
    const cs = corners(g); let best = 0, bs = -Infinity, bb = 0, bc = 0;
    cs.forEach((t, i) => {
      const x1 = t[2] - t[0], y1 = t[3] - t[1], x2 = t[4] - t[0], y2 = t[5] - t[1], D = x1 * y2 - x2 * y1;
      const dx = b - t[0], dy = c - t[1], u = (dx * y2 - x2 * dy) / D, w = (x1 * dy - dx * y1) / D, s = Math.min(u, w, 1 - u - w);
      if (s > bs) { bs = s; best = i; bb = u; bc = w; }
    });
    g = g.c[best]; b = bb; c = bc;
  }
  return g;
}
// Le divisioni a 2 e 3 parti degli slicer vengono riportate alla suddivisione a 4.
function conv(g: G): N {
  if (typeof g === 'number') return g;
  if (g.k === 3) return simp(g.c.map(conv));
  const rec = (t: Tri2, d: number): N => {
    const mx = (t[0] + t[2] + t[4]) / 3, my = (t[1] + t[3] + t[5]) / 3, v = evalAt(g, mx, my);
    if (d >= 5) return v;
    if (d >= 1) {
      let same = true;
      for (let i = 0; i < 3 && same; i++) {
        const j = (i + 1) % 3, k = 0.96;
        same = evalAt(g, mx + (t[i * 2] - mx) * k, my + (t[i * 2 + 1] - my) * k) === v &&
          evalAt(g, mx + ((t[i * 2] + t[j * 2]) / 2 - mx) * k, my + ((t[i * 2 + 1] + t[j * 2 + 1]) / 2 - my) * k) === v;
      }
      if (same) return v;
    }
    return simp([0, 1, 2, 3].map(i => rec(child(t, i), d + 1)));
  };
  return rec(ROOT, 0);
}
