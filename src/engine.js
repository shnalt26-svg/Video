/* ============================================================
   EVREN DOSYASI - Video Render Engine (runs in Chromium)
   Deterministic: her sey window.renderFrame(t) ile ciziler.
   3D sahneler (Three.js) + motion graphics overlay (DOM).
   ============================================================ */
(function () {
  "use strict";

  // ---- seeded RNG (deterministik) ----
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rnd = mulberry32(1337);

  // ---- easing ----
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const clamp01 = (x) => clamp(x, 0, 1);
  const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
  const easeInOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  const smooth = (edge0, edge1, x) => { const t = clamp01((x - edge0) / (edge1 - edge0)); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;

  const DATA = window.VIDEO;
  const W = DATA.width, H = DATA.height;
  const ACCENT = DATA.accent || "#4da3ff";
  const ACCENT2 = DATA.accent2 || "#ffd166";
  document.documentElement.style.setProperty("--accent", ACCENT);
  document.documentElement.style.setProperty("--accent2", ACCENT2);

  // ============================================================
  //  THREE.JS SETUP
  // ============================================================
  const canvas = document.getElementById("gl");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02030a);
  // subtle deep-space fog gradient via background color stays dark.

  const camera = new THREE.PerspectiveCamera(46, W / H, 0.1, 2000);
  camera.position.set(0, 0, 14);

  scene.add(new THREE.AmbientLight(0x334466, 0.55));
  const keyLight = new THREE.DirectionalLight(0xbfd4ff, 1.4);
  keyLight.position.set(5, 6, 8);
  scene.add(keyLight);
  const rimLight = new THREE.PointLight(0x5577ff, 1.2, 100);
  rimLight.position.set(-8, -4, 6);
  scene.add(rimLight);

  // ---------- helpers: canvas textures ----------
  function makeGlowTexture(inner, outer) {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.4, outer);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
  }

  function noise2(w, h, base, hi, scaleCount) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d");
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < scaleCount; i++) {
      g.globalAlpha = 0.05 + rnd() * 0.08;
      g.fillStyle = hi;
      const r = 2 + rnd() * 40;
      g.beginPath(); g.arc(rnd() * w, rnd() * h, r, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    return c;
  }

  function planetTexture(preset) {
    const w = 1024, h = 512;
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d");
    let a, b, cc;
    if (preset === "venus") { a = "#caa85a"; b = "#8a6b2f"; cc = "#e8d59a"; }
    else if (preset === "mars") { a = "#a8432a"; b = "#6e2a1a"; cc = "#d2765a"; }
    else if (preset === "earth") { a = "#1b4f8a"; b = "#0d2c4f"; cc = "#2f8f5b"; }
    else { a = "#5b6a86"; b = "#2c3550"; cc = "#8fa0c4"; }
    // base vertical gradient (bands)
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, b); grad.addColorStop(0.5, a); grad.addColorStop(1, b);
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    // horizontal swirl bands
    for (let i = 0; i < 40; i++) {
      g.globalAlpha = 0.06 + rnd() * 0.12;
      g.fillStyle = rnd() > 0.5 ? cc : b;
      const y = rnd() * h, bh = 4 + rnd() * 26;
      g.fillRect(0, y, w, bh);
    }
    // speckle
    for (let i = 0; i < 1400; i++) {
      g.globalAlpha = 0.04 + rnd() * 0.12;
      g.fillStyle = rnd() > 0.5 ? cc : "#000";
      g.beginPath(); g.arc(rnd() * w, rnd() * h, 0.5 + rnd() * 2.2, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; return tex;
  }

  function diskTexture() {
    const s = 512;
    const c = document.createElement("canvas"); c.width = c.height = s;
    const g = c.getContext("2d");
    g.clearRect(0, 0, s, s);
    const cx = s / 2, cy = s / 2;
    for (let i = 0; i < 360; i++) {
      const ang = (i / 360) * Math.PI * 2;
      const grad = g.createRadialGradient(cx, cy, s * 0.16, cx, cy, s * 0.5);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.25, "rgba(255,240,200,0.9)");
      grad.addColorStop(0.5, "rgba(255,150,60,0.8)");
      grad.addColorStop(0.8, "rgba(180,40,20,0.35)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.strokeStyle = grad;
      g.globalAlpha = 0.5 + rnd() * 0.5;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(cx, cy, s * (0.18 + rnd() * 0.3), ang, ang + 0.1);
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
  }

  const glowWhite = makeGlowTexture("rgba(255,255,255,1)", "rgba(180,210,255,0.6)");
  const glowOrange = makeGlowTexture("rgba(255,240,210,1)", "rgba(255,140,40,0.7)");
  const glowCyan = makeGlowTexture("rgba(220,245,255,1)", "rgba(80,180,255,0.7)");

  // yuvarlak yildiz noktasi (kare point yerine)
  function makeDotTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.45, "rgba(255,255,255,0.9)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad; g.beginPath(); g.arc(32, 32, 32, 0, Math.PI * 2); g.fill();
    return new THREE.CanvasTexture(c);
  }
  const dotTex = makeDotTexture();

  // ============================================================
  //  PERSISTENT STARFIELD (arka plan, her sahnede)
  // ============================================================
  function buildStarfield(count, spread, size, color) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rnd() - 0.5) * spread;
      pos[i * 3 + 1] = (rnd() - 0.5) * spread;
      pos[i * 3 + 2] = (rnd() - 0.5) * spread;
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color, size, map: dotTex, sizeAttenuation: true, transparent: true, opacity: 0.95, depthWrite: false });
    return new THREE.Points(geo, mat);
  }
  const starsFar = buildStarfield(2600, 600, 0.9, 0x9fb8ff);
  const starsNear = buildStarfield(800, 320, 1.2, 0xffffff);
  scene.add(starsFar); scene.add(starsNear);

  // faint nebula backdrop
  const nebula = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.MeshBasicMaterial({ map: makeGlowTexture("rgba(60,80,160,0.35)", "rgba(30,20,70,0.18)"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  nebula.position.set(-60, 40, -300);
  scene.add(nebula);

  // ============================================================
  //  VISUAL BUILDERS  (her biri {group, update(st,params)} doner)
  // ============================================================
  const visuals = {};

  // ---- SUN ----
  visuals.sun = function () {
    const group = new THREE.Group();
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(3.4, 64, 64),
      new THREE.MeshBasicMaterial({ map: (function () { const c = noise2(512, 512, "#ff8a1e", "#ffe08a", 500); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })() })
    );
    group.add(sun);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowOrange, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.set(16, 16, 1); group.add(glow);
    const corona = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowOrange, transparent: true, blending: THREE.AdditiveBlending, opacity: 0.5, depthWrite: false }));
    corona.scale.set(11, 11, 1); group.add(corona);
    // tiny earth for scale
    const earth = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 24), new THREE.MeshStandardMaterial({ color: 0x3a7bd5, emissive: 0x0a1830 }));
    earth.position.set(5.2, -2.2, 2); group.add(earth);
    return {
      group,
      update(st) {
        sun.rotation.y = st * 0.15;
        const p = 1 + Math.sin(st * 2.0) * 0.03;
        corona.scale.set(11 * p, 11 * p, 1);
        glow.material.opacity = 0.85 + Math.sin(st * 3) * 0.08;
      }
    };
  };

  // ---- PLANET ----
  visuals.planet = function (params) {
    const preset = (params && params.preset) || "venus";
    const spin = (params && params.spin) || 0.12;
    const group = new THREE.Group();
    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 64, 64),
      new THREE.MeshStandardMaterial({ map: planetTexture(preset), roughness: 0.95, metalness: 0.0 })
    );
    group.add(planet);
    const atmColor = preset === "earth" ? 0x4da3ff : (preset === "mars" ? 0xff8a5a : 0xffcf7a);
    const atm = new THREE.Mesh(
      new THREE.SphereGeometry(3.45, 48, 48),
      new THREE.MeshBasicMaterial({ color: atmColor, transparent: true, opacity: 0.22, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    group.add(atm);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture("rgba(255,210,150,0.5)", "rgba(255,160,80,0.18)"), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.set(11, 11, 1); group.add(halo);
    group.rotation.z = 0.35;
    return { group, update(st) { planet.rotation.y = st * spin; } };
  };

  // ---- METAL (soguk kaynak) ----
  visuals.metal = function () {
    const group = new THREE.Group();
    const matA = new THREE.MeshPhongMaterial({ color: 0x9fb0c4, specular: 0xffffff, shininess: 120, reflectivity: 1 });
    const matB = new THREE.MeshPhongMaterial({ color: 0xb8c2d0, specular: 0xffffff, shininess: 120, reflectivity: 1 });
    const a = new THREE.Mesh(new THREE.SphereGeometry(1.7, 48, 48), matA);
    const b = new THREE.Mesh(new THREE.SphereGeometry(1.7, 48, 48), matB);
    group.add(a); group.add(b);
    const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowWhite, transparent: true, blending: THREE.AdditiveBlending, opacity: 0, depthWrite: false }));
    spark.scale.set(6, 6, 1); group.add(spark);
    const l1 = new THREE.PointLight(0x88aaff, 1.6, 40); l1.position.set(6, 5, 6); group.add(l1);
    const l2 = new THREE.PointLight(0xffaa66, 1.2, 40); l2.position.set(-6, -3, 5); group.add(l2);
    return {
      group,
      update(st) {
        const app = easeInOutCubic(clamp01(st / 2.6)); // 0..1 approach
        const gap = lerp(4.4, 1.75, app);
        a.position.x = -gap; b.position.x = gap;
        a.rotation.y = st * 0.5; a.rotation.x = st * 0.3;
        b.rotation.y = -st * 0.5; b.rotation.x = st * 0.2;
        // spark flash at contact
        const contact = clamp01((st - 2.5) / 0.35) * (1 - clamp01((st - 2.85) / 0.6));
        spark.material.opacity = contact * 0.9;
      }
    };
  };

  // ---- NEUTRON STAR ----
  visuals.neutronstar = function () {
    const group = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.8, 48, 48), new THREE.MeshBasicMaterial({ color: 0xdff0ff }));
    group.add(core);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowCyan, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.set(9, 9, 1); group.add(glow);
    // polar jets
    const jetMat = new THREE.MeshBasicMaterial({ color: 0x66c8ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    const jetUp = new THREE.Mesh(new THREE.ConeGeometry(0.5, 7, 24, 1, true), jetMat);
    jetUp.position.y = 4; const jetDn = jetUp.clone(); jetDn.position.y = -4; jetDn.rotation.z = Math.PI;
    const jets = new THREE.Group(); jets.add(jetUp); jets.add(jetDn); jets.rotation.z = 0.4; group.add(jets);
    return {
      group,
      update(st) {
        jets.rotation.y = st * 6.0; // fast spin
        const p = 1 + Math.sin(st * 10) * 0.12;
        glow.scale.set(9 * p, 9 * p, 1);
      }
    };
  };

  // ---- BLACK HOLE ----
  visuals.blackhole = function (params) {
    const group = new THREE.Group();
    const hole = new THREE.Mesh(new THREE.SphereGeometry(1.7, 48, 48), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    group.add(hole);
    // photon ring
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.05, 16, 120), new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    group.add(ring);
    // accretion disk
    const disk = new THREE.Mesh(
      new THREE.RingGeometry(1.95, 5.2, 120, 8),
      new THREE.MeshBasicMaterial({ map: diskTexture(), transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95 })
    );
    disk.rotation.x = Math.PI * 0.46; group.add(disk);
    const disk2 = disk.clone(); disk2.rotation.x = Math.PI * 0.46; disk2.rotation.z = 1.0; disk2.material = disk.material.clone(); disk2.material.opacity = 0.4; group.add(disk2);
    // infalling particles
    let particles = null;
    if (params && params.spaghetti) {
      const n = 500; const geo = new THREE.BufferGeometry(); const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const a = rnd() * Math.PI * 2, r = 4 + rnd() * 5; pos[i*3]=Math.cos(a)*r; pos[i*3+1]=(rnd()-0.5)*4; pos[i*3+2]=Math.sin(a)*r; }
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      particles = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffd089, size: 0.16, map: dotTex, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      group.add(particles);
    }
    group.rotation.z = 0.15;
    return {
      group,
      update(st) {
        disk.rotation.z = -st * 0.6; disk2.rotation.z = 1.0 - st * 0.9;
        if (particles) {
          const p = particles.geometry.attributes.position; const arr = p.array;
          for (let i = 0; i < arr.length; i += 3) {
            const x = arr[i], z = arr[i + 2]; const a = Math.atan2(z, x) + 0.02; let r = Math.hypot(x, z) - 0.012;
            if (r < 1.7) { const na = rnd() * Math.PI * 2, nr = 7 + rnd() * 2; arr[i] = Math.cos(na) * nr; arr[i + 2] = Math.sin(na) * nr; }
            else { arr[i] = Math.cos(a) * r; arr[i + 2] = Math.sin(a) * r; arr[i + 1] *= 0.995; }
          }
          p.needsUpdate = true;
        }
      }
    };
  };

  // ---- GALAXY ----
  visuals.galaxy = function (params) {
    const group = new THREE.Group();
    const n = 9000;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3); const col = new Float32Array(n * 3);
    const arms = 4;
    const cCore = new THREE.Color(0xfff0c0), cArm = new THREE.Color(0x5aa0ff);
    for (let i = 0; i < n; i++) {
      const r = Math.pow(rnd(), 0.6) * 9;
      const arm = Math.floor(rnd() * arms);
      const ang = r * 0.55 + arm * (Math.PI * 2 / arms) + (rnd() - 0.5) * 0.5;
      const x = Math.cos(ang) * r + (rnd() - 0.5) * 0.6;
      const z = Math.sin(ang) * r + (rnd() - 0.5) * 0.6;
      const y = (rnd() - 0.5) * (0.5 + 1.5 * Math.exp(-r * 0.4));
      pos[i*3]=x; pos[i*3+1]=y; pos[i*3+2]=z;
      const c = cCore.clone().lerp(cArm, clamp01(r / 8));
      col[i*3]=c.r; col[i*3+1]=c.g; col[i*3+2]=c.b;
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.18, map: dotTex, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
    group.add(pts);
    const coreGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowOrange, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    coreGlow.scale.set(6, 6, 1); group.add(coreGlow);
    group.rotation.x = -0.9;
    const pullback = !!(params && params.pullback);
    return {
      group,
      update(st, dur) {
        pts.rotation.y = st * 0.18;
        group.rotation.x = -0.9 + Math.sin(st * 0.2) * 0.05;
        if (pullback) { const k = easeInOutCubic(clamp01(st / (dur || 6))); group.scale.setScalar(lerp(1.0, 0.45, k)); }
      }
    };
  };

  // ---- STARFIELD (ozel sahne: warp) ----
  visuals.starfield = function (params) {
    const group = new THREE.Group();
    const warp = !!(params && params.warp);
    // extra dense streaks
    const n = 1400; const geo = new THREE.BufferGeometry(); const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i*3]=(rnd()-0.5)*80; pos[i*3+1]=(rnd()-0.5)*120; pos[i*3+2]=(rnd()-0.5)*120 - 20; }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xcfe0ff, size: warp ? 0.85 : 0.55, map: dotTex, transparent: true, opacity: 0.95, depthWrite: false }));
    group.add(pts);
    return {
      group,
      update(st) {
        const arr = pts.geometry.attributes.position.array;
        const sp = warp ? 0.9 : 0.25;
        for (let i = 2; i < arr.length; i += 3) { arr[i] += sp; if (arr[i] > 40) arr[i] -= 160; }
        pts.geometry.attributes.position.needsUpdate = true;
      }
    };
  };

  // ============================================================
  //  BUILD ALL SCENES
  // ============================================================
  const scenes = DATA.scenes.map((sc) => {
    const builder = visuals[sc.visual] || visuals.starfield;
    const v = builder(sc.params || {});
    v.group.visible = false;
    scene.add(v.group);
    return { def: sc, vis: v };
  });

  function activeIndex(t) {
    for (let i = 0; i < scenes.length; i++) if (t >= scenes[i].def.start && t < scenes[i].def.end) return i;
    return scenes.length - 1;
  }

  // ============================================================
  //  OVERLAY (motion graphics DOM)
  // ============================================================
  const ov = document.getElementById("overlay");
  ov.innerHTML = `
    <div class="grain"></div>
    <div class="vignette"></div>
    <div class="topbar">
      <div class="brand"><span class="dot"></span>${DATA.brand || "EVREN DOSYASI"}</div>
      <div class="progress" id="progress"></div>
    </div>
    <div class="headline-wrap"><div class="headline" id="headline"></div></div>
    <div class="caption-wrap"><div class="caption" id="caption"></div></div>
    <div class="flash" id="flash"></div>
  `;
  const elHeadline = document.getElementById("headline");
  const elCaption = document.getElementById("caption");
  const elFlash = document.getElementById("flash");
  const elProgress = document.getElementById("progress");
  // progress segments
  scenes.forEach(() => { const s = document.createElement("span"); s.className = "seg"; elProgress.appendChild(s); });
  const segs = elProgress.querySelectorAll(".seg");

  let lastHeadline = -1;
  function updateOverlay(t) {
    const idx = activeIndex(t);
    const sc = scenes[idx].def;
    const st = t - sc.start;
    const dur = sc.end - sc.start;

    // progress
    segs.forEach((s, i) => {
      if (i < idx) s.style.setProperty("--p", "100%");
      else if (i === idx) s.style.setProperty("--p", (clamp01(st / dur) * 100).toFixed(1) + "%");
      else s.style.setProperty("--p", "0%");
    });

    // headline (kinetic)
    if (idx !== lastHeadline) {
      elHeadline.textContent = sc.headline || "";
      elHeadline.classList.toggle("cta", !!sc.cta);
      // otomatik sigdirma: uzun basliklarda font kucultulur
      let fs = sc.cta ? 104 : 128;
      elHeadline.style.fontSize = fs + "px";
      let guard = 0;
      while ((elHeadline.scrollWidth > 980 || elHeadline.scrollHeight > 560) && fs > 50 && guard++ < 50) {
        fs -= 4;
        elHeadline.style.fontSize = fs + "px";
      }
      lastHeadline = idx;
    }
    const inA = easeOutBack(clamp01(st / 0.55));
    const outA = 1 - smooth(dur - 0.45, dur, st);
    const appear = clamp01(inA) * outA;
    elHeadline.style.opacity = appear.toFixed(3);
    const ty = lerp(40, 0, clamp01(inA)) + lerp(0, -18, 1 - outA);
    const blur = lerp(14, 0, clamp01(st / 0.5));
    elHeadline.style.transform = `translateY(${ty.toFixed(1)}px) scale(${lerp(0.9, 1, clamp01(inA)).toFixed(3)})`;
    elHeadline.style.filter = `blur(${Math.max(0, blur).toFixed(1)}px)`;

    // caption (altyazi)
    let cap = "";
    for (const c of DATA.captions) { if (t >= c.start && t < c.end) { cap = c.text; break; } }
    if (elCaption.textContent !== cap) elCaption.textContent = cap;
    elCaption.style.opacity = cap ? "1" : "0";

    // flash transition near scene boundary
    let flash = 0;
    for (let i = 1; i < scenes.length; i++) {
      const b = scenes[i].def.start;
      flash = Math.max(flash, (1 - clamp01(Math.abs(t - b) / 0.18)) * 0.8);
    }
    elFlash.style.opacity = flash.toFixed(3);
  }

  // ============================================================
  //  MAIN RENDER FRAME
  // ============================================================
  window.renderFrame = function (t) {
    const idx = activeIndex(t);
    // starfield drift (global)
    starsFar.rotation.y = t * 0.006;
    starsNear.rotation.y = t * 0.012;
    starsNear.rotation.x = Math.sin(t * 0.05) * 0.03;

    // show only active visual
    scenes.forEach((s, i) => { s.vis.group.visible = (i === idx); });
    const cur = scenes[idx];
    const st = t - cur.def.start;
    const dur = cur.def.end - cur.def.start;

    // entrance zoom punch per scene + gentle drift
    const punch = lerp(1.14, 1.0, easeOutCubic(clamp01(st / 0.6)));
    cur.vis.group.scale.setScalar((cur.vis.group.userData.baseScale || 1)); // reset handled inside some
    // camera subtle orbit
    const driftX = Math.sin(t * 0.12) * 0.5;
    const driftY = Math.cos(t * 0.09) * 0.35;
    camera.position.set(driftX, driftY, 14 * punch);
    camera.lookAt(0, 0, 0);

    cur.vis.update(st, dur);

    renderer.render(scene, camera);
    updateOverlay(t);
  };

  // first frame + ready flag
  window.renderFrame(0);
  window.__READY__ = true;
})();
