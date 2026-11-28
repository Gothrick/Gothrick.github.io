// The hero: a katana lying across the screen, made of thousands of particles. They gather into the
// sword when the page loads, scatter away from the pointer and spring back. A light glint runs along
// the blade now and then. One shape only: it never morphs into anything else.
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
  const N = small() ? 9000 : 22000;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
  camera.position.set(0, 0, CAM_Z);

  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), tgt = new Float32Array(N * 3);
  const color = new Float32Array(N * 3), metal = new Float32Array(N), motion = new Float32Array(N), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) seed[i] = Math.random();

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3); posAttr.setUsage(THREE.DynamicDrawUsage);
  const motionAttr = new THREE.BufferAttribute(motion, 1); motionAttr.setUsage(THREE.DynamicDrawUsage);
  const colorAttr = new THREE.BufferAttribute(color, 3);
  const metalAttr = new THREE.BufferAttribute(metal, 1);
  geometry.setAttribute("position", posAttr);
  geometry.setAttribute("aColor", colorAttr);
  geometry.setAttribute("aMetal", metalAttr);
  geometry.setAttribute("aMotion", motionAttr);
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));

  const uniforms = { uSize: { value: 2 }, uGlint: { value: -99 } };
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      attribute vec3 aColor; attribute float aMetal; attribute float aMotion; attribute float aSeed;
      uniform float uSize; uniform float uGlint;
      varying vec3 vColor; varying float vAlpha;
      void main() {
        float glint = aMetal * exp(-pow((position.x - uGlint) / 0.45, 2.0));
        vColor = mix(aColor, vec3(1.0), glint * 0.85);
        vAlpha = 0.92 - aMotion * 0.35;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uSize * (0.8 + 0.5 * aSeed) * (1.0 + glint * 0.6 + aMotion * 0.5) * (8.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vColor; varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        gl_FragColor = vec4(vColor, vAlpha * smoothstep(1.0, 0.55, d));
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
    uniforms.uSize.value = (small() ? 2.0 : 2.2) * dpr;
  }

  // --- the katana, drawn on a hidden canvas; every particle takes a point and its colour from it ---
  function drawKatana(g, cw, ch) {
    const len = 1000, s = (cw * (small() ? 0.94 : 0.84)) / len;
    g.save();
    g.translate((cw - len * s) / 2, ch / 2);
    g.scale(s, s);
    g.lineJoin = "round";

    // handle (tsuka): dark wrap with light diamond windows, end cap, gold ornament
    g.fillStyle = "#17191d";
    g.beginPath(); g.roundRect(8, -15, 244, 30, 9); g.fill();
    g.fillStyle = "#e6e0d2";
    for (let x = 30; x < 240; x += 21) {
      g.beginPath(); g.moveTo(x, -8); g.lineTo(x + 7, 0); g.lineTo(x, 8); g.lineTo(x - 7, 0); g.closePath(); g.fill();
    }
    g.fillStyle = "#2c2f35"; g.beginPath(); g.roundRect(0, -16, 16, 32, 6); g.fill();
    g.fillStyle = "#b38e4d"; g.beginPath(); g.ellipse(128, 0, 13, 4, 0, 0, Math.PI * 2); g.fill();

    // guard (tsuba) and collar (habaki)
    g.fillStyle = "#24272d"; g.beginPath(); g.ellipse(262, 0, 10, 36, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#454a53"; g.lineWidth = 2; g.beginPath(); g.ellipse(262, 0, 6, 28, 0, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#b38e4d"; g.beginPath(); g.roundRect(272, -16, 28, 31, 3); g.fill();

    // blade: curved upward toward the tip, edge at the bottom
    const x0 = 300, x1 = 1000, sori = 30;
    const c = (t) => -sori * t * t;
    const w = (t) => 27 - 6 * t;
    const X = (t) => x0 + (x1 - x0) * t;
    const spine = (t) => c(t) - w(t) / 2;
    const edge = (t) => c(t) + w(t) / 2;
    const tipT = 0.92;
    const outline = () => {
      g.beginPath(); g.moveTo(X(0), spine(0));
      for (let t = 0; t <= 1.0001; t += 0.01) g.lineTo(X(t), spine(t) + (t > 0.97 ? (t - 0.97) * 120 : 0));
      g.quadraticCurveTo(X(0.985), edge(0.985), X(tipT), edge(tipT));
      for (let t = tipT; t >= 0; t -= 0.01) g.lineTo(X(t), edge(t));
      g.closePath();
    };
    outline(); g.fillStyle = "#8d949d"; g.fill();
    // tempered edge (hamon): lighter steel between a wavy line and the edge
    g.save(); outline(); g.clip();
    g.beginPath(); g.moveTo(X(0), edge(0) + 4);
    for (let t = 0; t <= tipT; t += 0.005) {
      const wave = Math.sin(t * 58) * 2.2 + Math.sin(t * 23) * 1.6;
      g.lineTo(X(t), edge(t) - w(t) * 0.36 + wave);
    }
    g.lineTo(X(1), edge(1) + 6); g.lineTo(X(0), edge(0) + 6); g.closePath();
    g.fillStyle = "#cfd5dc"; g.fill();
    g.restore();
    // ridge line and back of the blade
    g.strokeStyle = "#646b75"; g.lineWidth = 1.6; g.beginPath();
    for (let t = 0; t <= tipT; t += 0.01) { const y = c(t) - w(t) * 0.12; t === 0 ? g.moveTo(X(t), y) : g.lineTo(X(t), y); }
    g.stroke();
    g.strokeStyle = "#4f555e"; g.lineWidth = 2.2; g.beginPath();
    for (let t = 0; t <= 1.0001; t += 0.01) { const y = spine(t) + 1; t === 0 ? g.moveTo(X(t), y) : g.lineTo(X(t), y); }
    g.stroke();
    g.restore();
  }

  function sample() {
    const cw = 1400, ch = Math.max(260, Math.round(cw / (W / H)));
    const c = document.createElement("canvas"); c.width = cw; c.height = ch;
    const g = c.getContext("2d", { willReadFrequently: true });
    drawKatana(g, cw, ch);
    const data = g.getImageData(0, 0, cw, ch).data, hits = [];
    for (let y = 0; y < ch; y += 1) for (let x = 0; x < cw; x += 1) {
      const k = (y * cw + x) * 4;
      if (data[k + 3] > 140) hits.push(x, y, data[k], data[k + 1], data[k + 2]);
    }
    const count = hits.length / 5;
    const yShift = (W / H > 0.95 ? 0.1 : 0.22) * worldH;
    for (let i = 0; i < N; i++) {
      const k = ((Math.random() * count) | 0) * 5;
      tgt[i * 3] = (hits[k] / cw - 0.5) * worldW;
      tgt[i * 3 + 1] = -(hits[k + 1] / ch - 0.5) * worldH + yShift;
      tgt[i * 3 + 2] = (Math.random() - 0.5) * 0.12;
      const r = hits[k + 2] / 255, gg = hits[k + 3] / 255, b = hits[k + 4] / 255;
      color[i * 3] = r; color[i * 3 + 1] = gg; color[i * 3 + 2] = b;
      const lum = (r + gg + b) / 3, spread = Math.max(r, gg, b) - Math.min(r, gg, b);
      metal[i] = lum > 0.38 && spread < 0.09 ? 1 : 0;
    }
    colorAttr.needsUpdate = true; metalAttr.needsUpdate = true;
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
  let clock = 0, last = performance.now(), visible = true, glintAt = 2.2;
  const R = 1.1, R2 = R * R;
  function step(dt) {
    const spring = 18, damp = Math.exp(-5.6 * dt);
    let sx = 0, sy = 0, s0 = 0, s1 = 0;
    if (shock) { shock.t += dt; sx = shock.x; sy = shock.y; s0 = shock.t * 9 - 0.5; s1 = shock.t * 9 + 0.5; if (shock.t > 1.4) shock = null; }
    for (let i = 0, k = 0; i < N; i++, k += 3) {
      let vx = vel[k], vy = vel[k + 1], vz = vel[k + 2];
      const px = pos[k], py = pos[k + 1], pz = pos[k + 2];
      vx += (tgt[k] - px) * spring * dt; vy += (tgt[k + 1] - py) * spring * dt; vz += (tgt[k + 2] - pz) * spring * dt;
      if (pointer.active) {
        const dx = px - pointer.x, dy = py - pointer.y, d2 = dx * dx + dy * dy;
        if (d2 < R2) { const d = Math.sqrt(d2) + 0.0001, f = (1 - d / R) * 80 * dt; vx += (dx / d) * f; vy += (dy / d) * f; vz += (Math.random() - 0.5) * f * 0.5; }
      }
      if (shock) {
        const dx = px - sx, dy = py - sy, d = Math.sqrt(dx * dx + dy * dy) + 0.0001;
        if (d > s0 && d < s1) { const f = 32 * dt; vx += (dx / d) * f; vy += (dy / d) * f; }
      }
      vx *= damp; vy *= damp; vz *= damp;
      vel[k] = vx; vel[k + 1] = vy; vel[k + 2] = vz;
      pos[k] = px + vx * dt; pos[k + 1] = py + vy * dt; pos[k + 2] = pz + vz * dt;
      const sp = Math.sqrt(vx * vx + vy * vy);
      motion[i] += (Math.min(1, sp * 0.25) - motion[i]) * Math.min(1, dt * 8);
    }
    posAttr.needsUpdate = true; motionAttr.needsUpdate = true;
  }

  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    if (visible && !document.hidden) {
      clock += dt;
      // a glint sweeps from the guard to the tip, every seven seconds or so
      const since = clock - glintAt;
      uniforms.uGlint.value = since >= 0 && since < 1.4 ? -worldW * 0.25 + (since / 1.4) * worldW * 0.78 : -99;
      if (since > 7) glintAt = clock + Math.random() * 2;
      step(dt);
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  }

  function settle() { pos.set(tgt); vel.fill(0); motion.fill(0); posAttr.needsUpdate = true; motionAttr.needsUpdate = true; renderer.render(scene, camera); }
  let resizeTimer = 0;
  addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { resize(); sample(); if (reduced) settle(); }, 150); });
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(hero);

  resize();
  sample();
  if (reduced) settle();
  else {
    // start as loose dust drifting around the frame, then pull together into the sword
    for (let k = 0; k < N * 3; k += 3) {
      pos[k] = (Math.random() - 0.5) * worldW * 1.15; pos[k + 1] = (Math.random() - 0.5) * worldH * 1.1; pos[k + 2] = (Math.random() - 0.5) * 3;
    }
    requestAnimationFrame(frame);
  }
  window.__katana = { count: N, glint: () => { glintAt = clock; } };
}
