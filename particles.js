// The hero: a red katana made of ~200,000 particles, floating over a concrete pedestal in a glass room.
// Each particle sits on the surface of a 3D katana model and is lit with that surface's normal, so depth
// comes from light and shade only: one red throughout. The pedestal reflects the sword. Where the cursor
// passes, particles blow off as dust, drift, and settle back. The physics runs on the GPU. Camera
// effects (glow, grain, vignette) finish the image.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { sampleKatana } from "./katana-model.js";
import { buildRoom, FLOOR_Y } from "./room.js";

const hero = document.getElementById("hero");
const canvas = document.getElementById("storm");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  if (!renderer.capabilities.isWebGL2) throw new Error("WebGL2 needed");
} catch (e) {
  renderer = null;
  hero.classList.add("no-gl");
  canvas.remove();
}

if (renderer) start(renderer);

function start(renderer) {
  hero.classList.add("has-particles");
  const small = innerWidth < 760;
  const S = small ? 220 : 448, COUNT = S * S;
  const floatOK = renderer.extensions.has("EXT_color_buffer_float");
  const type = floatOK ? THREE.FloatType : THREE.HalfFloatType;

  // --- the model ----------------------------------------------------------------------------------
  const model = sampleKatana(COUNT);
  const L = model.length;
  const tgtData = new Float32Array(COUNT * 4), startData = new Float32Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) {
    const seed = Math.random();
    tgtData.set([model.pos[i * 3], model.pos[i * 3 + 1], model.pos[i * 3 + 2], seed], i * 4);
    if (reduced) startData.set(tgtData.subarray(i * 4, i * 4 + 4), i * 4);
    else startData.set([model.pos[i * 3] + (Math.random() - 0.3) * 4, model.pos[i * 3 + 1] + Math.random() * 3 + 0.5, (Math.random() - 0.5) * 5, seed], i * 4);
  }
  const dataTex = (d) => { const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
  const tgtTex = dataTex(tgtData);

  // --- GPU simulation: positions and velocities live in textures, updated by two shader passes ---
  const rt = () => new THREE.WebGLRenderTarget(S, S, { type, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  let posA = rt(), posB = rt(), velA = rt(), velB = rt();
  const simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const simScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  simScene.add(quad);
  const simVert = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const copyMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null } }, vertexShader: simVert,
    fragmentShader: `uniform sampler2D tSrc; varying vec2 vUv; void main() { gl_FragColor = texture2D(tSrc, vUv); }` });
  const velMat = new THREE.ShaderMaterial({
    uniforms: { tPos: { value: null }, tVel: { value: null }, tTgt: { value: tgtTex }, uDt: { value: 0 }, uTime: { value: 0 },
      uPtr: { value: new THREE.Vector3() }, uPtrVel: { value: new THREE.Vector3() }, uPtrOn: { value: 0 }, uR: { value: small ? 0.85 : 0.62 } },
    vertexShader: simVert,
    fragmentShader: `
      uniform sampler2D tPos, tVel, tTgt; uniform float uDt, uTime, uPtrOn, uR; uniform vec3 uPtr, uPtrVel;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec4 P = texture2D(tPos, vUv); vec3 p = P.xyz; float seed = P.w;
        vec3 v = texture2D(tVel, vUv).xyz, t = texture2D(tTgt, vUv).xyz;
        vec3 o = t - p; float off = length(o);
        // solid grains hold tight; loose dust returns slowly and wanders on the way
        v += o * (2.2 + seed * 1.6 + 14.0 * max(0.0, 1.0 - off * 1.5)) * uDt;
        if (off > 0.02) {
          float a = min(1.0, off * 1.2) * uDt, s = seed * 6.2831;
          v += vec3(sin(p.y * 2.1 + uTime * 0.9 + s) * 0.9, cos(p.x * 1.7 + uTime * 0.7 + s) * 0.6 + 0.35, sin(p.x * 1.3 + uTime + s) * 0.6) * a;
        }
        if (uPtrOn > 0.5) {
          vec2 d = p.xy - uPtr.xy; float dl = length(d) + 1e-4;
          if (dl < uR) {
            float f = (1.0 - dl / uR) * uDt * (0.3 + seed * seed * 2.2);
            vec3 r = vec3(hash(vUv + uTime), hash(vUv * 1.7 + uTime * 1.3), hash(vUv * 2.3 - uTime)) - 0.5;
            v.xy += (d / dl) * f * 26.0 + uPtrVel.xy * f * 4.0 + r.xy * f * 70.0;
            v.y += 9.0 * f;
            v.z += (r.z + 0.2) * f * (30.0 + length(uPtrVel) * 4.0);
          }
        }
        v *= exp(-1.6 * uDt);
        gl_FragColor = vec4(v, 1.0);
      }`,
  });
  const posMat = new THREE.ShaderMaterial({
    uniforms: { tPos: { value: null }, tVel: { value: null }, uDt: { value: 0 } }, vertexShader: simVert,
    fragmentShader: `uniform sampler2D tPos, tVel; uniform float uDt; varying vec2 vUv;
      void main() { vec4 P = texture2D(tPos, vUv); gl_FragColor = vec4(P.xyz + texture2D(tVel, vUv).xyz * uDt, P.w); }`,
  });
  const runPass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(simScene, simCam); };
  copyMat.uniforms.tSrc.value = dataTex(startData); runPass(copyMat, posA);
  copyMat.uniforms.tSrc.value = dataTex(new Float32Array(COUNT * 4)); runPass(copyMat, velA);
  renderer.setRenderTarget(null);

  function simulate(dt, time) {
    velMat.uniforms.tPos.value = posA.texture; velMat.uniforms.tVel.value = velA.texture;
    velMat.uniforms.uDt.value = dt; velMat.uniforms.uTime.value = time;
    runPass(velMat, velB); [velA, velB] = [velB, velA];
    posMat.uniforms.tPos.value = posA.texture; posMat.uniforms.tVel.value = velA.texture; posMat.uniforms.uDt.value = dt;
    runPass(posMat, posB); [posA, posB] = [posB, posA];
    renderer.setRenderTarget(null);
  }

  // --- the particles: one red, lit by the surface normal they came from ---------------------------
  const ref = new Float32Array(COUNT * 2), seeds = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) { ref[i * 2] = ((i % S) + 0.5) / S; ref[i * 2 + 1] = (Math.floor(i / S) + 0.5) / S; seeds[i] = tgtData[i * 4 + 3]; }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
  pg.setAttribute("aRef", new THREE.BufferAttribute(ref, 2));
  pg.setAttribute("aNormal", new THREE.BufferAttribute(model.normal, 3));
  pg.setAttribute("aShine", new THREE.BufferAttribute(model.shine, 1));
  pg.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  const shared = { tPos: { value: posA.texture }, tTgt: { value: tgtTex }, uSize: { value: 1 }, uFloor: { value: FLOOR_Y } };
  const pointsMaterial = (reflect) => new THREE.ShaderMaterial({
    uniforms: shared, defines: reflect ? { REFLECT: 1 } : {}, transparent: reflect, depthWrite: !reflect,
    vertexShader: `
      attribute vec2 aRef; attribute vec3 aNormal; attribute float aShine; attribute float aSeed;
      uniform sampler2D tPos, tTgt; uniform float uSize, uFloor;
      varying vec3 vCol; varying float vAlpha;
      void main() {
        vec3 p = texture2D(tPos, aRef).xyz, t = texture2D(tTgt, aRef).xyz;
        float dust = smoothstep(0.04, 0.7, length(t - p));
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * aNormal);
        vec3 V = normalize(cameraPosition - wp.xyz);
        vec3 key = normalize(vec3(-0.25, 1.0, 0.45));   // the light strip overhead
        vec3 fill = normalize(vec3(0.7, 0.1, 0.9));      // soft bounce from the glass, front right
        #ifdef REFLECT
          key.y = -key.y; fill.y = -fill.y;
        #endif
        float diff = max(dot(n, key), 0.0), bounce = max(dot(n, fill), 0.0);
        float spec = pow(max(dot(n, normalize(key + V)), 0.0), mix(18.0, 90.0, aShine)) * aShine
                   + pow(max(dot(n, normalize(fill + V)), 0.0), 70.0) * aShine * 0.45;
        float rim = pow(1.0 - max(dot(n, V), 0.0), 3.0);
        vec3 red = vec3(0.46, 0.012, 0.02);
        float light = 0.016 + pow(diff, 1.6) * 1.2 + bounce * 0.08 + rim * 0.14;
        // faces turned away from the light sit in their own shadow
        light *= mix(0.28, 1.0, smoothstep(-0.9, 0.5, dot(n, key)));
        vec3 c = red * light + vec3(1.0, 0.34, 0.3) * spec * 1.1;
        c *= mix(1.0, 0.7, smoothstep(-0.2, 0.25, -dot(n, V)));
        vCol = mix(c, red * 0.7, dust);
        vAlpha = 1.0;
        #ifdef REFLECT
          // the mirrored sword fades with its distance below the pedestal top
          vAlpha = 0.6 * exp(-(uFloor - wp.y) * 0.4);
          vCol *= 0.8;
        #endif
        vec4 mv = viewMatrix * wp;
        gl_PointSize = uSize * (0.75 + 0.5 * aSeed) * (1.0 - dust * 0.3) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vCol; varying float vAlpha;
      void main() {
        if (length(gl_PointCoord - 0.5) > 0.5) discard;
        gl_FragColor = vec4(vCol, vAlpha);
      }`,
  });
  const sword = new THREE.Points(pg, pointsMaterial(false));
  const mirror = new THREE.Points(pg, pointsMaterial(true));
  sword.frustumCulled = mirror.frustumCulled = false;
  mirror.matrixAutoUpdate = false;
  mirror.renderOrder = 1;

  // --- the room ------------------------------------------------------------------------------------
  const scene = new THREE.Scene();
  const mist = new THREE.Color(0.34, 0.37, 0.41);
  scene.background = mist;
  const { room, tick: roomTick, dustMat } = buildRoom(mist);
  scene.add(room, mirror, sword);

  // --- camera and finishing -----------------------------------------------------------------------
  const FOV = 30;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.85, 0.95));
  composer.addPass(new OutputPass());
  const grain = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        c.rgb += (hash(floor(vUv * uRes) + fract(uTime) * 91.7) - 0.5) * 0.05;
        vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y * 0.75;
        c.rgb *= mix(0.68, 1.0, smoothstep(0.95, 0.2, length(q)));
        gl_FragColor = c;
      }`,
  });
  composer.addPass(grain);

  let scale = 1;
  function resize() {
    const W = hero.clientWidth, H = hero.clientHeight, aspect = W / H;
    const dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75);
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    composer.setPixelRatio(dpr); composer.setSize(W, H);
    grain.uniforms.uRes.value.set(W * dpr, H * dpr);
    camera.aspect = aspect; camera.updateProjectionMatrix();
    // keep the sword at about four fifths of the screen width; the room scales with the camera
    const D0 = 15, fit = (L * (aspect < 1 ? 0.56 : 0.6)) / (Math.tan((FOV * Math.PI) / 360) * aspect);
    const D = Math.max(D0, fit);
    scale = D / D0;
    room.scale.setScalar(scale);
    shared.uFloor.value = FLOOR_Y * scale;
    camera.position.set(0, 2.6 * scale, D);
    camera.lookAt(0, -0.1 * scale, 0);
    // fine grains: they read as particles up close and as a solid from afar
    shared.uSize.value = (small ? 24 : 18) * dpr * scale * (H / 900);
    dustMat.uniforms.uSize.value = 40 * dpr * scale * (H / 900);
  }

  const mirrorM = new THREE.Matrix4();
  function pose(t) {
    sword.rotation.y = Math.sin(t * 0.2) * 0.22;
    sword.rotation.x = 0.06 + Math.sin(t * 0.15) * 0.05;
    sword.rotation.z = Math.sin(t * 0.11) * 0.015;
    sword.position.y = (0.15 + Math.sin(t * 0.45) * 0.07) * scale;
    sword.updateMatrixWorld();
    // reflection: the sword mirrored in the pedestal's surface
    const h = FLOOR_Y * scale;
    mirrorM.makeTranslation(0, h, 0).multiply(new THREE.Matrix4().makeScale(1, -1, 1)).multiply(new THREE.Matrix4().makeTranslation(0, -h, 0));
    mirror.matrix.copy(mirrorM).multiply(sword.matrixWorld);
    mirror.matrixWorld.copy(mirror.matrix);
  }

  // --- pointer, in the sword's own space ----------------------------------------------------------
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3(), plane = new THREE.Plane();
  const ptr = { x: 0, y: 0, px: 0, py: 0, on: false };
  hero.addEventListener("pointermove", (e) => {
    const r = hero.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    raycaster.setFromCamera(ndc, camera);
    plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).applyQuaternion(sword.quaternion), sword.position);
    if (!raycaster.ray.intersectPlane(plane, hit)) return;
    sword.worldToLocal(hit);
    if (!ptr.on) { ptr.px = hit.x; ptr.py = hit.y; }
    ptr.x = hit.x; ptr.y = hit.y; ptr.on = true;
  });
  hero.addEventListener("pointerleave", () => { ptr.on = false; });

  let clock = 0, last = performance.now(), visible = true;
  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    if (visible && !document.hidden) {
      clock += dt;
      pose(clock);
      roomTick(clock);
      const u = velMat.uniforms;
      u.uPtrOn.value = ptr.on ? 1 : 0;
      const k = 1 / Math.max(dt, 0.008);
      u.uPtrVel.value.set((ptr.x - ptr.px) * k, (ptr.y - ptr.py) * k, 0).clampLength(0, 6);
      u.uPtr.value.set(ptr.x, ptr.y, 0);
      ptr.px = ptr.x; ptr.py = ptr.y;
      simulate(dt, clock);
      shared.tPos.value = posA.texture;
      grain.uniforms.uTime.value = clock;
      composer.render(dt);
    }
    requestAnimationFrame(frame);
  }
  function still() { pose(0); roomTick(0); shared.tPos.value = posA.texture; composer.render(); }

  let resizeTimer = 0;
  addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { resize(); if (reduced) still(); }, 150); });
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(hero);
  resize();
  if (reduced) still(); else requestAnimationFrame(frame);
  window.__katana = { count: COUNT, float: floatOK };
}
