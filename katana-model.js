// A katana built from real 3D geometry (no downloaded model): a curved blade with a ridged cross-section
// and a pointed tip, a collar, a guard with spacers, and a handle with a crossing cord wrap.
// sampleKatana() scatters points over its surface, each with the surface normal at that point, so every
// particle can be lit like the solid object it belongs to.
import * as THREE from "three";

const BLADE_LEN = 7.0;

function bladeGeometry() {
  const segs = 220, pos = [];
  const sori = 0.3;
  const spineY = (t) => sori * t * t + 0.18;
  const width = (t) => (0.36 - 0.1 * t);
  const tip = (t) => (t < 0.9 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.9) / 0.1) ** 2)));
  // cross-section, measured down from the back of the blade: peaked back, flat sides, ridge line, sharp edge
  const ring = (t) => {
    const w = width(t) * tip(t), m = 0.07 * (1 - 0.45 * t) * Math.max(tip(t), 0.15), s = 0.085 * (1 - 0.45 * t) * Math.max(tip(t), 0.15);
    const x = t * BLADE_LEN, y0 = spineY(t);
    return [[x, y0, 0], [x, y0 - 0.08 * w, m / 2], [x, y0 - 0.3 * w, s / 2], [x, y0 - w, 0], [x, y0 - 0.3 * w, -s / 2], [x, y0 - 0.08 * w, -m / 2]];
  };
  const rings = [];
  for (let i = 0; i <= segs; i++) rings.push(ring(i / segs));
  const tri = (a, b, c, cy) => {
    // keep every face pointing outward from the blade's centre line
    const ab = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), ac = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const n = ab.cross(ac), my = (a[1] + b[1] + c[1]) / 3 - cy, mz = (a[2] + b[2] + c[2]) / 3;
    if (n.y * my + n.z * mz < 0) pos.push(...a, ...c, ...b); else pos.push(...a, ...b, ...c);
  };
  for (let i = 0; i < segs; i++) {
    const A = rings[i], B = rings[i + 1], t = (i + 0.5) / segs;
    const cy = spineY(t) - width(t) * tip(t) * 0.35;
    for (let j = 0; j < 6; j++) {
      const k = (j + 1) % 6;
      tri(A[j], B[j], B[k], cy); tri(A[j], B[k], A[k], cy);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

class Helix extends THREE.Curve {
  constructor(x0, len, r, turns, phase, dir) { super(); Object.assign(this, { x0, len, r, turns, phase, dir }); }
  getPoint(t, target = new THREE.Vector3()) {
    const a = this.dir * t * this.turns * Math.PI * 2 + this.phase;
    return target.set(this.x0 + t * this.len, Math.cos(a) * this.r * 1.08, Math.sin(a) * this.r * 0.84);
  }
}

// along the x axis, centred on x = 0
const alongX = (g) => g.rotateZ(-Math.PI / 2);

function parts() {
  const list = [];
  const add = (geo, shine, weight, m) => { if (m) geo.applyMatrix4(m); list.push({ geo, shine, weight }); };
  const at = (x, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));

  add(bladeGeometry(), 1.0, 1.7);
  // collar (habaki)
  add(new THREE.BoxGeometry(0.38, 0.4, 0.14, 2, 2, 2), 0.85, 1.4, at(0.14, 0.0));
  // spacers and guard (tsuba): a thick oval plate with a raised rim
  add(alongX(new THREE.CylinderGeometry(0.21, 0.21, 0.025, 48)), 0.6, 1.2, at(-0.06));
  add(alongX(new THREE.CylinderGeometry(0.44, 0.44, 0.07, 96, 1)), 0.55, 1.1, at(-0.13, 0, 0, 1, 1, 0.84));
  add(new THREE.TorusGeometry(0.44, 0.03, 12, 96).rotateY(Math.PI / 2), 0.7, 1.1, at(-0.13, 0, 0, 1, 1, 0.84));
  add(alongX(new THREE.CylinderGeometry(0.21, 0.21, 0.025, 48)), 0.6, 1.2, at(-0.2));
  // handle: collar, core, crossing cord, end cap
  add(alongX(new THREE.CylinderGeometry(0.17, 0.168, 0.14, 48)), 0.6, 1.1, at(-0.29, 0, 0, 1, 1.08, 0.84));
  add(alongX(new THREE.CylinderGeometry(0.15, 0.158, 2.3, 64, 8, true)), 0.25, 0.75, at(-1.51, 0, 0, 1, 1.08, 0.84));
  for (const [phase, dir] of [[0, 1], [Math.PI, -1]]) {
    add(new THREE.TubeGeometry(new Helix(-2.62, 2.24, 0.158, 8.5, phase, dir), 420, 0.042, 8), 0.2, 0.85);
  }
  add(alongX(new THREE.CylinderGeometry(0.165, 0.17, 0.12, 48)), 0.6, 1.1, at(-2.72, 0, 0, 1, 1.08, 0.84));
  add(new THREE.SphereGeometry(0.165, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(Math.PI / 2), 0.6, 1.1, at(-2.78, 0, 0, 0.45, 1.08, 0.84));
  return list;
}

// Returns targets (x, y, z), normals and shininess for `count` points, area-weighted, centred on the origin.
export function sampleKatana(count) {
  const tris = [], norms = [], shine = [], cum = [];
  let total = 0;
  for (const p of parts()) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    const P = g.attributes.position.array, N = g.attributes.normal.array;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < P.length; i += 9) {
      a.fromArray(P, i); b.fromArray(P, i + 3); c.fromArray(P, i + 6);
      const area = b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
      if (area < 1e-9) continue;
      total += area * p.weight;
      cum.push(total);
      tris.push(P.slice(i, i + 9)); norms.push(N.slice(i, i + 9)); shine.push(p.shine);
    }
  }
  const out = { pos: new Float32Array(count * 3), normal: new Float32Array(count * 3), shine: new Float32Array(count) };
  const minX = -2.86, maxX = BLADE_LEN, mid = (minX + maxX) / 2;
  for (let i = 0; i < count; i++) {
    const r = Math.random() * total;
    let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
    const T = tris[lo], Nn = norms[lo];
    let u = Math.random(), v = Math.random();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v;
    for (let k = 0; k < 3; k++) {
      out.pos[i * 3 + k] = T[k] * w + T[3 + k] * u + T[6 + k] * v;
      out.normal[i * 3 + k] = Nn[k] * w + Nn[3 + k] * u + Nn[6 + k] * v;
    }
    out.pos[i * 3] -= mid;
    const nx = out.normal[i * 3], ny = out.normal[i * 3 + 1], nz = out.normal[i * 3 + 2], l = Math.hypot(nx, ny, nz) || 1;
    out.normal[i * 3] = nx / l; out.normal[i * 3 + 1] = ny / l; out.normal[i * 3 + 2] = nz / l;
    out.shine[i] = shine[lo];
  }
  out.length = maxX - minX;
  return out;
}
