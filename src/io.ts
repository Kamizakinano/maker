import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { N, Mask, encode, decode, leaves, mapN, over, simp, child, ROOT, Tri2 } from './tree';
import { Mesh, P3 } from './mesh'; import { Doc, Store, bumpId } from './doc'; import { rgb, hex, lab } from './filaments';

export interface Loaded { name: string; pos: Float32Array; paint?: N[]; colors?: string[]; ext?: number; rgbAt?: (t: number, b: number, c: number) => number[]; plates?: { name: string; load: () => Loaded }[]; }

export function parseSTL(u: Uint8Array): Float32Array {
  const d = new DataView(u.buffer, u.byteOffset, u.byteLength), n = u.length > 84 ? d.getUint32(80, true) : 0;
  if (n && 84 + n * 50 <= u.length + 2) { const p = new Float32Array(n * 9); for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) p[i * 9 + k] = d.getFloat32(84 + i * 50 + 12 + k * 4, true); return p; }
  const out: number[] = []; for (const m of strFromU8(u).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) out.push(+m[1], +m[2], +m[3]); return new Float32Array(out);
}
export function parseOBJ(s: string, mtl = ''): Loaded {
  const V: number[][] = [], C: (number[] | null)[] = [], pos: number[] = [], col: number[][] = [], M = new Map<string, number[]>(); let cur = '', any = false;
  for (const l of mtl.split('\n')) { const w = l.trim().split(/\s+/); if (w[0] === 'newmtl') cur = w[1]; if (w[0] === 'Kd') M.set(cur, w.slice(1, 4).map(x => +x * 255)); }
  let mat: number[] | undefined; const fc: (number[] | null)[][] = [];
  for (const l of s.split('\n')) {
    const w = l.trim().split(/\s+/);
    if (w[0] === 'v') { V.push([+w[1], +w[2], +w[3]]); C.push(w.length >= 7 ? w.slice(4, 7).map(x => +x * 255) : null); if (w.length >= 7) any = true; }
    else if (w[0] === 'usemtl') { mat = M.get(w[1]); if (mat) any = true; }
    else if (w[0] === 'f') { const I = w.slice(1).map(x => { const i = parseInt(x); return i < 0 ? V.length + i : i - 1; }); for (let i = 1; i + 1 < I.length; i++) { const T = [I[0], I[i], I[i + 1]]; if (T.some(x => !V[x])) continue; T.forEach(x => pos.push(...V[x])); fc.push(T.map(x => C[x] || mat || null)); } }
  }
  const W = [200, 200, 200];
  return { name: '', pos: new Float32Array(pos), rgbAt: any ? (t, b, c) => { const f = fc[t], a = 1 - b - c; return [0, 1, 2].map(k => (f[0] || W)[k] * a + (f[1] || W)[k] * b + (f[2] || W)[k] * c); } : undefined };
}
async function parseGLB(buf: ArrayBuffer): Promise<Loaded> {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js'); const g: any = await new GLTFLoader().parseAsync(buf, ''); g.scene.updateMatrixWorld(true);
  const pos: number[] = [], S: { n: number; f: (t: number, b: number, c: number) => number[] }[] = []; let any = false; const sr = (v: number) => (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055) * 255;
  g.scene.traverse((o: any) => {
    if (!o.isMesh) return; const q = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld), P = q.attributes.position, uv = q.attributes.uv, vc = q.attributes.color, m = Array.isArray(o.material) ? o.material[0] : o.material;
    for (let i = 0; i < P.count; i++) pos.push(P.getX(i), -P.getZ(i), P.getY(i));
    let img: ImageData | null = null; const im = m.map?.image; if (im && uv) { const c = document.createElement('canvas'); c.width = Math.min(2048, im.width); c.height = Math.min(2048, im.height); const x = c.getContext('2d')!; x.drawImage(im, 0, 0, c.width, c.height); img = x.getImageData(0, 0, c.width, c.height); }
    if (img || vc || (m.color && m.color.getHex() !== 0xffffff)) any = true; const k = [m.color?.r ?? 1, m.color?.g ?? 1, m.color?.b ?? 1];
    S.push({ n: P.count / 3, f: (t, b, c) => { const a = 1 - b - c, i = t * 3; if (img) { const U = uv.getX(i) * a + uv.getX(i + 1) * b + uv.getX(i + 2) * c, W = uv.getY(i) * a + uv.getY(i + 1) * b + uv.getY(i + 2) * c, X = Math.min(img.width - 1, Math.floor((U - Math.floor(U)) * img.width)), Y = Math.min(img.height - 1, Math.floor((W - Math.floor(W)) * img.height)), o = (Y * img.width + X) * 4; return [img.data[o], img.data[o + 1], img.data[o + 2]]; } const v = vc ? [0, 1, 2].map(j => vc.getComponent(i, j) * a + vc.getComponent(i + 1, j) * b + vc.getComponent(i + 2, j) * c) : [1, 1, 1]; return v.map((x, j) => sr(x * k[j])); } });
  });
  const p = new Float32Array(pos); let mx = 0; for (const v of p) mx = Math.max(mx, Math.abs(v)); if (mx < 5) for (let i = 0; i < p.length; i++) p[i] *= mx < 1 ? 1000 * (mx < .02 ? 1 : mx > .4 ? .1 : 1) : 20; // GLB in metri o normalizzati
  return { name: '', pos: p, rgbAt: any ? (t, b, c) => { for (const s of S) { if (t < s.n) return s.f(t, b, c); t -= s.n; } return [200, 200, 200]; } : undefined };
}
const attrs = (s: string) => { const o: Record<string, string> = {}; for (const m of s.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) o[m[1]] = m[2]; return o; };
type Mat = number[]; const mul = (a: Mat, b: Mat): Mat => { const r: number[] = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) r.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j] + (i === 3 ? b[9 + j] : 0)); return r; };
const ID: Mat = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], mat = (s?: string): Mat => s ? s.trim().split(/\s+/).map(Number) : ID;
export function parse3MF(u: Uint8Array): Loaded {
  const Z = unzipSync(u), rd = (p: string) => { const k = Object.keys(Z).find(x => x.toLowerCase() === p.replace(/^\//, '').toLowerCase()); return k ? strFromU8(Z[k]) : ''; };
  const root = Object.keys(Z).find(k => /^3D\/[^/]+\.model$/i.test(k)) || Object.keys(Z).find(k => /\.model$/i.test(k)); if (!root) throw Error('Nel 3MF non c\'è un modello');
  type O = { v: number[]; f: number[]; pc: (string | undefined)[]; mc: (number[] | null)[]; comp: { path: string; id: string; m: Mat }[]; any: boolean }; const files = new Map<string, { obj: Map<string, O>; items: { id: string; path?: string; m: Mat }[]; unit: number }>();
  const file = (path: string) => {
    path = path.replace(/^\//, ''); let F = files.get(path); if (F) return F; F = { obj: new Map(), items: [], unit: 1 }; files.set(path, F); let o: O | null = null, def = ''; let defI = 0; const res = new Map<string, number[][]>(); let rg: number[][] | null = null;
    for (const m of rd(path).matchAll(/<([\w:]+)\b([^>]*)>/g)) {
      const tag = m[1].replace(/^\w+:/, ''); if (!/^(model|object|vertex|triangle|component|item|color|base|colorgroup|basematerials)$/.test(tag)) continue; const a = attrs(m[2]);
      if (tag === 'model') F.unit = ({ micron: .001, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 } as any)[a.unit] || 1;
      else if (tag === 'object') { o = { v: [], f: [], pc: [], mc: [], comp: [], any: false }; F.obj.set(a.id, o); def = a.pid || ''; defI = +a.pindex || 0; }
      else if (tag === 'vertex') o!.v.push(+a.x, +a.y, +a.z);
      else if (tag === 'triangle') { o!.f.push(+a.v1, +a.v2, +a.v3); const p = a.paint_color || a['slic3rpe:mmu_segmentation']; o!.pc.push(p); const c = res.get(a.pid || def)?.[+(a.p1 ?? defI)] || null; o!.mc.push(c); if (p || c) o!.any = true; }
      else if (tag === 'component') o!.comp.push({ path: a['p:path'] || path, id: a.objectid, m: mat(a.transform) });
      else if (tag === 'item') F.items.push({ id: a.objectid, path: a['p:path'], m: mat(a.transform) });
      else if (tag === 'colorgroup' || tag === 'basematerials') res.set(a.id, rg = []); else if (rg && (a.color || a.displaycolor)) rg.push(rgb((a.color || a.displaycolor).slice(0, 7)));
    }
    return F;
  };
  const R = file(root), cfg = rd('Metadata/model_settings.config'), ext = new Map<string, number>(), pext = new Map<string, number>(), plates: { name: string; ids: Set<string> }[] = [];
  { let ob = '', part = '', pl: any = null; for (const m of cfg.matchAll(/<(\/?)(object|part|plate|metadata|model_instance)\b([^>]*)>/g)) { const a = attrs(m[3]); if (m[2] === 'object') { ob = m[1] ? '' : a.id; part = ''; } else if (m[2] === 'part') part = m[1] ? '' : a.id; else if (m[2] === 'plate') { if (m[1]) pl = null; else plates.push(pl = { name: '', ids: new Set<string>() }); } else if (m[2] === 'metadata') { if (a.key === 'extruder') part ? pext.set(ob + '/' + part, +a.value) : ext.set(ob, +a.value); if (pl && a.key === 'plater_name') pl.name = a.value; if (pl && a.key === 'object_id') pl.ids.add(a.value); } } }
  let colors: string[] | undefined; try { colors = JSON.parse(rd('Metadata/project_settings.config')).filament_colour?.map((c: string) => c.slice(0, 7)); } catch { }
  if (!colors) { const m = rd('Metadata/Slic3r_PE.config').match(/^; (?:extruder|filament)_colour = (.+)$/m); if (m) colors = m[1].split(';').map(x => x.replace(/"/g, '').slice(0, 7)); }
  try { const k = JSON.parse(rd('Metadata/maker.json')); colors = k.colors; } catch { }
  const load = (items: typeof R.items): Loaded => {
    const pos: number[] = [], pc: N[] = [], mc: (number[] | null)[] = []; let anyP = false, anyM = false;
    const put = (path: string, id: string, m: Mat, e: number, top: string, depth: number) => {
      const o = file(path).obj.get(id); if (!o || depth > 12) return; const k = file(path).unit;
      const flip = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]) < 0;
      for (let i = 0; i < o.f.length; i += 3) {
        const P = [0, 1, 2].map(j => { const q = o.f[i + j] * 3, x = o.v[q], y = o.v[q + 1], z = o.v[q + 2]; return [0, 1, 2].map(c => (x * m[c] + y * m[3 + c] + z * m[6 + c] + m[9 + c]) * k); });
        let n: N = o.pc[i / 3] ? decode(o.pc[i / 3]!) : 0; if (flip) { P.reverse(); n = mirror(n); } P.forEach(q => pos.push(...q)); if (e > 1) n = mapN(n, v => v || e); if (n !== 0) anyP = true; pc.push(n); const c = o.mc[i / 3]; if (c) anyM = true; mc.push(c);
      }
      for (const c of o.comp) put(c.path, c.id, mul(c.m, m), pext.get(top + '/' + c.id) || e, top, depth + 1);
    };
    for (const it of items) put(it.path || root, it.id, it.m, ext.get(it.id) || 1, it.id, 0);
    return { name: '', pos: new Float32Array(pos), paint: anyP ? pc : undefined, colors, rgbAt: anyM && !anyP ? t => mc[t] || [200, 200, 200] : undefined };
  };
  const pl = plates.filter(p => p.ids.size); if (pl.length > 1) { const list = pl.map((p, i) => ({ name: p.name || `Piatto ${i + 1}`, load: () => load(R.items.filter(x => p.ids.has(x.id))) })); return { ...list[0].load(), plates: list }; }
  return load(R.items);
}
const LAB = [[0, 3, 5], [3, 1, 4], [4, 2, 5], [3, 4, 5]], MID = (a: number, b: number) => a + b === 1 ? 3 : a + b === 3 ? 4 : 5;
/** Riordina i vertici: il nuovo vertice i è il vecchio p[i]. */
export function perm(n: N, p: number[]): N {
  if (typeof n === 'number') return n; const m = [p[0], p[1], p[2], MID(p[0], p[1]), MID(p[1], p[2]), MID(p[2], p[0])];
  return LAB.map(l => { const w = l.map(x => m[x]), k = LAB.findIndex(o => w.every(x => o.includes(x))); return perm(n[k], w.map(x => LAB[k].indexOf(x))); });
}
const mirror = (n: N) => perm(n, [2, 1, 0]);

export async function loadFile(files: File[]): Promise<Loaded & { project?: any }> {
  const f = files.find(x => /\.(stl|obj|glb|3mf|maker|zip)$/i.test(x.name)) || files[0], u = new Uint8Array(await f.arrayBuffer()), e = f.name.split('.').pop()!.toLowerCase(), name = f.name.replace(/(\.maker)?\.\w+$/, '');
  let r: Loaded & { project?: any };
  if (e === 'stl') r = { name, pos: parseSTL(u) };
  else if (e === 'obj') { const m = files.find(x => /\.mtl$/i.test(x.name)); r = parseOBJ(strFromU8(u), m ? await m.text() : ''); }
  else if (e === 'glb') r = await parseGLB(u.buffer as ArrayBuffer);
  else if (e === '3mf') r = parse3MF(u);
  else if (e === 'maker' || e === 'zip') { const p = openProject(u); r = { name, pos: p.pos, project: p }; }
  else throw Error('Formato non riconosciuto: ' + e);
  r.name = name; for (let i = 0; i < r.pos.length; i++) if (!isFinite(r.pos[i])) r.pos[i] = 0; if (r.pos.length < 36) throw Error('Il file non contiene un modello 3D'); return r;
}
/** Riduce i colori di un modello a k colori (k-means in OKLab). */
export function quantize(m: Mesh, at: (t: number, b: number, c: number) => number[], k: number): string[] {
  const P: number[][] = [], C: string[] = [], step = Math.max(1, Math.floor(m.n / 6000)); for (let t = 0; t < m.n; t += step) { const h = hex(at(t, .33, .33)); C.push(h); P.push([...lab(h), m.area(t)]); }
  const cen = [P[0]]; while (cen.length < k) { let b = -1, bd = 1e-4; P.forEach(p => { const d = Math.min(...cen.map(c => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2)); if (d > bd) { bd = d; b = P.indexOf(p); } }); if (b < 0) break; cen.push(P[b]); }
  let ce = cen.map(c => c.slice()), own = new Array(P.length).fill(0); for (let it = 0; it < 12; it++) { const s = ce.map(() => [0, 0, 0, 0]); P.forEach((p, i) => { let b = 0, bd = 9; ce.forEach((c, j) => { const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (d < bd) { bd = d; b = j; } }); own[i] = b; for (let q = 0; q < 3; q++) s[b][q] += p[q] * p[3]; s[b][3] += p[3]; }); ce = ce.map((c, j) => s[j][3] ? [0, 1, 2].map(q => s[j][q] / s[j][3]) : c); }
  return ce.map((c, j) => { let b = '#c8c8c8', bd = 9; P.forEach((p, i) => { if (own[i] !== j) return; const d = Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]); if (d < bd) { bd = d; b = C[i]; } }); return b; });
}
export function paintFrom(m: Mesh, at: (t: number, b: number, c: number) => number[], cols: string[], res: number): Mask {
  const L = cols.map(lab), memo = new Map<string, number>(), id = (t: number, b: number, c: number) => { const h = hex(at(t, b, c)); let v = memo.get(h); if (v === undefined) { const l = lab(h); let bd = 9; v = 0; L.forEach((x, i) => { const d = Math.hypot(l[0] - x[0], l[1] - x[1], l[2] - x[2]); if (d < bd) { bd = d; v = i; } }); memo.set(h, v!); } return v! + 1; }, out: Mask = new Map();
  for (let t = 0; t < m.n; t++) { const E = Math.sqrt(m.area(t) * 2.3), rec = (k: Tri2, e: number): N => { const x = (k[0] + k[2] + k[4]) / 3, y = (k[1] + k[3] + k[5]) / 3, v = id(t, x, y); if (e <= res) return v; let same = e < res * 6; for (let i = 0; i < 3 && same; i++) same = id(t, x + (k[i * 2] - x) * .9, y + (k[i * 2 + 1] - y) * .9) === v; return same ? v : simp([0, 1, 2, 3].map(i => rec(child(k, i), e / 2))); }; out.set(t, rec(ROOT, E)); }
  return out;
}

// ---- Esportazione ----
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export type Target = { id: string; name: string; attr: string };
export const TARGETS: Target[] = [['bambu', 'Bambu Studio'], ['orca', 'OrcaSlicer'], ['prusa', 'PrusaSlicer'], ['creality', 'Creality Print'], ['anycubic', 'Anycubic Slicer Next'], ['elegoo', 'ElegooSlicer'], ['snap', 'Snapmaker Orca']].map(([id, name]) => ({ id, name, attr: id === 'prusa' ? 'slic3rpe:mmu_segmentation' : 'paint_color' }));
/** Posizioni ruotate e appoggiate sul piatto. */
export function placed(m: Mesh, q: number[], xy: number[], bed: number[]): Float32Array {
  const [x, y, z, w] = q, o = new Float32Array(m.pos.length), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < o.length; i += 3) { const a = m.pos[i], b = m.pos[i + 1], c = m.pos[i + 2], tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a); const r = [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx]; for (let k = 0; k < 3; k++) { o[i + k] = r[k]; if (r[k] < lo[k]) lo[k] = r[k]; if (r[k] > hi[k]) hi[k] = r[k]; } }
  const d = [bed[0] / 2 + xy[0] - (lo[0] + hi[0]) / 2, bed[1] / 2 + xy[1] - (lo[1] + hi[1]) / 2, -lo[2]]; for (let i = 0; i < o.length; i++) o[i] += d[i % 3]; return o;
}
export function export3MF(m: Mesh, get: (t: number) => N, doc: Doc, name: string, T: Target, bed: number[]): Uint8Array {
  const P = placed(m, doc.q, doc.xy, bed), slot = (v: number) => doc.pal[(v || doc.base) - 1]?.slot || 1, V: string[] = [], seen = new Map<number, number>(), F: string[] = [];
  for (let i = 0; i < m.n * 3; i++) { const v = m.vid[i]; if (!seen.has(v)) { seen.set(v, V.length); V.push(`<vertex x="${+P[i * 3].toFixed(5)}" y="${+P[i * 3 + 1].toFixed(5)}" z="${+P[i * 3 + 2].toFixed(5)}"/>`); } }
  for (let t = 0; t < m.n; t++) { const n = mapN(get(t), v => { const s = slot(v & 31); return s === 1 ? 0 : s; }), [a, b, c] = [0, 1, 2].map(i => seen.get(m.vid[t * 3 + i])); if (a === b || b === c || a === c) continue; F.push(`<triangle v1="${a}" v2="${b}" v3="${c}"${n === 0 ? '' : ` ${T.attr}="${encode(n)}"`}/>`); }
  const prusa = T.id === 'prusa', model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"${prusa ? ' xmlns:slic3rpe="http://schemas.slic3r.org/3mf/2017/06"' : ''}>\n<metadata name="Title">${esc(name)}</metadata>\n<metadata name="Application">Maker</metadata>\n${prusa ? '<metadata name="slic3rpe:Version3mf">1</metadata>\n<metadata name="slic3rpe:MmPaintingVersion">1</metadata>\n' : ''}<resources>\n<object id="1" type="model" name="${esc(name)}"><mesh><vertices>\n${V.join('\n')}\n</vertices><triangles>\n${F.join('\n')}\n</triangles></mesh></object>\n</resources>\n<build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0" printable="1"/></build>\n</model>`;
  const cols: string[] = []; doc.pal.forEach(f => cols[f.slot - 1] = f.hex); for (let i = 0; i < cols.length; i++) cols[i] ||= '#FFFFFF';
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="json" ContentType="application/json"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model': strToU8(model), 'Metadata/maker.json': strToU8(JSON.stringify({ colors: cols }))
  }, { level: 6 });
}
export function exportOBJ(m: Mesh, get: (t: number) => N, doc: Doc, name: string): Uint8Array {
  const P = placed(m, doc.q, doc.xy, [0, 0]), pm = Object.assign(Object.create(Mesh.prototype), { pos: P }) as Mesh, V: string[] = [], id = new Map<string, number>(), F = new Map<number, string[]>();
  const vi = (p: P3) => { const s = p.map(x => +x.toFixed(4)).join(' '); let i = id.get(s); if (!i) { V.push('v ' + s); id.set(s, i = V.length); } return i; };
  for (let t = 0; t < m.n; t++) leaves(get(t), (v, k) => { const c = (v & 31) || doc.base; (F.get(c) || F.set(c, []).get(c)!).push('f ' + pm.corners(t, k).map(vi).join(' ')); });
  return zipSync({ [name + '.obj']: strToU8(`mtllib ${name}.mtl\n${V.join('\n')}\n` + [...F].map(([c, f]) => `usemtl colore${c}\n${f.join('\n')}`).join('\n')), [name + '.mtl']: strToU8(doc.pal.map((f, i) => `newmtl colore${i + 1}\nKd ${rgb(f.hex).map(x => (x / 255).toFixed(4)).join(' ')}`).join('\n')) }, { level: 6 });
}

