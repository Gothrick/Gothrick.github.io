// The hero: a katana made of tens of thousands of grey particles, floating over a lit platform.
// Where the cursor passes, the particles blow off as pale dust, drift, and slowly settle back into
// the sword. One shape only. Runs in WebGL (Three.js); the page works without it.
import * as THREE from "three";

const hero = document.getElementById("hero");
const canvas = document.getElementById("storm");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: "high-performance" });
} catch (e) {
  hero.classList.add("no-gl");
  canvas.remove();
}

if (renderer) {
  hero.classList.add("has-particles");
  const FOV = 40, CAM_Z = 10;
  const small = () => innerWidth < 760;
  const N = small() ? 22000 : 60000;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
  camera.position.set(0, 0.35, CAM_Z);
  camera.lookAt(0, 0, 0);

  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), tgt = new Float32Array(N * 3);
  const shade = new Float32Array(N), disp = new Float32Array(N), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) seed[i] = Math.random();

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3); posAttr.setUsage(THREE.DynamicDrawUsage);
  const dispAttr = new THREE.BufferAttribute(disp, 1); dispAttr.setUsage(THREE.DynamicDrawUsage);
  const shadeAttr = new THREE.BufferAttribute(shade, 1);
  geometry.setAttribute("position", posAttr);
  geometry.setAttribute("aShade", shadeAttr);
  geometry.setAttribute("aDisp", dispAttr);
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));

  const uniforms = { uSize: { value: 2 } };
  const sword = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      attribute float aShade; attribute float aDisp; attribute float aSeed;
      uniform float uSize;
      varying float vTone; varying float vAlpha;
      void main() {
        // solid particles are grey steel and lacquer; loose ones turn into pale dust
        vTone = mix(aShade, 0.93, smoothstep(0.0, 0.9, aDisp));
        vAlpha = mix(0.95, 0.55, smoothstep(0.0, 1.5, aDisp));
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uSize * (0.7 + 0.6 * aSeed) * (1.0 + aDisp * 0.4) * (10.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vTone; varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        gl_FragColor = vec4(vec3(vTone), vAlpha * smoothstep(1.0, 0.4, d));
      }`,
  }));
  sword.frustumCulled = false;
  scene.add(sword);

  let W = 1, H = 1, worldW = 1, worldH = 1;
  function resize() {
    W = hero.clientWidth; H = hero.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    worldH = 2 * Math.tan((FOV * Math.PI) / 360) * CAM_Z; worldW = worldH * (W / H);
    uniforms.uSize.value = (small() ? 2.2 : 2.0) * dpr;
  }

  // --- the katana, drawn flat on a hidden canvas in greys; particles take points and tones from it.
  // The green channel carries how thick that part is, so the sword gets real depth in 3D.
  function drawKatana(g) {
    g.lineJoin = "round";
    const fill = (tone, thick) => `rgb(${tone},${thick},0)`;
    // handle: dark wrap, lighter diamond windows, end cap
    g.fillStyle = fill(46, 200); g.beginPath(); g.roundRect(8, -15, 244, 30, 9); g.fill();
    g.fillStyle = fill(150, 210);
    for (let x = 30; x < 240; x += 21) { g.beginPath(); g.moveTo(x, -8); g.lineTo(x + 7, 0); g.lineTo(x, 8); g.lineTo(x - 7, 0); g.closePath(); g.fill(); }
    g.fillStyle = fill(70, 220); g.beginPath(); g.roundRect(0, -16, 16, 32, 6); g.fill();
    // guard and collar
    g.fillStyle = fill(58, 120); g.beginPath(); g.ellipse(262, 0, 10, 37, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = fill(175, 150); g.beginPath(); g.roundRect(272, -16, 28, 31, 3); g.fill();
    // blade: curves up toward the tip, edge at the bottom
    const x0 = 300, x1 = 1000, sori = 30, tipT = 0.92;
    const c = (t) => -sori * t * t, w = (t) => 27 - 6 * t, X = (t) => x0 + (x1 - x0) * t;
    const spine = (t) => c(t) - w(t) / 2, edge = (t) => c(t) + w(t) / 2;
    const outline = () => {
      g.beginPath(); g.moveTo(X(0), spine(0));
      for (let t = 0; t <= 1.0001; t += 0.01) g.lineTo(X(t), spine(t) + (t > 0.97 ? (t - 0.97) * 120 : 0));
      g.quadraticCurveTo(X(0.985), edge(0.985), X(tipT), edge(tipT));
      for (let t = tipT; t >= 0; t -= 0.01) g.lineTo(X(t), edge(t));
      g.closePath();
    };
    outline(); g.fillStyle = fill(120, 60); g.fill();
    g.save(); outline(); g.clip();
    g.beginPath(); g.moveTo(X(0), edge(0) + 4);
    for (let t = 0; t <= tipT; t += 0.005) g.lineTo(X(t), edge(t) - w(t) * 0.38 + Math.sin(t * 58) * 2.2 + Math.sin(t * 23) * 1.6);
    g.lineTo(X(1), edge(1) + 6); g.lineTo(X(0), edge(0) + 6); g.closePath();
    g.fillStyle = fill(196, 25); g.fill();
    g.restore();
    g.strokeStyle = fill(92, 70); g.lineWidth = 2.4; g.beginPath();
    for (let t = 0; t <= 1.0001; t += 0.01) { const y = spine(t) + 1.2; t === 0 ? g.moveTo(X(t), y) : g.lineTo(X(t), y); }
    g.stroke();
  }

  function sample() {
    const cw = 2000, ch = 200, len = 1000, sc = cw / len;
    const c = document.createElement("canvas"); c.width = cw; c.height = ch;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.translate(0, ch * 0.55); g.scale(sc, sc); drawKatana(g);
    const data = g.getImageData(0, 0, cw, ch).data, hits = [];
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const k = (y * cw + x) * 4;
      if (data[k + 3] > 160) hits.push(x, y, data[k], data[k + 1]);
    }
    const count = hits.length / 4;
    const span = Math.min(worldW * (small() ? 0.92 : 0.8), 13);
    const unit = span / cw;
    const lift = small() ? 0.55 : 0.25;
    for (let i = 0; i < N; i++) {
      const k = ((Math.random() * count) | 0) * 4;
      const thick = (hits[k + 3] / 255) * 0.34 * (span / 10);
      const zf = Math.random() * 2 - 1;
      // round the handle and guard, keep the blade flat
      tgt[i * 3] = (hits[k] - cw / 2) * unit;
      tgt[i * 3 + 1] = -(hits[k + 1] - ch * 0.55) * unit + lift;
      tgt[i * 3 + 2] = zf * thick * Math.sqrt(1 - Math.min(1, Math.abs(zf) * 0.2));
      const tone = hits[k + 2] / 255;
      // light from above and in front: the top and the near face are brighter
      const vy = (ch * 0.55 - hits[k + 1]) / 30;
      shade[i] = Math.min(0.97, tone * (0.82 + 0.12 * vy + 0.1 * zf) + (Math.random() - 0.5) * 0.05);
    }
    shadeAttr.needsUpdate = true;
  }

  // --- pointer: find where the cursor sits on the sword's plane, in the sword's own space ----------
  const raycaster = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const ndc = new THREE.Vector2(), hit = new THREE.Vector3();
  const pointer = { x: 0, y: 0, px: 0, py: 0, active: false, speed: 0 };
  hero.addEventListener("pointermove", (e) => {
    const r = hero.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectPlane(plane, hit)) return;
    sword.worldToLocal(hit);
    pointer.px = pointer.active ? pointer.x : hit.x; pointer.py = pointer.active ? pointer.y : hit.y;
    pointer.x = hit.x; pointer.y = hit.y; pointer.active = true;
  });
  hero.addEventListener("pointerleave", () => { pointer.active = false; });

  // --- the simulation ------------------------------------------------------------------------------
  let clock = 0, last = performance.now(), visible = true;
  const R = small() ? 0.75 : 0.62, R2 = R * R;
  function step(dt) {
    const damp = Math.exp(-1.6 * dt);
    let mvx = 0, mvy = 0;
    if (pointer.active) { mvx = (pointer.x - pointer.px) / Math.max(dt, 0.008); mvy = (pointer.y - pointer.py) / Math.max(dt, 0.008); pointer.px = pointer.x; pointer.py = pointer.y; }
    const mlen = Math.min(6, Math.hypot(mvx, mvy));
    for (let i = 0, k = 0; i < N; i++, k += 3) {
      let vx = vel[k], vy = vel[k + 1], vz = vel[k + 2];
      const px = pos[k], py = pos[k + 1], pz = pos[k + 2];
      const ox = tgt[k] - px, oy = tgt[k + 1] - py, oz = tgt[k + 2] - pz;
      const off = Math.sqrt(ox * ox + oy * oy + oz * oz);
      // loose dust returns slowly and wanders on the way; solid particles hold tight
      const spring = 2.2 + seed[i] * 1.6 + 14 * Math.max(0, 1 - off * 1.5);
      vx += ox * spring * dt; vy += oy * spring * dt; vz += oz * spring * dt;
      if (off > 0.02) {
        // the wander fades as a particle nears its place, so the sword always closes up again
        const s = seed[i] * 6.28, a = Math.min(1, off * 1.2) * dt;
        vx += Math.sin(py * 2.1 + clock * 0.9 + s) * 0.9 * a;
        vy += (Math.cos(px * 1.7 + clock * 0.7 + s) * 0.6 + 0.35) * a;
        vz += Math.sin(px * 1.3 + clock + s) * 0.6 * a;
      }
      if (pointer.active) {
        const dx = px - pointer.x, dy = py - pointer.y, d2 = dx * dx + dy * dy;
        if (d2 < R2) {
          // each grain reacts differently, so the sword breaks into dust instead of bending
          const d = Math.sqrt(d2) + 0.0001, f = (1 - d / R) * dt * (0.3 + seed[i] * seed[i] * 2.2);
          // blown along the cursor's path, outward, and up a little, like dust in a draft
          vx += (dx / d) * f * 26 + mvx * f * 4 + (Math.random() - 0.5) * f * 70;
          vy += (dy / d) * f * 26 + mvy * f * 4 + 9 * f + (Math.random() - 0.5) * f * 70;
          vz += (Math.random() - 0.3) * f * (30 + mlen * 4);
        }
      }
      vx *= damp; vy *= damp; vz *= damp;
      vel[k] = vx; vel[k + 1] = vy; vel[k + 2] = vz;
      pos[k] = px + vx * dt; pos[k + 1] = py + vy * dt; pos[k + 2] = pz + vz * dt;
      disp[i] += (Math.min(2, off * 1.6) - disp[i]) * Math.min(1, dt * 6);
    }
    posAttr.needsUpdate = true; dispAttr.needsUpdate = true;
  }

  function pose(t) {
    // a slow float and turn, so the sword reads as an object in space
    sword.rotation.y = Math.sin(t * 0.22) * 0.16;
    sword.rotation.x = 0.1 + Math.sin(t * 0.17) * 0.04;
    sword.rotation.z = Math.sin(t * 0.13) * 0.012;
    sword.position.y = Math.sin(t * 0.5) * 0.06;
    sword.updateMatrixWorld();
  }

  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    if (visible && !document.hidden) {
      clock += dt;
      pose(clock);
      step(dt);
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  }

  function settle() { pos.set(tgt); vel.fill(0); disp.fill(0); posAttr.needsUpdate = true; dispAttr.needsUpdate = true; pose(0); renderer.render(scene, camera); }
  let resizeTimer = 0;
  addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { resize(); sample(); if (reduced) settle(); }, 150); });
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(hero);

  resize();
  sample();
  if (reduced) settle();
  else {
    // the sword condenses out of a drifting cloud of dust when the page opens
    for (let i = 0, k = 0; i < N; i++, k += 3) {
      pos[k] = tgt[k] + (Math.random() - 0.5) * 3 + 1.2; pos[k + 1] = tgt[k + 1] + Math.random() * 2.5 + 0.3; pos[k + 2] = (Math.random() - 0.5) * 4;
      disp[i] = 2;
    }
    requestAnimationFrame(frame);
  }
  window.__katana = { count: N };
}
