// The hero: the Python logo made of ~260,000 grey particles, floating over a concrete pedestal in a
// glass room. Each particle sits on the surface of a 3D model of the logo and is lit with that surface's
// normal, including reflections of the room's lights, so it reads as polished metal. The pedestal
// reflects it. Where the cursor passes, particles blow off as dust, drift, and settle back. The physics
// runs on the GPU. Camera effects (glow, grain, vignette) finish the image.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { sampleLogo } from "./python-model.js";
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
  // particle count: 768² ≈ 590,000 on desktop, 384² ≈ 147,000 on phones, so the surface closes up with no gaps
  const S = small ? 384 : 768, COUNT = S * S;
  const floatOK = renderer.extensions.has("EXT_color_buffer_float");
  const type = floatOK ? THREE.FloatType : THREE.HalfFloatType;

  // --- the model ----------------------------------------------------------------------------------
  const model = sampleLogo(COUNT);
  const L = model.size;
  const tgtData = new Float32Array(COUNT * 4), startData = new Float32Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) {
    const seed = Math.random();
    tgtData.set([model.pos[i * 3], model.pos[i * 3 + 1], model.pos[i * 3 + 2], seed], i * 4);
    if (reduced) startData.set(tgtData.subarray(i * 4, i * 4 + 4), i * 4);
    else startData.set([model.pos[i * 3] + (Math.random() - 0.5) * 3, model.pos[i * 3 + 1] + Math.random() * 3 + 0.5, (Math.random() - 0.5) * 4, seed], i * 4);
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
      uPtr: { value: new THREE.Vector3() }, uPtrPrev: { value: new THREE.Vector3() }, uPtrVel: { value: new THREE.Vector3() },
      uPtrOn: { value: 0 }, uR: { value: small ? 0.62 : 0.48 } },
    vertexShader: simVert,
    // The pointer is a breath of wind that erodes the logo like sand, as in the reference:
    // - only a moving pointer makes wind (even a slow one); a still one leaves the logo alone
    // - the air moves with the pointer, over its whole path since the last frame, fading smoothly at its edge
    // - grains peel off gradually: each is eased toward the air's speed by drag, light ones first, so the
    //   blown-off part trails away as a connected plume, dense at the logo and thinning toward its tip
    // - the plume drifts slower than the pointer, rises, and curls in broad smoke-like eddies, rocking a little
    // - airborne grains glide and drift home gently; once close they settle firmly back in place
    fragmentShader: `
      uniform sampler2D tPos, tVel, tTgt; uniform float uDt, uTime, uPtrOn, uR; uniform vec3 uPtr, uPtrPrev, uPtrVel;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      // swirling air: the curl of a noise field, so it turns and eddies instead of pushing one way
      vec2 swirl(vec2 p) {
        const float e = 0.08;
        float a = noise(p + vec2(0.0, e)), b = noise(p - vec2(0.0, e)), c = noise(p + vec2(e, 0.0)), d = noise(p - vec2(e, 0.0));
        return vec2(a - b, -(c - d)) / (2.0 * e);
      }
      void main() {
        vec4 P = texture2D(tPos, vUv); vec3 p = P.xyz; float seed = P.w;
        vec4 V = texture2D(tVel, vUv); vec3 v = V.xyz; float loose = V.w;
        vec3 t = texture2D(tTgt, vUv).xyz;
        vec3 o = t - p; float off = length(o);
        // 'loose' builds up while the wind touches a grain and fades over a few seconds: a loosened grain is
        // held only gently, so it can drift off with the plume; an untouched one stays firmly in the logo
        loose = max(0.0, loose - 0.3 * uDt);
        float air = max(smoothstep(0.03, 0.35, off), loose);   // 0 = resting in the logo, 1 = blown away

        // the way home: a gentle pull while airborne, a firm one once close
        v += o * mix(16.0, 1.6 + seed * 1.4, air) * uDt;

        if (off > 0.02) {
          // the air only stirs a grain while it is still carried: as it slows, the eddies let go
          // and the pull home wins, so every grain settles back
          float sp = length(v.xy), moving = air * smoothstep(0.03, 0.6, sp);
          // broad, slow eddies, so the plume curls like smoke instead of scattering
          v.xy += swirl(p.xy * 0.55 + vec2(uTime * 0.12, uTime * 0.07) + seed * 0.6) * 2.0 * moving * uDt;
          // a gentle sideways rock across the direction of travel
          vec2 across = sp > 1e-4 ? vec2(-v.y, v.x) / sp : vec2(0.0);
          v.xy += across * sin(uTime * (2.5 + seed * 2.0) + seed * 40.0) * min(sp, 1.0) * 0.8 * moving * uDt;
          v.z += sin(uTime * (1.8 + seed * 1.5) + seed * 17.0) * 0.4 * moving * uDt;
          v.y += 0.3 * moving * uDt;                       // the plume rises a little, like warm dust
        }

        if (uPtrOn > 0.5) {
          vec2 a = uPtrPrev.xy, ab = uPtr.xy - a;
          float h = clamp(dot(p.xy - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
          vec2 away = p.xy - (a + ab * h); float dl = length(away);
          if (dl < uR) {
            float q = 1.0 - dl / uR, fall = q * q * (3.0 - 2.0 * q);
            float speed = length(uPtrVel.xy), gust = smoothstep(0.03, 1.6, speed);
            // the surface loosens progressively: light grains (high seed) let go first, heavy ones later
            loose = min(1.0, loose + fall * gust * (0.8 + seed * 3.2) * 4.0 * uDt);
            // drag, not a shove: a loosened grain eases toward the air's speed, so the blown part
            // trails away as a plume instead of being flung
            float catchy = 1.5 + seed * 3.5;
            vec2 wind = uPtrVel.xy * 0.6;                  // the plume drifts slower than the hand
            v.xy += (wind - v.xy) * min(1.0, fall * gust * catchy * loose * uDt);
            v.y += fall * gust * (0.3 + seed * 0.6) * uDt;  // a little lift
            v.xy += (dl > 1e-4 ? away / dl : vec2(0.0)) * fall * gust * speed * 0.2 * uDt;
            v.z += (seed - 0.45) * fall * gust * speed * 0.6 * uDt;
          }
        }

        // drag: airborne grains glide, settled ones stop quickly
        v *= exp(-mix(5.5, 1.1, air) * uDt);
        gl_FragColor = vec4(v, loose);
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
      varying vec3 vCol; varying float vAlpha; varying float vDust;
      // what a polished surface would mirror in this room: the ring light above, light strips on the
      // glass, the bright band where the glass meets the floor, and the dark floor below
      vec3 room(vec3 r) {
        float up = r.y, a = atan(r.x, r.z);
        vec3 c = mix(vec3(0.03, 0.033, 0.04), vec3(0.24, 0.26, 0.3), smoothstep(-0.35, 0.25, up));
        c += vec3(2.2) * smoothstep(0.78, 0.82, up) * (1.0 - smoothstep(0.9, 0.93, up));
        c += vec3(1.1, 1.15, 1.2) * exp(-pow((up + 0.06) / 0.035, 2.0));
        // a large soft light behind the viewer, so flat faces turned to the camera get a gentle sheen
        c += vec3(0.42, 0.44, 0.47) * smoothstep(0.1, 0.9, r.z) * smoothstep(-0.3, 0.5, up);
        c += vec3(0.9) * smoothstep(0.985, 0.998, cos(a * 5.0 + 0.4)) * smoothstep(-0.05, 0.1, up) * (1.0 - smoothstep(0.55, 0.7, up));
        return c;
      }
      void main() {
        vec3 p = texture2D(tPos, aRef).xyz, t = texture2D(tTgt, aRef).xyz;
        float dust = smoothstep(0.03, 0.6, length(t - p));   // lightens gradually the further it is carried
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * aNormal);
        vec3 V = normalize(cameraPosition - wp.xyz);
        vec3 key = normalize(vec3(-0.25, 1.0, 0.45));   // the light strip overhead
        vec3 fill = normalize(vec3(0.7, 0.1, 0.9));      // soft bounce from the glass, front right
        #ifdef REFLECT
          key.y = -key.y; fill.y = -fill.y;
        #endif
        // Like the reference: the object is a soft, matte mass of dark slate beads (ash or felt, not metal),
        // lit by the light overhead and the glass around it; a grain that blows loose turns into a bright,
        // icy bead that catches the light, like spray.
        float diff = dot(n, key), bounce = max(dot(n, fill), 0.0);
        float ndv = max(dot(n, V), 0.0);
        vec3 slate = vec3(0.15, 0.163, 0.185) * (0.88 + 0.24 * fract(aSeed * 13.7));   // each bead a touch different
        float wrap = clamp((diff + 0.35) / 1.35, 0.0, 1.0);                               // soft, wrapped light
        float light = 0.16 + wrap * wrap * 1.05 + bounce * 0.22;
        float rim = pow(1.0 - ndv, 3.0) * smoothstep(-0.2, 0.6, n.y + 0.4);               // the glass lights the edges
        vec3 rdir = reflect(-V, n);
        #ifdef REFLECT
          rdir.y = -rdir.y;
        #endif
        vec3 c = slate * light + vec3(0.55, 0.6, 0.66) * rim * 0.55 + room(rdir) * 0.035;
        // loose grains: a lighter grey of the same stone, only a step brighter than the body, so a gust
        // reads as dust lifting off rather than white flakes; a few catch a little more light
        float sparkle = 0.9 + 0.25 * step(0.85, fract(aSeed * 31.7));
        vec3 ice = vec3(0.3, 0.325, 0.36) * sparkle;
        vCol = mix(c, ice, dust);
        vDust = dust;
        vAlpha = 1.0;
        #ifdef REFLECT
          // the mirrored logo fades with its distance below the pedestal top
          vAlpha = 0.55 * exp(-(uFloor - wp.y) * 0.4);
          vCol *= 0.75;
        #endif
        vec4 mv = viewMatrix * wp;
        // grains on the far side of the surface stay, drawn in deep shade: they fill any gap between the
        // front grains with the object's own dark, instead of letting the bright glass show through as specks
        float behind = (1.0 - dust) * smoothstep(0.0, -0.15, dot(n, V));
        vCol = mix(vCol, slate * 0.35, behind);
        // loose grains get finer as they scatter, like dust, instead of swelling into flakes
        gl_PointSize = uSize * (0.9 + 0.2 * aSeed) * (1.0 - dust * 0.3) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vCol; varying float vAlpha; varying float vDust;
      void main() {
        // every grain is a tiny lit bead: a sphere seen face-on, lit from the light overhead
        vec2 c = gl_PointCoord * 2.0 - 1.0; float r2 = dot(c, c);
        if (r2 > 1.0) discard;
        vec3 b = vec3(c.x, -c.y, sqrt(1.0 - r2));
        vec3 L = normalize(vec3(-0.35, 0.75, 0.55));
        float shade = mix(0.62, 1.12, clamp(dot(b, L), 0.0, 1.0));
        float glint = pow(max(dot(reflect(-L, b), vec3(0.0, 0.0, 1.0)), 0.0), 18.0);
        // solid beads: a gentle roundness; loose ones: a soft glint, never a white flash
        vec3 col = vCol * mix(mix(1.0, shade, 0.55), shade, vDust) + vec3(1.0) * glint * (0.06 + vDust * 0.18);
        gl_FragColor = vec4(col, vAlpha);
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
  // multisampled (4x) render target: smooth edges on the rings, the glass lines and the grains
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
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
        c.rgb += (hash(floor(vUv * uRes) + fract(uTime) * 91.7) - 0.5) * 0.022;
        vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y * 0.75;
        c.rgb *= mix(0.68, 1.0, smoothstep(0.95, 0.2, length(q)));
        gl_FragColor = c;
      }`,
  });
  composer.addPass(grain);

  let scale = 1;
  function resize() {
    const W = hero.clientWidth, H = hero.clientHeight, aspect = W / H;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    composer.setPixelRatio(dpr); composer.setSize(W, H);
    grain.uniforms.uRes.value.set(W * dpr, H * dpr);
    camera.aspect = aspect; camera.updateProjectionMatrix();
    // on narrow screens pull the camera back so the logo fits; the room scales with the camera
    const D0 = 15, fit = (L * 0.85) / (Math.tan((FOV * Math.PI) / 360) * aspect);
    const D = Math.max(D0, fit);
    scale = D / D0;
    room.scale.setScalar(scale);
    shared.uFloor.value = FLOOR_Y * scale;
    camera.position.set(0, 2.6 * scale, D);
    camera.lookAt(0, -0.1 * scale, 0);
    // fine grains: they read as particles up close and as a solid from afar
    // grain size: just big enough that the front surface closes up with no gaps showing through
    shared.uSize.value = (small ? 40 : 32) * dpr * scale * (H / 900);
    dustMat.uniforms.uSize.value = 40 * dpr * scale * (H / 900);
  }

  const mirrorM = new THREE.Matrix4();
  function pose(t) {
    // a slow turn, so the reflections slide across the logo's rounded edges
    sword.rotation.y = Math.sin(t * 0.25) * 0.55;
    sword.rotation.x = 0.04 + Math.sin(t * 0.17) * 0.05;
    sword.rotation.z = Math.sin(t * 0.11) * 0.02;
    // on phones the name and résumé button sit under the logo, so it floats higher
    sword.position.y = ((small ? 1.75 : 0.75) + Math.sin(t * 0.45) * 0.08) * scale;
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
      // the wind's speed follows the pointer's, smoothed so a jittery mouse still makes a steady gust,
      // and dying away within a fraction of a second once the pointer stops
      const k = 1 / Math.max(dt, 0.008), ease = Math.min(1, dt * 14);
      ptr.vx = (ptr.vx || 0) + ((ptr.x - ptr.px) * k - (ptr.vx || 0)) * ease;
      ptr.vy = (ptr.vy || 0) + ((ptr.y - ptr.py) * k - (ptr.vy || 0)) * ease;
      u.uPtrVel.value.set(ptr.vx, ptr.vy, 0).clampLength(0, 7);
      u.uPtrPrev.value.set(ptr.px, ptr.py, 0);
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