// ---- Progetto .maker (con la cronologia) ----
export function saveProject(m: Mesh, st: Store, name: string, versions: { name: string; at: number; doc: Doc }[], extra: any): Uint8Array {
  const ops = new Map<number, any>(), masks: any[] = [], mi = new Map<Mask, number>(), uop = new Map<any, number>(); const mk = (x: Mask | null) => { if (!x) return -1; let i = mi.get(x); if (i === undefined) { mi.set(x, i = masks.length); masks.push([...x].flat(1).length ? [...x.keys(), ...x.values()] : []); } return i; };
  const D = (d: Doc) => ({ ...d, sel: mk(d.sel), hidden: mk(d.hidden), saved: d.saved.map(s => ({ name: s.name, tris: mk(s.tris) })), notes: d.notes.map(s => ({ ...s, tris: mk(s.tris) })), layers: d.layers.map(l => ({ ...l, ops: l.ops.map(o => { let i = uop.get(o); if (i === undefined) { uop.set(o, i = uop.size); ops.set(i, { ...o, tris: mk(o.tris) }); } return i; }) })) });
  const J = { v: 1, name, extra, doc: D(st.doc), label: st.label, past: st.past.slice(-40).map(h => ({ label: h.label, doc: D(h.doc) })), versions: versions.map(v => ({ ...v, doc: D(v.doc) })), ops: [] as any[], masks }; J.ops = [...ops.values()];
  return zipSync({ 'mesh.bin': new Uint8Array(m.pos.buffer.slice(m.pos.byteOffset, m.pos.byteOffset + m.pos.byteLength)), 'project.json': strToU8(JSON.stringify(J)) }, { level: 4 });
}
export function openProject(u: Uint8Array) {
  const Z = unzipSync(u); if (!Z['project.json'] || !Z['mesh.bin']) throw Error('Non è un progetto Maker'); const J = JSON.parse(strFromU8(Z['project.json'])), pos = new Float32Array(Z['mesh.bin'].slice().buffer);
  const M: Mask[] = J.masks.map((a: any[]) => { const n = a.length / 2, r: Mask = new Map(); for (let i = 0; i < n; i++) r.set(a[i], a[i + n]); return r; }), O = J.ops.map((o: any) => { bumpId(o.id); return { ...o, tris: M[o.tris] }; });
  const D = (d: any): Doc => ({ ...d, sel: M[d.sel] || null, hidden: M[d.hidden] || null, saved: d.saved.map((s: any) => ({ name: s.name, tris: M[s.tris] })), notes: d.notes.map((s: any) => ({ ...s, tris: M[s.tris] })), guides: d.guides.map((g: any) => { bumpId(g.id); return g; }), layers: d.layers.map((l: any) => { bumpId(l.id); return { ...l, ops: l.ops.map((i: number) => O[i]) }; }) });
  return { pos, name: J.name as string, extra: J.extra, doc: D(J.doc), label: J.label, past: J.past.map((h: any) => ({ label: h.label, doc: D(h.doc) })), versions: J.versions.map((v: any) => ({ ...v, doc: D(v.doc) })) };
}
export { over };
