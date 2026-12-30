import * as T from 'three'; import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Mesh, P3, Hit } from './mesh'; import { N, Mask, countLeaves, leaves } from './tree'; import { Slice } from './print';

const V = (p: P3) => new T.Vector3(...p);
export class View {
  R: T.WebGLRenderer; scene = new T.Scene(); cam = new T.PerspectiveCamera(35, 1, .5, 5000); ctl: OrbitControls; g = new T.Group(); over = new T.Group(); world = new T.Group(); bed = new T.Group(); print = new T.Group();
  m!: Mesh; shown: (t: number) => N = () => 0; cell: Uint32Array | null = null; mat: T.MeshStandardMaterial; mat2: T.MeshStandardMaterial; U: Record<string, { value: any }>;
  base?: T.Mesh; pool?: T.Mesh; bs!: Uint8Array; slot = new Map<number, { o: number; c: number; n: number }>(); used = 0; cap = 0; leaves = 0;
  clip = new T.Plane(new T.Vector3(0, 0, -1), 1e9); clipOn = false; layerClip = new T.Plane(new T.Vector3(0, 0, -1), 1e9); compare = false; mode: 'paint' | 'print' = 'paint'; need = true; onCam = () => { }; busy = false; private light: T.DirectionalLight;
  constructor(public el: HTMLElement) {
    this.R = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false }); this.R.setPixelRatio(Math.min(2, devicePixelRatio)); this.R.localClippingEnabled = true; el.prepend(this.R.domElement);
    this.cam.up.set(0, 0, 1); this.ctl = new OrbitControls(this.cam, this.R.domElement); this.ctl.enableDamping = false; this.ctl.zoomToCursor = true; this.ctl.mouseButtons = { LEFT: T.MOUSE.ROTATE, MIDDLE: T.MOUSE.ROTATE, RIGHT: T.MOUSE.PAN }; this.ctl.addEventListener('change', () => { this.need = true; this.onCam(); });
    this.U = { pal: { value: Array.from({ length: 33 }, () => new T.Color('#ccc')) }, uMode: { value: 0 }, uWire: { value: 0 }, uLay: { value: 0 }, uSel: { value: new T.Color('#1e88ff') }, uT: { value: 0 }, uShal: { value: 0 }, uUp: { value: new T.Vector3(0, 0, 1) }, uZ0: { value: 0 }, uGrey: { value: 0 }, uCrease: { value: 0 } };
    const mk = () => { const m = new T.MeshStandardMaterial({ roughness: .72, metalness: 0, flatShading: true, side: T.DoubleSide }); m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 st; flat varying vec4 vSt; varying vec3 vB; varying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvSt=st; int k=gl_VertexID%3; vB=vec3(k==0,k==1,k==2); vW=(modelMatrix*vec4(position,1.)).xyz; if(mod(floor(st.x/64.),2.)>.5) gl_Position=vec4(2.,2.,2.,1.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nflat varying vec4 vSt; varying vec3 vB; varying vec3 vW; uniform vec3 pal[33]; uniform float uMode,uWire,uLay,uT,uShal,uGrey; uniform vec3 uSel;\nvec3 hue(float h){return .32+.5*clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.);}')
        .replace('#include <color_fragment>', `int ci=int(mod(vSt.x,32.)+.5); diffuseColor.rgb=pal[ci]; vec3 gn=normalize(cross(dFdx(vW),dFdy(vW)));
        if(uShal>.5&&abs(gn.z)<.6) discard; if(uGrey>.5) diffuseColor.rgb=vec3(.42);
        if(uMode>.5){ float id=vSt.y+vSt.z*256.; vec3 c=hue(fract(id*.618034))*(.75+.4*fract(id*.37)); diffuseColor.rgb=uMode>1.5||ci==0?c:diffuseColor.rgb; }
        if(uLay>0.){ float f=fract(vW.z/uLay); diffuseColor.rgb*=mix(1.,.62+.45*sin(3.14159*f),clamp(1.-fwidth(vW.z/uLay)*1.2,0.,1.)*(1.-abs(gn.z)*.6)); }
        if(mod(floor(vSt.x/32.),2.)>.5){ float s=step(.5,fract((gl_FragCoord.x+gl_FragCoord.y)/14.+uT)); diffuseColor.rgb=mix(diffuseColor.rgb,uSel,.28+.42*s); }
        if(uWire>.5){ vec3 d=fwidth(vB); vec3 a=smoothstep(vec3(0.),d*1.1,vB); diffuseColor.rgb=mix(diffuseColor.rgb*.35,diffuseColor.rgb,min(min(a.x,a.y),a.z)); }`);
    }; return m; };
    this.mat = mk(); this.mat2 = mk();
    const h = new T.HemisphereLight(0xffffff, 0x8d8a86, 1.75); this.light = new T.DirectionalLight(0xffffff, 2.1); this.scene.add(h, this.light, this.light.target, this.world); h.position.set(0, 0, 1); this.world.add(this.g, this.bed, this.print); this.g.add(this.over);
    new ResizeObserver(() => this.size()).observe(el); const loop = (t: number) => { requestAnimationFrame(loop); if (this.U.uT.value !== null && this.anim) { this.U.uT.value = t / 900 % 1; this.need = true; } if (this.need) { this.need = false; this.draw(); } }; requestAnimationFrame(loop);
  }
  anim = false;
  size() { const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1; this.R.setSize(w, h); this.need = true; }
  bg(c: string) { this.scene.background = new T.Color(c); this.need = true; }
  draw() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1, d = new T.Vector3(-.5, .75, .6).applyQuaternion(this.cam.quaternion); this.light.position.copy(this.ctl.target).add(d.multiplyScalar(500)); this.light.target.position.copy(this.ctl.target); this.light.target.updateMatrixWorld();
    const one = (print: boolean, x: number, ww: number) => { this.U.uShal.value = print ? 1 : 0; const cl = [...(this.clipOn ? [this.clip] : []), ...(print ? [this.layerClip] : [])]; if ((this.mat.clippingPlanes?.length || 0) !== cl.length) { this.mat.clippingPlanes = cl; this.mat.needsUpdate = true; } else this.mat.clippingPlanes = cl; this.print.visible = print; this.over.visible = !print || !this.compare; this.cam.aspect = ww / h; this.cam.updateProjectionMatrix(); this.R.setViewport(x, 0, ww, h); this.R.setScissor(x, 0, ww, h); this.R.setScissorTest(true); this.R.render(this.scene, this.cam); };
    if (this.mode === 'print' && this.compare) { one(false, 0, w / 2); one(true, w / 2, w / 2); } else one(this.mode === 'print', 0, w);
  }
  setMesh(m: Mesh) {
    this.m = m; for (const x of [this.base, this.pool]) if (x) { this.g.remove(x); x.geometry.dispose(); } this.pool = undefined; this.slot.clear(); this.used = 0; this.cap = 0;
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(m.pos, 3)); this.bs = new Uint8Array(m.n * 12); g.setAttribute('st', new T.BufferAttribute(this.bs, 4)); g.boundingSphere = new T.Sphere(new T.Vector3(...m.min).add(V(m.max)).multiplyScalar(.5), m.diag);
    this.base = new T.Mesh(g, this.mat); this.g.add(this.base); this.leaves = m.n; this.update('all');
  }
  update(ts: Set<number> | 'all') {
    if (!this.base) return; const it = ts === 'all' ? Array.from({ length: this.m.n }, (_, i) => i) : ts; let lo = Infinity, hi = -1;
    for (const t of it) {
      const n = this.shown(t), c = this.cell ? this.cell[t] : 0, s = this.slot.get(t);
      if (typeof n === 'number') { for (let i = 0; i < 3; i++) this.bs.set([n, c & 255, c >> 8 & 255, 0], t * 12 + i * 4); if (s) { this.wipe(s); this.slot.delete(t); this.leaves -= s.n - 1; } }
      else { for (let i = 0; i < 3; i++) this.bs[t * 12 + i * 4] = 64; this.put(t, n, c, s); }
      if (t < lo) lo = t; if (t > hi) hi = t;
    }
    if (hi >= 0) { const a = this.base.geometry.attributes.st as T.BufferAttribute; if (a.updateRanges.length > 60) { a.clearUpdateRanges(); lo = 0; hi = this.m.n - 1; } a.addUpdateRange(lo * 12, (hi - lo + 1) * 12); a.needsUpdate = true; } this.need = true;
  }
  private wipe(s: { o: number; c: number }) { const a = this.pool!.geometry.attributes.st as T.BufferAttribute; for (let i = s.o * 3; i < (s.o + s.c) * 3; i++) (a.array as Uint8Array)[i * 4] = 64; a.addUpdateRange(s.o * 12, s.c * 12); a.needsUpdate = true; }
  private put(t: number, n: N, c: number, s?: { o: number; c: number; n: number }) {
    const k = countLeaves(n); this.leaves += k - (s ? s.n : 1);
    if (!s || s.c < k) { if (s) this.wipe(s); const c2 = Math.ceil(k * 1.4) + 6; if (this.used + c2 > this.cap) this.grow(Math.max(this.cap * 2, this.used + c2, 20000)); s = { o: this.used, c: c2, n: k }; this.used += c2; this.slot.set(t, s); } s.n = k;
    const g = this.pool!.geometry, P = g.attributes.position as T.BufferAttribute, S = g.attributes.st as T.BufferAttribute, p = P.array as Float32Array, q = S.array as Uint8Array; let i = s.o * 3;
    leaves(n, (v, kk) => { for (const x of this.m.corners(t, kk)) { p[i * 3] = x[0]; p[i * 3 + 1] = x[1]; p[i * 3 + 2] = x[2]; q[i * 4] = v; q[i * 4 + 1] = c & 255; q[i * 4 + 2] = c >> 8 & 255; i++; } }); for (; i < (s.o + s.c) * 3; i++) q[i * 4] = 64;
    if (P.updateRanges.length > 200) { P.clearUpdateRanges(); S.clearUpdateRanges(); P.addUpdateRange(0, this.used * 9); S.addUpdateRange(0, this.used * 12); } P.addUpdateRange(s.o * 9, s.c * 9); S.addUpdateRange(s.o * 12, s.c * 12); P.needsUpdate = S.needsUpdate = true; g.setDrawRange(0, this.used * 3);
  }
  private grow(cap: number) {
    const old = this.pool, p = new Float32Array(cap * 9), q = new Uint8Array(cap * 12).fill(64); if (old) { p.set(old.geometry.attributes.position.array); q.set(old.geometry.attributes.st.array); this.g.remove(old); old.geometry.dispose(); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('st', new T.BufferAttribute(q, 4)); this.pool = new T.Mesh(g, this.mat); this.pool.frustumCulled = false; this.g.add(this.pool); this.cap = cap;
  }
  place(q: number[], xy: number[]) { this.g.quaternion.set(q[0], q[1], q[2], q[3]); this.g.position.set(0, 0, 0); this.g.updateMatrixWorld(true); const lo = new T.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), v = new T.Vector3(), p = this.m.pos; for (let i = 0; i < p.length; i += 3) { v.set(p[i], p[i + 1], p[i + 2]).applyQuaternion(this.g.quaternion); lo.min(v); hi.max(v); } this.g.position.set(xy[0] - (lo.x + hi.x) / 2, xy[1] - (lo.y + hi.y) / 2, -lo.z); this.g.updateMatrixWorld(true); this.need = true; return { size: hi.sub(lo).toArray() as P3 }; }
  toW(p: P3): P3 { return V(p).applyMatrix4(this.g.matrixWorld).toArray() as P3; }
  toL(p: P3): P3 { return this.g.worldToLocal(V(p)).toArray() as P3; }
  dirL(d: P3): P3 { return V(d).applyQuaternion(this.g.quaternion.clone().invert()).toArray() as P3; }
  dirW(d: P3): P3 { return V(d).applyQuaternion(this.g.quaternion).toArray() as P3; }
  rayAt(x: number, y: number): { o: P3; d: P3 } { const r = new T.Raycaster(), w = this.el.clientWidth, h = this.el.clientHeight; let X = x, ww = w; if (this.compare && this.mode === 'print') { ww = w / 2; X = x % ww; } this.cam.aspect = ww / h; this.cam.updateProjectionMatrix(); r.setFromCamera(new T.Vector2(X / ww * 2 - 1, 1 - y / h * 2), this.cam); return { o: this.toL(r.ray.origin.toArray() as P3), d: this.dirL(r.ray.direction.toArray() as P3) }; }
  pick(x: number, y: number, ok?: (h: Hit) => boolean): Hit | null { const r = this.rayAt(x, y); const f = this.clipOn || ok ? (h: Hit) => (!this.clipOn || this.clip.distanceToPoint(V(this.toW(h.p))) >= 0) && (!ok || ok(h)) : undefined; return this.m.ray(r.o, r.d, 0, f); }
  screen(p: P3): [number, number, number] { const v = V(this.toW(p)).project(this.cam); return [(v.x + 1) / 2 * this.el.clientWidth, (1 - v.y) / 2 * this.el.clientHeight, v.z]; }
  mmPx(p: P3) { return this.cam.position.distanceTo(V(this.toW(p))) * 2 * Math.tan(this.cam.fov * Math.PI / 360) / this.el.clientHeight; }
  fit(dir?: P3, box?: { min: P3; max: P3 }) {
    const b = box || this.m, a = V(b.min), z = V(b.max), c = V(this.toW(a.clone().add(z).multiplyScalar(.5).toArray() as P3)), r = Math.max(a.distanceTo(z) / 2, 2), asp = this.el.clientWidth / this.el.clientHeight, D = r / Math.sin(this.cam.fov * Math.PI / 360) / Math.min(1, asp) * (box ? 1.1 : .92);
    const d = dir ? V(dir).normalize() : this.cam.position.clone().sub(this.ctl.target).normalize(); if (Math.abs(d.z) > .999) d.y -= .002 * Math.sign(d.z); this.ctl.target.copy(c); this.cam.position.copy(c).addScaledVector(d.normalize(), D); this.cam.near = Math.max(.05, r / 200); this.cam.far = D + r * 60; this.ctl.update(); this.need = true;
  }
  // ---- Disegni sopra il modello ----
  layers = new Map<string, T.Object3D>();
  set(key: string, o: T.Object3D | null, world = false) { const x = this.layers.get(key); if (x) { x.removeFromParent(); x.traverse((y: any) => { y.geometry?.dispose?.(); y.material?.dispose?.(); }); this.layers.delete(key); } if (o) { this.layers.set(key, o); (world ? this.world : this.over).add(o); } this.need = true; }
  fill(M: Mask, color: string, op = .55) { const P: number[] = []; M.forEach((n, t) => leaves(n, (v, k) => { if (v) for (const p of this.m.corners(t, k)) P.push(...p); })); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); const o = new T.Mesh(g, new T.MeshBasicMaterial({ color, transparent: true, opacity: op, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, clippingPlanes: this.clipOn ? [this.clip] : [] })); o.renderOrder = 3; return o; }
  line(P: P3[], color: string, closed = false, see = true) { const g = new T.Group(), b = new T.BufferGeometry().setFromPoints((closed && P.length ? [...P, P[0]] : P).map(V)); const a = new T.Line(b, new T.LineBasicMaterial({ color, depthFunc: T.LessEqualDepth })); a.renderOrder = 6; g.add(a); if (see) { const c = new T.Line(b, new T.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: .4 })); c.renderOrder = 6; g.add(c); } return g; }
  tube(P: P3[], color: string, px = 1.6) { if (P.length < 2) return this.line(P, color); const r = this.mmPx(P[0]) * px, pos: number[] = []; const up = new T.Vector3(), d = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3(); for (let i = 0; i < P.length - 1; i++) { const p = V(P[i]), q = V(P[i + 1]); d.copy(q).sub(p); if (d.lengthSq() < 1e-10) continue; d.normalize(); up.set(Math.abs(d.z) < .9 ? 0 : 1, 0, Math.abs(d.z) < .9 ? 1 : 0); a.crossVectors(d, up).normalize(); b.crossVectors(d, a); for (let k = 0; k < 4; k++) { const c = (j: number, o: T.Vector3) => o.clone().addScaledVector(a, Math.cos(j * Math.PI / 2) * r).addScaledVector(b, Math.sin(j * Math.PI / 2) * r).toArray(); pos.push(...c(k, p), ...c(k + 1, p), ...c(k, q), ...c(k + 1, p), ...c(k + 1, q), ...c(k, q)); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); const m = new T.Mesh(g, new T.MeshBasicMaterial({ color, side: T.DoubleSide })); m.renderOrder = 5; return m; }
  dots(P: P3[], color: string, px = 9) { const g = new T.BufferGeometry().setFromPoints(P.map(V)); const o = new T.Points(g, new T.PointsMaterial({ color, size: px * this.R.getPixelRatio(), sizeAttenuation: false, depthTest: false, transparent: true })); o.renderOrder = 8; return o; }
  ring(p: P3, n: P3, r: number, color: string) { const P: P3[] = [], N3 = V(n), u = new T.Vector3(...(Math.abs(n[2]) < .9 ? [0, 0, 1] : [1, 0, 0]) as P3).cross(N3).normalize(), v = N3.clone().cross(u); for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2; P.push(V(p).addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).addScaledVector(N3, r * .02).toArray() as P3); } return this.line(P, color); }
  creases(deg: number, a: string, b: string) { const A: P3[] = [], B: P3[] = [], m = this.m; for (let i = 0; i < m.n * 3; i++) { if (m.nb[i] < i && m.nb[i] >= 0) continue; const g = m.ang[i]; if (Math.abs(g) < deg) continue; (g > 0 ? A : B).push(m.v((i / 3) | 0, i % 3), m.v((i / 3) | 0, (i % 3 + 1) % 3)); } const o = new T.Group(); for (const [P, c] of [[A, a], [B, b]] as [P3[], string][]) o.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(P.map(V)), new T.LineBasicMaterial({ color: c, polygonOffset: true }))); return o; }
  quad(p: P3, n: P3, s: number, color: string) { const m = new T.Mesh(new T.PlaneGeometry(s, s), new T.MeshBasicMaterial({ color, transparent: true, opacity: .16, side: T.DoubleSide, depthWrite: false })); m.position.set(...p); m.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), V(n).normalize()); const e = new T.LineSegments(new T.EdgesGeometry(m.geometry), new T.LineBasicMaterial({ color })); m.add(e); return m; }
  poly(P: P3[], n: P3, color: string) { const N3 = V(n), u = new T.Vector3(...(Math.abs(n[2]) < .9 ? [0, 0, 1] : [1, 0, 0]) as P3).cross(N3).normalize(), v = N3.clone().cross(u), c = P.reduce((s, p) => s.add(V(p)), new T.Vector3()).divideScalar(P.length), Q = P.map(p => { const d = V(p).sub(c); return { p, a: Math.atan2(d.dot(v), d.dot(u)) }; }).sort((a, b) => a.a - b.a), pos: number[] = [], C = c.clone().addScaledVector(N3, .05).toArray(); Q.forEach((q, i) => pos.push(...C, ...V(q.p).addScaledVector(N3, .05).toArray(), ...V(Q[(i + 1) % Q.length].p).addScaledVector(N3, .05).toArray())); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); return new T.Mesh(g, new T.MeshBasicMaterial({ color, transparent: true, opacity: .5, side: T.DoubleSide, depthWrite: false })); }
  setBed(w: number, d: number, line: string, on: boolean) { this.bed.clear(); this.need = true; if (!on) return; const P: T.Vector3[] = []; for (let x = -w / 2; x <= w / 2 + .01; x += 10) P.push(new T.Vector3(x, -d / 2, 0), new T.Vector3(x, d / 2, 0)); for (let y = -d / 2; y <= d / 2 + .01; y += 10) P.push(new T.Vector3(-w / 2, y, 0), new T.Vector3(w / 2, y, 0)); const l = new T.LineSegments(new T.BufferGeometry().setFromPoints(P), new T.LineBasicMaterial({ color: line, transparent: true, opacity: .45 })); l.position.z = -.05; this.bed.add(l); }
  // ---- Stampa ----
  walls?: T.Mesh;
  setSlice(s: Slice | null) {
    this.print.clear(); this.walls = undefined; this.need = true; if (!s) return; const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0], 3)); const b = new T.InstancedInterleavedBuffer(s.data, 7); g.setAttribute('seg', new T.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('inf', new T.InterleavedBufferAttribute(b, 3, 4)); g.instanceCount = s.count;
    const m = new T.ShaderMaterial({ uniforms: { pal: this.U.pal, h: { value: s.h }, uGrey: this.U.uGrey, L: { value: new T.Vector3() } }, side: T.DoubleSide, vertexShader: 'attribute vec4 seg; attribute vec3 inf; uniform float h; flat varying vec2 vI; varying float vV; flat varying vec3 vN; varying vec3 vP; void main(){ vec2 d=seg.zw-seg.xy; vN=normalize(vec3(d.y,-d.x,0.)); vec3 p=vec3(mix(seg.xy,seg.zw,position.x),inf.x+h*position.y); vV=position.y; vI=inf.yz; vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }', fragmentShader: 'uniform vec3 pal[33]; uniform float uGrey; flat varying vec2 vI; varying float vV; flat varying vec3 vN; varying vec3 vP; void main(){ vec3 c=pal[int(vI.x+.5)]; if(uGrey>.5) c=vI.y>.5?vec3(.9,.06,.1):vec3(.42); float f=clamp(fwidth(vV)*1.1,0.,1.); vec3 n=normalize(vN+vec3(0.,0.,(vV-.5)*2.2*(1.-f))); vec3 v=normalize(cameraPosition-vP); vec3 l=normalize(v+vec3(0.,0.,.7)); float k=.42+.62*max(0.,abs(dot(n,l))); k*=mix(.72+.28*sin(3.14159*vV),.88,f); gl_FragColor=vec4(c*k,1.); #include <colorspace_fragment>\n}'.replace('#include', '\n#include') });
    this.walls = new T.Mesh(g, m); this.walls.frustumCulled = false; this.print.add(this.walls);
  }
  setLayer(s: Slice, k: number) {
    (this.walls!.geometry as T.InstancedBufferGeometry).instanceCount = s.start[k]; this.layerClip.constant = k >= s.layers ? 1e9 : k * s.h; const c = this.print.getObjectByName('cap'); if (c) { this.print.remove(c); (c as T.Mesh).geometry.dispose(); }
    if (k < s.layers && k > 0) { // tappo pieno sull'ultimo strato visibile
      const area = (p: number[][]) => p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0) / 2, inP = (x: number[], p: number[][]) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > x[1] !== p[j][1] > x[1] && x[0] < (p[j][0] - p[i][0]) * (x[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
      const L = s.loops[k - 1].filter(p => p.length > 2).map(p => ({ p, a: area(p) })), sg = L.length ? Math.sign(L.reduce((x, y) => Math.abs(y.a) > Math.abs(x.a) ? y : x).a) : 1, O = L.filter(x => Math.sign(x.a) === sg).sort((a, b) => Math.abs(a.a) - Math.abs(b.a)), pos: number[] = [];
      const H = new Map(O.map(o => [o, [] as number[][][]])); L.filter(x => Math.sign(x.a) !== sg).forEach(x => { const o = O.find(o => Math.abs(o.a) > Math.abs(x.a) && inP(x.p[0], o.p)); if (o) H.get(o)!.push(x.p); });
      for (const o of O) { const c2 = (p: number[][]) => p.map(q => new T.Vector2(q[0], q[1])), a = c2(o.p), hs = H.get(o)!.map(c2), all = [...a, ...hs.flat()]; for (const f of T.ShapeUtils.triangulateShape(a, hs)) for (const i of f) pos.push(all[i].x, all[i].y, k * s.h); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); const m = new T.Mesh(g, new T.MeshBasicMaterial({ color: '#8f8b86', side: T.DoubleSide })); m.name = 'cap'; this.print.add(m);
    } this.need = true;
  }
  async shot(dir: P3, w = 900, h = 800): Promise<{ c: HTMLCanvasElement; proj: (p: P3) => [number, number]; seen: (p: P3, n: P3) => boolean }> {
    const old = { p: this.cam.position.clone(), t: this.ctl.target.clone(), a: this.cam.aspect }; this.cam.aspect = w / h; const el = this.el, cw = el.clientWidth, ch = el.clientHeight; const pr = this.R.getPixelRatio(); this.R.setPixelRatio(1); this.R.setSize(w, h, false); this.fit(dir); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld(true); this.over.visible = false; this.R.setScissorTest(false); this.R.setViewport(0, 0, w, h); this.R.render(this.scene, this.cam); const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(this.R.domElement, 0, 0); const cam = this.cam.clone(), o = this.toL(cam.position.toArray() as P3); this.over.visible = true;
    this.cam.position.copy(old.p); this.ctl.target.copy(old.t); this.ctl.update(); this.R.setPixelRatio(pr); this.R.setSize(cw, ch); this.need = true;
    return { c, proj: p => { const v = V(this.toW(p)).project(cam); return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; }, seen: (p, n) => { const d: P3 = [p[0] - o[0], p[1] - o[1], p[2] - o[2]], L = Math.hypot(...d); if (d[0] * n[0] + d[1] * n[1] + d[2] * n[2] > 0) return false; const h = this.m.ray(o, d); return !!h && h.d > L - this.m.diag * .01; } };
  }
}
