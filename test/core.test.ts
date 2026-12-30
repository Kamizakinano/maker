import test from 'node:test'; import assert from 'node:assert/strict';
import { encode, decode, over, leaves, N, zip, ROOT, Tri2 } from '../src/tree';
import { Mesh, repair, P3 } from '../src/mesh'; import { Regions, blobs, cells, grow, polyDist } from '../src/regions'; import { demo } from '../src/demo';
export function cube(s = 20): Float32Array { const v = (i: number) => [(i & 1) * s, (i >> 1 & 1) * s, (i >> 2) * s], q = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]; return new Float32Array(q.flatMap(f => [f[0], f[1], f[2], f[0], f[2], f[3]].flatMap(v))); }
const areaOf = (m: Mesh, M: Map<number, N>) => { let a = 0; M.forEach((n, t) => leaves(n, (v, _k, _p, d) => { if (v) a += m.area(t) / 4 ** d; })); return a; };
test('codici colore noti degli slicer', () => { assert.deepEqual([1, 2, 3, 4, 5, 16].map(encode), ['4', '8', '0C', '1C', '2C', 'DC']); const t: N = [1, 0, [3, 2, 1, 16], 5]; assert.deepEqual(decode(encode(t)), t); });
test('divisioni a 2 e 3 parti', () => { let a = 0; const T = decode('481'); leaves(T, (v, _k, _p, d) => { if (v === 1) a += 1 / 4 ** d; }); assert.ok(Math.abs(a - .5) < .1, 'metà: ' + a); });
test('cubo chiuso, pennello, sfera', () => {
  const m = new Mesh(cube()), R = new Regions(m); assert.equal(m.openEdges, 0); assert.ok(Math.abs(m.volume() - 8000) < 1); R.res = .15;
  const h = m.ray([10, 10, 50], [0, 0, -1])!; assert.ok(Math.abs(h.p[2] - 20) < 1e-5);
  const M = R.stroke([{ a: h.p, b: h.p, r: 5, n: h.n, ta: h.t, tb: h.t }]); assert.ok(Math.abs(areaOf(m, M) - Math.PI * 25) < 1, 'cerchio ' + areaOf(m, M));
  assert.equal(R.area(h.t, 30).size, 2); assert.equal(R.partOf(h.t).size, 12);
  const H = R.height(5, 10, [0, 0, 1]); assert.ok(Math.abs(areaOf(m, H) - 400) < 6, 'fascia ' + areaOf(m, H));
  const W = R.shape({ p: [10, 10, 20], n: [0, 0, 1], u: [1, 0, 0], t: h.t, wrap: true }, 30, (x, y) => polyDist(x, y, [[-4, -14], [4, -14], [4, 14], [-4, 14]])); assert.ok(Math.abs(areaOf(m, W) - 8 * 28) < 5, 'avvolta ' + areaOf(m, W));
});
test('il confine ferma il colore', () => {
  const m = new Mesh(cube()), R = new Regions(m); R.res = .2; const top = R.area(m.ray([10, 10, 50], [0, 0, -1])!.t, 30), s = m.ray([3, 10, 50], [0, 0, -1])!;
  const d = R.dense([m.closest([8, 0, 20])!, m.closest([8, 20, 20])!], false, false), w = d.slice(1).map((q, i) => ({ a: d[i].p, b: q.p }));
  const M = R.restrict(top, [{ t: s.t, p: s.p }], [w]); assert.ok(Math.abs(areaOf(m, M) - 160) < 6, 'lato ' + areaOf(m, M));
  const get = (t: number) => M.get(t) ?? 0, b = blobs(R, get); assert.equal(b.length, 2); assert.ok(b.some(x => Math.abs(x.area - 160) < 6));
  const f = R.flood([{ t: s.t, b: m.bary(s.t, s.p)[0], c: m.bary(s.t, s.p)[1] }], get, v => v === 1 ? 1 : 0); assert.ok(Math.abs(areaOf(m, f) - areaOf(m, M)) < 1e-6);
  const g = R.borders(get, Array.from({ length: 12 }, (_, i) => i), 3, a => a === 1), ex = R.near(g, 2, (t, x, y, z) => R.colorAt(get, t, [x, y, z], 1) ? 0 : 1); assert.ok(areaOf(m, ex) > 100);
});
test('pulcino: chiuso, celle, crescita, ripara', () => {
  const p = demo(), m = new Mesh(p); assert.equal(m.openEdges, 0); assert.ok(m.volume() > 1000); console.log('tri', m.n, 'nonman', m.badEdges, 'parts', (m.part(), m.parts), m.min, m.max);
  const c = cells(m, 20); console.log('celle', new Set(c).size); assert.ok(new Set(c).size > 5 && new Set(c).size < 200); assert.ok(grow(m, [{ t: 0, v: 1 }]).filter(x => x === 1).length > m.n / 2);
  const r = repair(new Mesh(p.slice(9 * 5))); assert.equal(new Mesh(r.pos).openEdges, 0);
});
