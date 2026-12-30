import test from 'node:test'; import assert from 'node:assert/strict'; import { strToU8, zipSync } from 'fflate';
import { parse3MF } from '../src/io'; import { Mesh } from '../src/mesh'; import { Regions, blobs } from '../src/regions'; import { slice } from '../src/print'; import { demo } from '../src/demo'; import { N, over } from '../src/tree';
const cube = (id: number, s: number) => { const v = [0, 1, 2, 3, 4, 5, 6, 7].map(i => `<vertex x="${(i & 1) * s}" y="${(i >> 1 & 1) * s}" z="${(i >> 2) * s}"/>`).join(''), f = [[0, 2, 1], [1, 2, 3], [4, 5, 6], [5, 7, 6], [0, 1, 4], [1, 5, 4], [2, 6, 3], [3, 6, 7], [0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]].map(t => `<triangle v1="${t[0]}" v2="${t[1]}" v3="${t[2]}"/>`).join(''); return `<object id="${id}" type="model"><mesh><vertices>${v}</vertices><triangles>${f}</triangles></mesh></object>`; };
test('3MF con due piatti', () => {
  const model = `<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${cube(1, 10)}${cube(2, 20)}</resources><build><item objectid="1"/><item objectid="2" transform="1 0 0 0 1 0 0 0 1 300 0 0"/></build></model>`;
  const plate = (i: number) => `<plate><metadata key="plater_id" value="${i}"/><model_instance><metadata key="object_id" value="${i}"/><metadata key="instance_id" value="0"/></model_instance></plate>`;
  const z = zipSync({ '_rels/.rels': strToU8('<Relationships><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'), '3D/3dmodel.model': strToU8(model), 'Metadata/model_settings.config': strToU8(`<config><object id="1"/><object id="2"/>${plate(1)}${plate(2)}</config>`) });
  const r = parse3MF(z); assert.equal(r.plates!.length, 2); const h = r.plates!.map(p => new Mesh(p.load().pos)).map(m => m.max[2] - m.min[2]); assert.deepEqual(h, [10, 20]);
});
test('ogni strato è un anello chiuso', async () => {
  const m = new Mesh(demo()), r = (await slice(m, m.pos, () => 0, 1, .2, .42, () => { }, () => false))!;
  for (let l = 0; l < r.layers; l++) for (const q of r.loops[l]) { const a = q[0], b = q[q.length - 1]; assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 4, 'strato ' + l + ' spezzato'); }
});
test('le briciole vengono coperte', () => {
  const m = new Mesh(demo()), R = new Regions(m), h = m.ray([0, -90, 25], [0, 1, 0])!, at = (r: number) => R.stroke([{ a: h.p, b: h.p, r, n: h.n, ta: h.t, tb: h.t }]), big = at(6), hole = at(.12);
  const get = (t: number): N => { const a = big.get(t) ?? 0, b = hole.get(t); return b === undefined ? a : over(JSON.parse(JSON.stringify(b), (_, v) => v === 1 ? 255 : v), a); };
  assert.ok(blobs(R, get).length >= 3); const { fill, drop } = R.crumbs(big.keys(), get, 1, .16); assert.equal(drop.size, 0); assert.ok(fill.size > 0);
  assert.equal(blobs(R, t => over(fill.get(t) ?? 0, get(t))).length, 2);
});
