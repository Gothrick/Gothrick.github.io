// The room around the katana, in the spirit of a lab behind frosted glass: a cool blue-grey glass wall
// with soft reflections of light panels, a mottled concrete floor that steps up to a pedestal with
// engraved circles and lit edges, and fine dust floating in the air. Everything is drawn by shaders
// (no image files), in linear colour.
import * as THREE from "three";

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return v; }
`;

export const FLOOR_Y = -2.45;   // top of the pedestal: the reflective surface under the sword

export function buildRoom(mist) {
  const room = new THREE.Group();
  const mat = (frag, opts = {}) => new THREE.ShaderMaterial({
    uniforms: { uMist: { value: mist }, uTime: { value: 0 } }, side: THREE.DoubleSide, ...opts,
    vertexShader: `varying vec3 vW; varying vec3 vL; void main() { vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 uMist; uniform float uTime; varying vec3 vW; varying vec3 vL;
      ${NOISE}
      vec3 haze(vec3 c) { float d = length(vW - cameraPosition); return mix(c, uMist, smoothstep(16.0, 70.0, d) * 0.65); }
      ${frag}`,
  });

  // concrete: two scales of mottling, fine sand grain and small pores, lit from the ceiling
  const CONCRETE = `
    vec3 concrete(vec2 p, float tone) {
      float big = fbm(p * 0.22), mid = fbm(p * 1.9 + 4.0), fine = noise(p * 26.0);
      float n = big * 0.5 + mid * 0.35 + fine * 0.15;
      vec3 c = mix(vec3(0.09, 0.098, 0.11), vec3(0.3, 0.315, 0.335), smoothstep(0.2, 0.8, n)) * tone;
      // darker stains and lighter trowel patches
      c *= 1.0 - 0.28 * smoothstep(0.55, 0.75, fbm(p * 0.6 + 9.0));
      c *= 1.0 + 0.18 * smoothstep(0.6, 0.8, fbm(p * 1.1 - 3.0));
      // sand grain and small pores
      c *= 0.9 + 0.2 * hash(floor(p * 140.0));
      float pore = smoothstep(0.94, 0.995, hash(floor(p * 55.0)));
      c *= 1.0 - pore * 0.5;
      // the ceiling light pools in the middle of the room
      c *= mix(1.35, 0.6, smoothstep(0.0, 18.0, length(vW.xz)));
      // a glossy sheen toward grazing angles, picking up the pale glass
      vec3 V = normalize(cameraPosition - vW);
      float fres = pow(1.0 - max(V.y, 0.0), 4.0);
      return mix(c, uMist * 0.85, fres * 0.35);
    }`;

  // glass wall: cool gradient, a bright band near the floor, blurred reflected panels, vertical streaks
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 44, 128, 1, true), mat(`
    void main() {
      float a = atan(vW.x, vW.z), y = vW.y;
      vec3 c = mix(vec3(0.2, 0.225, 0.255), vec3(0.5, 0.54, 0.58), smoothstep(-3.0, 12.0, y));
      c += vec3(0.32, 0.34, 0.36) * exp(-pow((y + 1.2) / 1.6, 2.0));
      // reflections of light panels, soft as if seen through frosted glass
      vec2 g = vec2(a * 7.0, y * 0.42 + 0.3);
      vec2 cell = floor(g), f = fract(g);
      float on = step(0.5, hash(cell + 3.0));
      vec2 size = vec2(0.28 + 0.15 * hash(cell + 7.0), 0.22);
      vec2 d = abs(f - 0.5) - size;
      float panel = on * (1.0 - smoothstep(-0.12, 0.2, max(d.x, d.y)));
      c += vec3(0.05, 0.055, 0.06) * panel * smoothstep(-2.0, 2.0, y) * (1.0 - smoothstep(9.0, 16.0, y));
      // streaks running down the glass, and its own faint texture
      c *= 0.94 + 0.1 * noise(vec2(a * 120.0, y * 0.06)) + 0.03 * fbm(vec2(a * 18.0, y * 0.8));
      // darker toward the edges of the view
      c *= 1.0 - 0.3 * pow(abs(sin(a)), 2.0);
      gl_FragColor = vec4(haze(c), 1.0);
    }`));
  wall.position.y = 10;

  // floor of the room
  const floor = new THREE.Mesh(new THREE.CircleGeometry(24, 128).rotateX(-Math.PI / 2), mat(`
    ${CONCRETE}
    void main() { gl_FragColor = vec4(haze(concrete(vW.xz, 0.85)), 1.0); }`));
  floor.position.y = -3.05;

  // the wide platform, then the pedestal; their tops are slightly see-through so the reflection shows
  const top = (radius, y, engraved, order) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 160).rotateX(-Math.PI / 2), mat(`
      ${CONCRETE}
      void main() {
        float r = length(vL.xz);
        vec3 c = concrete(vW.xz + ${radius.toFixed(1)}, 1.0);
        ${engraved ? `
        for (int i = 0; i < 3; i++) {
          float rr = ${radius.toFixed(2)} * (0.42 + 0.22 * float(i));
          c *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.025, abs(r - rr)));
        }
        // soft shadow under the sword
        c *= 1.0 - 0.38 * exp(-pow(vL.x / 4.4, 2.0) - pow((vL.z - 0.1) / 0.75, 2.0));` : ""}
        // worn, lighter band along the edge
        c *= 1.0 + 0.1 * smoothstep(${(radius - 0.35).toFixed(2)}, ${radius.toFixed(2)}, r);
        gl_FragColor = vec4(haze(c), 0.84);
      }`, { transparent: true }));
    m.position.y = y; m.renderOrder = order;
    return m;
  };
  const side = (radius, y, h) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.05, h, 160, 1, true), mat(`
      ${CONCRETE}
      void main() { vec3 c = concrete(vec2(atan(vW.x, vW.z) * ${radius.toFixed(1)}, vW.y * 3.0), 0.7) * mix(0.55, 1.0, smoothstep(-0.5, 0.5, vL.y / ${h.toFixed(2)})); gl_FragColor = vec4(haze(c), 1.0); }`));
    m.position.y = y - h / 2;
    return m;
  };
  room.add(top(9.0, -2.75, false, 2), side(9.0, -2.75, 0.3), top(4.4, FLOOR_Y, true, 2), side(4.4, FLOOR_Y, 0.3));

  // lit edges: thin bright lines along the platform and pedestal rims, and the light strip in the ceiling
  const glow = (v) => new THREE.MeshBasicMaterial({ color: new THREE.Color(v * 0.96, v, v * 1.04) });
  for (const [r, y, w, v] of [[9.02, -2.75, 0.016, 1.25], [4.42, FLOOR_Y, 0.01, 0.85]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, w, 8, 200).rotateX(Math.PI / 2), glow(v));
    ring.position.y = y; room.add(ring);
  }
  const ceiling = new THREE.Mesh(new THREE.RingGeometry(7.5, 10.5, 160).rotateX(Math.PI / 2), mat(`
    void main() { float r = length(vL.xz); float k = 1.0 - abs(r - 9.0) / 1.5; gl_FragColor = vec4(vec3(0.55 + k * 0.9), 1.0); }`));
  ceiling.position.y = 12;
  room.add(wall, floor, ceiling);

  // fine dust hanging in the air, drifting slowly
  const n = 1400, d = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) { d.set([(Math.random() - 0.5) * 28, -2.5 + Math.random() * 11, -10 + Math.random() * 18], i * 3); s[i] = Math.random(); }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute("position", new THREE.BufferAttribute(d, 3));
  dg.setAttribute("aSeed", new THREE.BufferAttribute(s, 1));
  const dustMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSize: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aSeed; uniform float uTime, uSize; varying float vA;
      void main() {
        vec3 p = position + vec3(sin(uTime * 0.07 + aSeed * 40.0) * 0.6, sin(uTime * 0.11 + aSeed * 20.0) * 0.4, cos(uTime * 0.05 + aSeed * 30.0) * 0.6);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vA = (0.25 + 0.5 * aSeed) * (0.6 + 0.4 * sin(uTime * (0.5 + aSeed) + aSeed * 50.0));
        gl_PointSize = uSize * (0.6 + aSeed) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vA; void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vec3(0.9, 0.93, 0.96), vA * smoothstep(0.5, 0.1, d)); }`,
  });
  const dust = new THREE.Points(dg, dustMat);
  dust.frustumCulled = false;
  room.add(dust);

  const tick = (t) => { dustMat.uniforms.uTime.value = t; };
  return { room, tick, dustMat };
}
