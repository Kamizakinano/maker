// Anteprima di stampa: affetta il modello strato per strato e calcola che colore depone l'ugello.
import { Mesh, P3 } from './mesh'; import { N, along, ROOT } from './tree'; import { Blob } from './regions';
export interface Slice { h: number; layers: number; data: Float32Array; count: number; start: Uint32Array; loops: number[][][][]; lost: number; }
export async function slice(m: Mesh, P: Float32Array, get: (t: number) => N, base: number, h: number, line: number, prog: (f: number) => void, stop: () => boolean): Promise<Slice | null> {
  // una sola altezza per vertice: altrimenti due triangoli vicini possono non essere d'accordo e lo strato si spezza
  const zv = new Float32Array(m.nv).fill(NaN); for (let i = 0; i < m.n * 3; i++) if (zv[m.vid[i]] !== zv[m.vid[i]]) zv[m.vid[i]] = P[i * 3 + 2];
  let top = 0; for (let i = 2; i < P.length; i += 3) if (P[i] > top) top = P[i]; const L = Math.max(1, Math.round(top / h)), bins: number[][] = Array.from({ length: L }, () => []);
  for (let t = 0; t < m.n; t++) { const a = zv[m.vid[t * 3]], b = zv[m.vid[t * 3 + 1]], c = zv[m.vid[t * 3 + 2]], lo = Math.max(0, Math.ceil(Math.min(a, b, c) / h - .5) - 1), hi = Math.min(L - 1, Math.floor(Math.max(a, b, c) / h - .5) + 1); for (let i = lo; i <= hi; i++) bins[i].push(t); }
  const out: number[] = [], start = new Uint32Array(L + 1), loops: number[][][][] = []; let lost = 0, clock = performance.now();
  for (let l = 0; l < L; l++) {
    if (performance.now() - clock > 30) { prog(l / L); await new Promise(r => setTimeout(r)); if (stop()) return null; clock = performance.now(); }
    start[l] = out.length / 7; const z = (l + .5) * h + 1.3e-5, ent = new Map<number, any>();
    for (const t of bins[l]) {
      const o = t * 9, Z = [zv[m.vid[t * 3]], zv[m.vid[t * 3 + 1]], zv[m.vid[t * 3 + 2]]]; let a: any = null, b: any = null;
      for (let e = 0; e < 3; e++) { const f = (e + 1) % 3; if (Z[e] < z === Z[f] < z) continue; const k = (z - Z[e]) / (Z[f] - Z[e]), j = m.nb[t * 3 + e], id = j < 0 ? t * 3 + e : Math.min(j, t * 3 + e), pt = { id, x: P[o + e * 3] + (P[o + f * 3] - P[o + e * 3]) * k, y: P[o + e * 3 + 1] + (P[o + f * 3 + 1] - P[o + e * 3 + 1]) * k, b: e === 0 ? k : e === 1 ? 1 - k : 0, c: e === 1 ? k : e === 2 ? 1 - k : 0 }; if (Z[e] < z) a = pt; else b = pt; }
      if (a && b) ent.set(a.id, { t, a, b });
    }
    const L2: number[][][] = [];
    while (ent.size) {
      const f = ent.values().next().value; let s: any = f; const run: { x0: number; y0: number; x1: number; y1: number; c: number; l: number }[] = [], poly: number[][] = [];
      while (s) {
        ent.delete(s.a.id); poly.push([s.a.x, s.a.y]); const n = get(s.t), at = (k: number) => [s.a.x + (s.b.x - s.a.x) * k, s.a.y + (s.b.y - s.a.y) * k], push = (c: number, t0: number, t1: number) => { const p = at(t0), q = at(t1), d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d > 1e-6) run.push({ x0: p[0], y0: p[1], x1: q[0], y1: q[1], c: (c & 31) || base, l: d }); };
        if (typeof n === 'number') push(n, 0, 1); else { const q: number[][] = []; along(n, s.a.b, s.a.c, s.b.b, s.b.c, (v, _k, _p, t0, t1) => q.push([t0, t1, v]), ROOT); q.sort((x, y) => x[0] - y[0]); let e = 0; for (const x of q) if (x[1] > e + 1e-9) { push(x[2], Math.max(e, x[0]), x[1]); e = x[1]; } }
        s = ent.get(s.b.id);
      }
      if (!run.length) continue; L2.push(poly);
      // tratti di colore più corti della riga: l'ugello non riesce a farli
      let k0 = run.findIndex((r, i) => r.c !== run[(i + run.length - 1) % run.length].c); if (k0 < 0) k0 = 0; const R = [...run.slice(k0), ...run.slice(0, k0)], G: { c: number; l: number; s: number; e: number; bad: boolean }[] = [];
      R.forEach((r, i) => { const g = G[G.length - 1]; if (g && g.c === r.c) { g.l += r.l; g.e = i; } else G.push({ c: r.c, l: r.l, s: i, e: i, bad: false }); });
      if (G.length > 1) G.forEach((g, i) => { if (g.l < line) { g.bad = true; const pr = G[(i + G.length - 1) % G.length], nx = G[(i + 1) % G.length]; g.c = pr.l > nx.l ? pr.c : nx.c; lost++; } });
      for (const g of G) { let i = g.s; while (i <= g.e) { let j = i; const a = R[i]; let mx = a.x1, my = a.y1; while (j < g.e) { const b = R[j + 1], dx = b.x1 - a.x0, dy = b.y1 - a.y0, D = Math.hypot(dx, dy) || 1e-9; if (D > 1.5 || Math.abs((mx - a.x0) * dy - (my - a.y0) * dx) / D > .015 || (b.x1 - b.x0) * (a.x1 - a.x0) + (b.y1 - b.y0) * (a.y1 - a.y0) < 0) break; mx = b.x1; my = b.y1; j++; } out.push(a.x0, a.y0, mx, my, l * h, g.c, g.bad ? 1 : 0); i = j + 1; } }
    }
    loops.push(L2);
  }
  start[L] = out.length / 7; return { h, layers: L, data: new Float32Array(out), count: out.length / 7, start, loops, lost };
}
export type Sev = 'rosso' | 'turchese' | 'ambra';
export function judge(b: Blob, h: number, line: number): Sev | null { return b.width < line || b.area < line * Math.max(h, line) * 1.2 ? 'rosso' : b.width < line * 2 ? 'turchese' : b.width < line * 3 ? 'ambra' : null; }
/** Facce piane su cui appoggiare: quelle dell'involucro convesso, unite per piano. */
export async function hullFaces(m: Mesh): Promise<{ n: P3; pts: P3[]; area: number }[]> {
  const { ConvexHull } = await import('three/examples/jsm/math/ConvexHull.js'), { Vector3 } = await import('three'); const V: any[] = [], S = new Set<number>(), st = Math.max(1, Math.floor(m.n / 60000));
  for (let t = 0; t < m.n; t += st) for (let i = 0; i < 3; i++) { const k = m.vid[t * 3 + i]; if (!S.has(k)) { S.add(k); V.push(new Vector3(...m.v(t, i))); } }
  const H = new ConvexHull().setFromPoints(V), G: { n: P3; pts: P3[]; area: number }[] = [];
  for (const f of H.faces as any[]) { const n = f.normal.toArray() as P3, g = G.find(x => x.n[0] * n[0] + x.n[1] * n[1] + x.n[2] * n[2] > .9995), P: P3[] = []; let e = f.edge; do { P.push(e.head().point.toArray()); e = e.next; } while (e !== f.edge); if (g) { g.pts.push(...P); g.area += f.area; } else G.push({ n, pts: P, area: f.area }); }
  return G.sort((a, b) => b.area - a.area).slice(0, 14).filter((g, _, A) => g.area > A[0].area * .015);
}
