import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

(() => {
  const root = document.getElementById('public-welcome');
  const canvas = document.getElementById('three-bg-canvas');
  const glow = root && root.querySelector('.lp-glow');
  const orbit = root && root.querySelector('.lp-orbit');
  if (!root || !canvas) return;

  const low = window.__fdTier === 'low';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobileMQ = matchMedia('(max-width: 899px)');

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, alpha: true, powerPreference: 'high-performance' });
  } catch {
    root.classList.add('no-gl');
    return;
  }
  let dprCap = low ? 1.25 : 2;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  scene.add(camera);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  // Lights ride with the camera, so the clock is lit well from every angle.
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(-3, 4, 5);
  const rim = new THREE.DirectionalLight(0x00ddff, 2.4);
  rim.position.set(4, 1.5, -4);
  camera.add(key, rim);

  const pivot = new THREE.Group();
  scene.add(pivot);

  // ---- Camera choreography: one keyframe per chapter -----------------
  // az/el/roll in degrees; x,y = where the model sits on screen (desktop, fraction of viewport); r = size
  const K = [
    { az: 18,  el: 6,   fov: 30, roll: 0,  x: 0.65, y: 0.52, r: 1.0,  c: '#00ddff' },
    { az: -48, el: 14,  fov: 46, roll: -5, x: 0.30, y: 0.50, r: 0.94, c: '#ffb347' },
    { az: 72,  el: -7,  fov: 26, roll: 4,  x: 0.65, y: 0.50, r: 1.0,  c: '#5ef2b4' },
    { az: 162, el: 24,  fov: 38, roll: -3, x: 0.30, y: 0.50, r: 0.94, c: '#b79cff' },
    { az: 372, el: 4,   fov: 32, roll: 0,  x: 0.65, y: 0.52, r: 1.0,  c: '#ff7ab6' },
    { az: 348, el: 3,   fov: 28, roll: 0,  x: 0.50, y: 0.36, r: 0.7,  c: '#00ddff' },
  ];
  K.forEach((k) => { k.col = new THREE.Color(k.c); });
  const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const cur = { az: 0, el: 0, fov: 0, roll: 0, x: 0, y: 0, r: 0 };
  const curCol = new THREE.Color();
  function sample(f) {
    const i = Math.max(0, Math.min(K.length - 2, Math.floor(f)));
    const t = smoother(Math.max(0, Math.min(1, f - i)));
    const a = K[i], b = K[i + 1];
    for (const k in cur) cur[k] = a[k] + (b[k] - a[k]) * t;
    curCol.copy(a.col).lerp(b.col, t);
  }

  // ---- Sizing / scroll mapping --------------------------------------
  let W = 1, H = 1, tops = [0], dpr = 1;
  function measure() {
    W = canvas.clientWidth || window.innerWidth;
    H = canvas.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    tops = [...root.querySelectorAll('.lp-ch')].map((c) => c.offsetTop);
    dirty = true;
  }
  let rz = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(rz);
    rz = requestAnimationFrame(measure);
  });

  function chapterFloat() {
    const y = window.scrollY;
    const n = tops.length;
    if (n < 2 || y <= tops[0]) return 0;
    for (let i = 0; i < n - 1; i++) {
      if (y < tops[i + 1]) return i + (y - tops[i]) / Math.max(1, tops[i + 1] - tops[i]);
    }
    return n - 1;
  }

  // ---- Input ---------------------------------------------------------
  let px = 0, py = 0, sx = 0, sy = 0;
  if (!reduced && matchMedia('(pointer: fine)').matches) {
    window.addEventListener('pointermove', (e) => {
      px = (e.clientX / window.innerWidth) * 2 - 1;
      py = (e.clientY / window.innerHeight) * 2 - 1;
      dirty = true;
    }, { passive: true });
  }
  window.addEventListener('scroll', () => { dirty = true; }, { passive: true });

  // ---- Loop ----------------------------------------------------------
  let dirty = true, ready = false, running = false, raf = 0, last = 0;
  let smoothF = 0, introT = reduced ? 1 : 0, clockT = 0, skip = false, cap30 = false;
  let accKey = '', fSum = 0, fCount = 0;

  function update(dt) {
    const target = chapterFloat();
    smoothF += (target - smoothF) * (reduced ? 1 : 1 - Math.exp(-dt * 5.5));
    sx += (px - sx) * (1 - Math.exp(-dt * 4));
    sy += (py - sy) * (1 - Math.exp(-dt * 4));
    if (introT < 1) introT = Math.min(1, introT + dt / 2.4);
    clockT += dt;
    sample(smoothF);

    const e = 1 - Math.pow(1 - introT, 3); // intro swoop
    const idle = low || reduced ? 0 : 1;
    const az = cur.az + (1 - e) * -85 + sx * 7 + Math.sin(clockT * 0.45) * 2.5 * idle;
    const el = cur.el + (1 - e) * 18 - sy * 4 + Math.sin(clockT * 0.31) * 1.2 * idle;
    const fov = cur.fov + (1 - e) * 16;
    const roll = cur.roll;

    // Fit: the model's bounding sphere is always fully inside the viewport.
    const mobile = mobileMQ.matches;
    const base = mobile ? Math.min(W * 0.38, H * 0.24) : Math.min(H * 0.4, W * 0.27);
    const rpx = Math.max(24, base * cur.r * (0.55 + 0.45 * e) * 0.96);
    let cx = (mobile ? 0.5 : cur.x) * W;
    let cy = (mobile ? 0.34 : cur.y) * H;
    cx = Math.max(rpx + 8, Math.min(W - rpx - 8, cx));
    cy = Math.max(rpx + 8, Math.min(H - rpx - 8, cy));

    const tanH = Math.tan((fov * Math.PI) / 360);
    const dist = 1 / Math.sin(Math.atan((rpx / (H / 2)) * tanH));
    const A = (az * Math.PI) / 180, E = (el * Math.PI) / 180, R = (roll * Math.PI) / 180;
    camera.position.set(dist * Math.cos(E) * Math.sin(A), dist * Math.sin(E), dist * Math.cos(E) * Math.cos(A));
    camera.up.set(Math.sin(R), Math.cos(R), 0);
    camera.lookAt(0, 0, 0);
    camera.fov = fov;
    camera.near = Math.max(0.05, dist - 1.3);
    camera.far = dist + 1.3;
    camera.setViewOffset(W, H, -(cx - W / 2), -(cy - H / 2), W, H);

    rim.color.copy(curCol);
    const hex = curCol.getHexString();
    if (hex !== accKey) {
      accKey = hex;
      root.style.setProperty('--acc', '#' + hex);
      root.style.setProperty('--acc-rgb', `${Math.round(curCol.r * 255)},${Math.round(curCol.g * 255)},${Math.round(curCol.b * 255)}`);
    }
    if (orbit) orbit.style.transform = `translate3d(${cx.toFixed(1)}px,${cy.toFixed(1)}px,0) scale(${((rpx * 1.22) / 96).toFixed(3)})`;
    if (glow) glow.style.transform = `translate3d(${cx.toFixed(1)}px,${cy.toFixed(1)}px,0)`;

    return Math.abs(target - smoothF) > 0.0005 || introT < 1 || Math.abs(px - sx) > 0.002 || Math.abs(py - sy) > 0.002 || !!idle;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    if (cap30) { skip = !skip; if (skip) return; }
    if (!dirty && low && introT >= 1) return;
    const moving = update(dt);
    dirty = moving;
    renderer.render(scene, camera);

    // Adaptive quality: step the pixel ratio down, then cap to 30fps, if the device struggles.
    if (introT >= 1) {
      fSum += dt; fCount++;
      if (fCount >= 90) {
        const avg = fSum / fCount;
        fSum = 0; fCount = 0;
        if (avg > 0.034 && dprCap > 1) { dprCap = Math.max(1, dprCap - 0.25); measure(); }
        else if (avg > 0.045 && !cap30) cap30 = true;
      }
    }
  }
  function start() {
    if (running || !ready || root.hidden || document.hidden) return;
    running = true; last = performance.now(); dirty = true;
    raf = requestAnimationFrame(frame);
  }
  function stop() { running = false; cancelAnimationFrame(raf); }
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  new MutationObserver(() => (root.hidden ? stop() : (measure(), start()))).observe(root, { attributes: true, attributeFilter: ['hidden'] });

  // ---- Model ---------------------------------------------------------
  function onModel(gltf) {
    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.updateMatrixWorld(true);
    let r2 = 0;
    const v = new THREE.Vector3();
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).sub(center);
        r2 = Math.max(r2, v.lengthSq());
      }
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        m.envMapIntensity = 1.1;
        m.side = THREE.FrontSide; m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 1;
        ['map', 'normalMap', 'metalnessMap', 'roughnessMap', 'aoMap'].forEach((k) => {
          if (m[k]) m[k].anisotropy = low ? 1 : 4;
        });
      });
    });
    const s = 1 / (Math.sqrt(r2) || 1);
    model.scale.setScalar(s);
    model.position.copy(center).multiplyScalar(-s);
    pivot.add(model);
    ready = true;
    measure();
    root.classList.add('is-ready');
    start();
  }
  // Procedural Three.js + WebGL 3D alarm clock fallback when GLB cannot be fetched (e.g. blob: or offline)
  function buildProceduralClock() {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x151822, metalness: 0.72, roughness: 0.28 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd9e1ec, metalness: 0.88, roughness: 0.18 });
    const faceMat = new THREE.MeshStandardMaterial({ color: 0x0b0e15, metalness: 0.2, roughness: 0.5 });
    const handMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, emissive: 0x111827, roughness: 0.3 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x00ddff, emissive: 0x00ddff, emissiveIntensity: 0.65, roughness: 0.2 });

    // Outer casing
    const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.42, 48), bodyMat);
    casing.rotation.x = Math.PI / 2;
    group.add(casing);

    // Metallic bezel
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.93, 0.065, 20, 64), trimMat);
    bezel.position.z = 0.2;
    group.add(bezel);

    // Dial face
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 0.04, 48), faceMat);
    face.rotation.x = Math.PI / 2;
    face.position.z = 0.19;
    group.add(face);

    // Hour markers
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(i % 3 === 0 ? 0.045 : 0.024, i % 3 === 0 ? 0.13 : 0.075, 0.02), trimMat);
      tick.position.set(Math.sin(a) * 0.72, Math.cos(a) * 0.72, 0.22);
      tick.rotation.z = -a;
      group.add(tick);
    }

    // Hands
    const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.025), handMat);
    hourHand.position.set(0.11, 0.12, 0.24);
    hourHand.rotation.z = -0.8;
    const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.62, 0.025), handMat);
    minHand.position.set(-0.08, 0.2, 0.255);
    minHand.rotation.z = 0.4;
    const secHand = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.68, 0.02), accentMat);
    secHand.position.set(0, 0.16, 0.27);
    const centerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 24), accentMat);
    centerCap.rotation.x = Math.PI / 2;
    centerCap.position.z = 0.265;
    group.add(hourHand, minHand, secHand, centerCap);

    // Twin bells & feet
    [-1, 1].forEach((side) => {
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.28, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), trimMat);
      bell.position.set(side * 0.68, 0.88, 0);
      bell.rotation.z = -side * 0.55;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.34, 16), trimMat);
      leg.position.set(side * 0.55, -0.92, 0.05);
      leg.rotation.z = -side * 0.42;
      group.add(bell, leg);
    });

    onModel({ scene: group });
  }

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const isBlobOrData = /^(blob|data):/i.test(window.location.protocol);
  const fallbackUrl = '' + (low ? 'alarm_clock_lite.glb' : 'alarm_clock.glb');

  Promise.resolve(window.__fdModel || null)
    .then((buf) => {
      if (buf) {
        loader.parse(buf, '', onModel, () => buildProceduralClock());
      } else if (isBlobOrData) {
        buildProceduralClock();
      } else {
        try {
          loader.load(fallbackUrl, onModel, undefined, () => buildProceduralClock());
        } catch {
          buildProceduralClock();
        }
      }
    })
    .catch(() => buildProceduralClock());

  measure();
})();
