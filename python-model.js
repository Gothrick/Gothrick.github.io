// The Python logo as a solid 3D object: the two interlocking snakes, extruded with rounded (bevelled)
// edges so light runs along them. sampleLogo() scatters points over its surface, each with the surface
// normal at that point, so every particle can be lit like the polished object it belongs to.
import * as THREE from "three";

// One snake, traced from the logo's outline (110-unit artboard, y pointing down), with its eye cut out.
function snakeShape() {
  const P = (x, y) => [x - 55.4, -(y - 55.3)];
  const s = new THREE.Shape();
  const m = (x, y) => s.moveTo(...P(x, y));
  const l = (x, y) => s.lineTo(...P(x, y));
  const c = (a, b, d, e, f, g) => s.bezierCurveTo(...P(a, b), ...P(d, e), ...P(f, g));
  m(54.9, 0);
  c(50.3, 0, 46.0, 0.4, 42.2, 1.1);
  c(30.9, 3.1, 28.9, 7.3, 28.9, 15.0);
  l(28.9, 25.1); l(55.3, 25.1); l(55.3, 28.5); l(19.0, 28.5);
  c(11.3, 28.5, 4.6, 33.1, 2.5, 41.9);
  c(0.1, 52.0, 0.0, 58.3, 2.5, 68.8);
  c(4.4, 76.6, 8.8, 82.2, 16.5, 82.2);
  l(25.6, 82.2); l(25.6, 70.1);
  c(25.6, 61.3, 33.2, 53.6, 42.2, 53.6);
  l(68.6, 53.6);
  c(76.0, 53.6, 81.9, 47.5, 81.9, 40.1);
  l(81.9, 15.0);
  c(81.9, 7.8, 75.8, 2.4, 68.6, 1.2);
  c(64.0, 0.4, 59.3, 0.0, 54.9, 0.0);
  const eye = new THREE.Path();
  const [ex, ey] = P(40.2, 13.6);
  eye.absarc(ex, ey, 5.0, 0, Math.PI * 2, true);
  s.holes.push(eye);
  return s;
}

function logoGeometries() {
  const geo = new THREE.ExtrudeGeometry(snakeShape(), {
    depth: 9, curveSegments: 64, bevelEnabled: true, bevelThickness: 3.2, bevelSize: 2.4, bevelSegments: 10,
  });
  geo.translate(0, 0, -4.5);
  const other = geo.clone().rotateZ(Math.PI);   // the second snake is the first turned half a circle
  const k = 4.6 / 110;                            // about 4.6 scene units across
  return [geo.scale(k, k, k), other.scale(k, k, k)];
}

// Returns targets (x, y, z), normals and shininess for `count` points, spread evenly by surface area.
export function sampleLogo(count) {
  const tris = [], norms = [], cum = [];
  let total = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const g0 of logoGeometries()) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    g.computeVertexNormals();
    const P = g.attributes.position.array, N = g.attributes.normal.array;
    for (let i = 0; i < P.length; i += 9) {
      a.fromArray(P, i); b.fromArray(P, i + 3); c.fromArray(P, i + 6);
      const area = b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
      if (area < 1e-10) continue;
      total += area; cum.push(total);
      tris.push(P.slice(i, i + 9)); norms.push(N.slice(i, i + 9));
    }
  }
  const out = { pos: new Float32Array(count * 3), normal: new Float32Array(count * 3), shine: new Float32Array(count).fill(1), size: 4.8 };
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
    const nx = out.normal[i * 3], ny = out.normal[i * 3 + 1], nz = out.normal[i * 3 + 2], l = Math.hypot(nx, ny, nz) || 1;
    out.normal[i * 3] = nx / l; out.normal[i * 3 + 1] = ny / l; out.normal[i * 3 + 2] = nz / l;
  }
  return out;
}
