// The hero: thousands of points that assemble into shapes (the name first), scatter away from the
// pointer, and morph from one shape to the next. Runs in WebGL (Three.js). The real <h1> stays in the
// page for screen readers and search engines; the canvas is only decoration.
import * as THREE from "three";

const hero = document.getElementById("hero");
const canvas = document.getElementById("storm");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: "low-power" });
} catch (e) {
  hero.classList.add("no-gl");
  canvas.remove();
}

if (renderer) {
  hero.classList.add("has-particles");
  const FOV = 50, CAM_Z = 8;
  const small = () => innerWidth < 760;
  const N = small() ? 6500 : 15000;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
  camera.position.set(0, 0, CAM_Z);

  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), tgt = new Float32Array(N * 3);
  const bright = new Float32Array(N), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    seed[i] = Math.random();
    pos[i * 3] = (Math.random() - 0.5) * 14; pos[i * 3 + 1] = (Math.random() - 0.5) * 8; pos[i * 3 + 2] = (Math.random() - 0.5) * 4;
  }
  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3); posAttr.setUsage(THREE.DynamicDrawUsage);
  const brightAttr = new THREE.BufferAttribute(bright, 1); brightAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", posAttr);
  geometry.setAttribute("aBright", brightAttr);
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));

  const uniforms = { uSize: { value: 2 }, uTime: { value: 0 } };
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float aBright; attribute float aSeed; uniform float uSize; uniform float uTime; varying float vB; varying float vS;
      void main() {
        vB = aBright; vS = aSeed;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float twinkle = 0.85 + 0.15 * sin(uTime * 2.0 + aSeed * 40.0);
        gl_PointSize = uSize * (0.75 + 0.7 * aSeed) * (1.0 + aBright * 1.4) * twinkle * (8.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vB; varying float vS;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float a = pow(1.0 - d, 1.6);
        vec3 base = mix(vec3(0.28, 0.58, 1.0), vec3(0.62, 0.82, 1.0), vS);
        vec3 col = mix(base, vec3(1.0), clamp(vB, 0.0, 1.0));
        gl_FragColor = vec4(col, a * (0.7 + 0.3 * vB));
      }`,
  }));
  points.frustumCulled = false;
  scene.add(points);

  let W = 1, H = 1, worldW = 1, worldH = 1;
  function resize() {
    W = hero.clientWidth; H = hero.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    worldH = 2 * Math.tan((FOV * Math.PI) / 360) * CAM_Z; worldW = worldH * (W / H);
    uniforms.uSize.value = (small() ? 2.7 : 3.1) * dpr;
  }

  // --- turning a shape into target positions ---------------------------------------------------
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function sample(draw, yCenter) {
    const cw = 1100, ch = Math.max(300, Math.round(cw / (W / H)));
    const c = document.createElement("canvas"); c.width = cw; c.height = ch;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
    draw(g, cw, ch);
    const data = g.getImageData(0, 0, cw, ch).data, hits = [];
    for (let y = 0; y < ch; y += 2) for (let x = 0; x < cw; x += 2) if (data[(y * cw + x) * 4 + 3] > 128) hits.push(x, y);
    const count = hits.length / 2, order = shuffle(Array.from({ length: count }, (_, i) => i));
    const out = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const k = order[i % count] * 2;
      out[i * 3] = (hits[k] / cw - 0.5) * worldW + (Math.random() - 0.5) * 0.02;
      out[i * 3 + 1] = -(hits[k + 1] / ch - 0.5) * worldH + yCenter * worldH + (Math.random() - 0.5) * 0.02;
      out[i * 3 + 2] = (Math.random() - 0.5) * 0.25;
    }
    return out;
  }
  function textShape(lines, widthFrac, weight = 500) {
    return () => sample((g, cw, ch) => {
      const family = `${weight} 100px "Space Grotesk", system-ui, sans-serif`;
      g.font = family;
      const widest = Math.max(...lines.map((l) => g.measureText(l).width));
      const size = Math.min(100 * ((cw * widthFrac) / widest), ch * 0.34);
      g.font = family.replace("100px", `${size}px`);
      const lh = size * 1.05, top = ch / 2 - ((lines.length - 1) * lh) / 2;
      lines.forEach((l, i) => g.fillText(l, cw / 2, top + i * lh));
    }, yc());
  }
  function boltShape() {
    return sample((g, cw, ch) => {
      const s = Math.min(cw, ch) * 0.036;
      g.translate(cw / 2 - 8 * s, ch / 2 - 11 * s); g.scale(s, s);
      g.fill(new Path2D("M10.5 0 1 12.5h5.2L4.6 22 15 8.8H9.4z"));
    }, yc());
  }
  const wide = () => W / H > 0.95;
  // Shapes sit lower on wide screens; on a phone the text block fills the lower half, so they move up.
  const yc = () => (wide() ? 0.12 : 0.3);
  const t = (key) => (typeof STRINGS !== "undefined" && typeof lang !== "undefined" ? STRINGS[lang][key] : "");
  const shapes = [
    { make: () => textShape(wide() ? ["Zackary Ouirzane"] : ["Zackary", "Ouirzane"], wide() ? 0.78 : 0.74)(), hold: 10 },
    { make: () => textShape(wide() ? [t("heroFact1") || "Internship, spring 2027"] : (t("heroFact1") || "Internship, spring 2027").split(", "), wide() ? 0.62 : 0.8, 400)(), hold: 4.5 },
    { make: boltShape, hold: 3.5 },
  ];
  let cache = [], current = 0;
  const build = (i) => (cache[i] ||= shapes[i].make());
  function setShape(i, burst = 1.6) {
    current = i;
    const to = build(i);
    tgt.set(to);
    for (let k = 0; k < N; k++) {
      vel[k * 3] += (Math.random() - 0.5) * burst; vel[k * 3 + 1] += (Math.random() - 0.5) * burst; vel[k * 3 + 2] += (Math.random() - 0.5) * burst;
    }
    elapsed = 0;
  }

  // --- pointer ---------------------------------------------------------------------------------
  const ray = new THREE.Vector3();
  const pointer = { x: 0, y: 0, active: false };
  let shock = null;
  const toWorld = (e) => {
    const r = hero.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = -(((e.clientY - r.top) / r.height) * 2 - 1);
    ray.set(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
    const p = camera.position.clone().add(ray.multiplyScalar(-camera.position.z / ray.z));
    return { x: p.x, y: p.y };
  };
  hero.addEventListener("pointermove", (e) => { const p = toWorld(e); pointer.x = p.x; pointer.y = p.y; pointer.active = true; });
  hero.addEventListener("pointerleave", () => { pointer.active = false; });
  hero.addEventListener("pointerdown", (e) => { if (e.target.closest("a,button")) return; const p = toWorld(e); shock = { x: p.x, y: p.y, t: 0 }; });

  // --- the simulation ----------------------------------------------------------------------------
  let elapsed = 0, clock = 0, last = performance.now(), visible = true;
  const R = 1.35, R2 = R * R;
  function step(dt) {
    const spring = 16, damp = Math.exp(-5.2 * dt);
    let sx = 0, sy = 0, sr0 = 0, sr1 = 0;
    if (shock) { shock.t += dt; sx = shock.x; sy = shock.y; sr0 = shock.t * 9 - 0.6; sr1 = shock.t * 9 + 0.6; if (shock.t > 1.2) shock = null; }
    for (let i = 0, k = 0; i < N; i++, k += 3) {
      let vx = vel[k], vy = vel[k + 1], vz = vel[k + 2];
      const px = pos[k], py = pos[k + 1], pz = pos[k + 2];
      vx += (tgt[k] - px) * spring * dt; vy += (tgt[k + 1] - py) * spring * dt; vz += (tgt[k + 2] - pz) * spring * dt;
      if (pointer.active) {
        const dx = px - pointer.x, dy = py - pointer.y, d2 = dx * dx + dy * dy;
        if (d2 < R2) { const d = Math.sqrt(d2) + 0.0001, f = (1 - d / R) * 90 * dt; vx += (dx / d) * f; vy += (dy / d) * f; vz += (Math.random() - 0.5) * f * 0.6; }
      }
      if (shock) {
        const dx = px - sx, dy = py - sy, d = Math.sqrt(dx * dx + dy * dy) + 0.0001;
        if (d > sr0 && d < sr1) { const f = 38 * dt; vx += (dx / d) * f; vy += (dy / d) * f; }
      }
      vx *= damp; vy *= damp; vz *= damp;
      vel[k] = vx; vel[k + 1] = vy; vel[k + 2] = vz;
      pos[k] = px + vx * dt; pos[k + 1] = py + vy * dt; pos[k + 2] = pz + vz * dt;
      const sp = Math.sqrt(vx * vx + vy * vy);
      bright[i] += (Math.max(0.3, Math.min(1, sp * 0.22)) - bright[i]) * Math.min(1, dt * 8);
    }
    posAttr.needsUpdate = true; brightAttr.needsUpdate = true;
  }

  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    if (visible && !document.hidden) {
      clock += dt; elapsed += dt; uniforms.uTime.value = clock;
      if (elapsed > shapes[current].hold) setShape((current + 1) % shapes.length);
      step(dt);
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  }

  function rebuildAll() { cache = []; resize(); tgt.set(build(current)); }
  let resizeTimer = 0;
  addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { rebuildAll(); if (reduced) settle(); }, 150); });
  document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("[data-lang]")) setTimeout(() => { cache = []; setShape(current, 0.8); if (reduced) settle(); }, 60); });
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(hero);

  function settle() { pos.set(tgt); vel.fill(0); posAttr.needsUpdate = true; renderer.render(scene, camera); }

  resize();
  (async () => {
    try { await document.fonts.load('500 100px "Space Grotesk"'); await document.fonts.load('400 100px "Space Grotesk"'); } catch (e) {}
    setShape(0, 0);
    if (reduced) settle();
    else {
      // start as a loose cloud that pulls itself together
      for (let k = 0; k < N * 3; k += 3) { pos[k] = (Math.random() - 0.5) * worldW * 1.1; pos[k + 1] = (Math.random() - 0.5) * worldH * 1.1; pos[k + 2] = (Math.random() - 0.5) * 3; }
      requestAnimationFrame(frame);
    }
  })();
  window.__particles = { next: () => setShape((current + 1) % shapes.length), get shape() { return current; }, count: N };
}
