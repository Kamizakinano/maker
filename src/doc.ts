import { P3 } from './mesh';
import { N, Mask, ERASE, over, zip } from './tree';

export interface Op { id: number; kind: string; label: string; tris: Mask; src?: any; }
export interface Layer { id: number; name: string; visible: boolean; locked: boolean; ops: Op[]; }
export interface Fil { name: string; hex: string; brand?: string; slot: number; }
export interface Guide { id: number; curve: boolean; closed: boolean; pts: { p: P3; n: P3; t: number; h?: P3; corner?: boolean }[]; cut: 0 | 1 | 2; dense: { p: P3; n: P3; t: number }[]; }
export interface Doc {
  layers: Layer[]; active: number; guides: Guide[]; sel: Mask | null; saved: { name: string; tris: Mask }[]; hidden: Mask | null;
  pal: Fil[]; base: number; flags: { p: P3; note: string }[]; views: { name: string; pos: P3; tgt: P3 }[];
  q: [number, number, number, number]; xy: [number, number]; pts: { p: P3; n: P3; t: number; c: number }[]; notes: { tris: Mask; p: P3; text: string }[];
}
let uid = 1; export const newId = () => uid++; export const bumpId = (n: number) => { uid = Math.max(uid, n + 1); };
export const emptyDoc = (): Doc => ({ layers: [{ id: newId(), name: 'Livello 1', visible: true, locked: false, ops: [] }], active: uid - 1, guides: [], sel: null, saved: [], hidden: null, pal: [], base: 1, flags: [], views: [], q: [0, 0, 0, 1], xy: [0, 0], pts: [], notes: [] });

interface RT { cache: N[]; idx: (Op[] | undefined)[]; }
/** Documento immutabile: annullare vuol dire tornare al documento di prima e ricomporre solo i triangoli diversi. */
export class Store {
  doc: Doc; past: { label: string; doc: Doc }[] = []; future: { label: string; doc: Doc }[] = []; label = 'Apertura';
  rt = new Map<number, RT>(); live: Mask | null = null; dirty = true;
  onChange: (tris: Set<number> | 'all') => void = () => { };
  constructor(public n: number, doc: Doc) { this.doc = doc; this.sync(null, doc); }
  private mk(): RT { return { cache: new Array(this.n).fill(0), idx: new Array(this.n) }; }
  private sync(old: Doc | null, doc: Doc): Set<number> {
    const D = new Set<number>(), oldL = new Map((old?.layers || []).map(l => [l.id, l]));
    for (const l of doc.layers) {
      const o = oldL.get(l.id); let r = this.rt.get(l.id); if (!r) this.rt.set(l.id, r = this.mk());
      const A = o ? o.ops : [], B = l.ops;
      if (A !== B) {
        let p = 0; while (p < A.length && p < B.length && A[p] === B[p]) p++;
        let s = 0; while (s < A.length - p && s < B.length - p && A[A.length - 1 - s] === B[B.length - 1 - s]) s++;
        const rem = A.slice(p, A.length - s), ad = B.slice(p, B.length - s), T = new Set<number>(); rem.forEach(x => x.tris.forEach((_, t) => T.add(t))); ad.forEach(x => x.tris.forEach((_, t) => T.add(t)));
        const R = new Set(rem), pos = new Map(B.map((x, i) => [x, i]));
        for (const t of T) {
          const li = (r.idx[t] || []).filter(x => !R.has(x)); for (const x of ad) if (x.tris.has(t)) li.push(x);
          if (s && ad.length) li.sort((x, y) => pos.get(x)! - pos.get(y)!);
          r.idx[t] = li.length ? li : undefined; let c: N = 0; for (const x of li) c = over(x.tris.get(t)!, c); r.cache[t] = c; D.add(t);
        }
      }
      if (!o || o.visible !== l.visible) r.cache.forEach((c, t) => { if (c !== 0) D.add(t); });
    }
    if (old) {
      const ids = new Set(doc.layers.map(l => l.id)); for (const l of old.layers) if (!ids.has(l.id)) { const r = this.rt.get(l.id); r?.cache.forEach((c, t) => { if (c !== 0) D.add(t); }); this.rt.delete(l.id); }
      if (old.layers.map(l => l.id).join() !== doc.layers.map(l => l.id).join()) for (const l of doc.layers) this.rt.get(l.id)!.cache.forEach((c, t) => { if (c !== 0) D.add(t); });
      for (const k of ['sel', 'hidden'] as const) if (old[k] !== doc[k]) { old[k]?.forEach((_, t) => D.add(t)); doc[k]?.forEach((_, t) => D.add(t)); }
    }
    return D;
  }
  commit(label: string, patch: Partial<Doc>) {
    const old = this.doc; this.past.push({ label: this.label, doc: old }); if (this.past.length > 150) this.past.shift(); this.future = []; this.label = label; this.doc = { ...old, ...patch };
    const D = this.sync(old, this.doc); if (this.live) { this.live.forEach((_, t) => D.add(t)); this.live = null; } this.dirty = true; this.onChange(D);
  }
  /** Cambia senza creare un passo di cronologia (es. livello attivo). */
  quiet(patch: Partial<Doc>) { const old = this.doc; this.doc = { ...old, ...patch }; this.onChange(this.sync(old, this.doc)); }
  private go(from: any[], to: any[]) { const x = from.pop(); if (!x) return false; to.push({ label: this.label, doc: this.doc }); const o = this.doc; this.doc = x.doc; this.label = x.label; const D = this.sync(o, this.doc); this.live?.forEach((_, t) => D.add(t)); this.live = null; this.dirty = true; this.onChange(D); return true; }
  undo() { return this.go(this.past, this.future); }
  redo() { return this.go(this.future, this.past); }
  layer() { return this.doc.layers.find(l => l.id === this.doc.active) || this.doc.layers[this.doc.layers.length - 1]; }
  comp(t: number, live = true): N {
    let c: N = 0; for (const l of this.doc.layers) { if (!l.visible) continue; let x = this.rt.get(l.id)!.cache[t]; if (live && this.live && l.id === this.doc.active) { const m = this.live.get(t); if (m !== undefined) x = over(m, x); } if (x !== 0) c = c === 0 ? x : over(x, c); } return c;
  }
  base = (t: number) => this.comp(t, false);
  setLive(m: Mask | null, ch?: Iterable<number>) { const D = new Set(ch || m?.keys() || []); if (!ch) this.live?.forEach((_, t) => D.add(t)); this.live = m; this.onChange(D); }
  addOp(kind: string, label: string, tris: Mask, src?: any) { const L = this.layer(), op: Op = { id: newId(), kind, label, tris, src }; this.commit(label, { layers: this.doc.layers.map(l => l === L ? { ...l, ops: [...l.ops, op] } : l) }); return op; }
  setOps(label: string, f: (ops: Op[], l: Layer) => Op[]) { this.commit(label, { layers: this.doc.layers.map(l => { const o = f(l.ops, l); return o === l.ops ? l : { ...l, ops: o }; }) }); }
  /** Cosa va disegnato: colore + bit di selezione (32) e nascosto (64). */
  shown(t: number, sel = true): N { let c = this.comp(t); const s = sel && this.doc.sel?.get(t), h = this.doc.hidden?.get(t); if (s) c = zip(c, s, (a, b) => b ? a | 32 : a); if (h) c = zip(c, h, (a, b) => b ? a | 64 : a); return c; }
}
export { ERASE };
