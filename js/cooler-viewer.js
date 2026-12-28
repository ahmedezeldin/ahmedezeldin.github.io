// Shared 3D viewer for the Medicine Cooler design, used by the homepage hero and the case study.
// The model is built from primitives; three.js is only fetched when createViewer() is called.

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const isArabic = () => document.documentElement.lang === 'ar';

let webgl;
export function hasWebGL() {
  if (webgl === undefined) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      webgl = !!gl;
      gl?.getExtension('WEBGL_lose_context')?.loseContext(); // only a test, so free it straight away
    } catch { webgl = false; }
  }
  return webgl;
}

// Views: 0 assembled, 1 enclosure, 2 cooling stage, 3 electronics, 4 control logic, 5 everything exploded.
const STEPS = 6;

// canvas: where to draw. labelLayer, hud: optional overlays. follow: turn gently with the pointer.
// onTurn: called once, the first time the visitor turns the model. onLost: the graphics context went away.
export async function createViewer({ canvas, labelLayer = null, hud = null, follow = false, onTurn = null, onLost = null }) {
  const THREE = await import('three');
  const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js');
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  // Standard screens get a little supersampling for cleaner edges; dense ones are capped.
  renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio, 1.5), 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 400);

  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(10, 30, 16);
  key.castShadow = true;
  const shadowSize = window.matchMedia('(pointer: coarse)').matches ? 1024 : 2048;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(key.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 90 });
  key.shadow.bias = -0.0004;
  key.shadow.radius = 9;
  scene.add(key);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f96, 0.5));
  const rim = new THREE.DirectionalLight(0xffffff, 0.7);
  rim.position.set(-18, 14, -16);
  scene.add(rim);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.09 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Soft contact shadow: a blurred footprint that widens and fades as the parts lift away.
  const blot = document.createElement('canvas');
  blot.width = blot.height = 256;
  const bg = blot.getContext('2d');
  const grad = bg.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, a] of [[0, 0.5], [0.45, 0.42], [0.7, 0.16], [0.88, 0.04], [1, 0]]) grad.addColorStop(at, `rgba(18,20,24,${a})`);
  bg.fillStyle = grad; bg.fillRect(0, 0, 256, 256);
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blot), transparent: true, depthWrite: false, toneMapped: false }));
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.01;

  // ---------- Materials ----------
  const pla = (color, rough = 0.58) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });
  const M = {
    orange: pla(0xD27A2C), teal: pla(0x4D8481), graphite: pla(0x2E3338, 0.5), grey: pla(0x8E959C),
    black: pla(0x1C1F23, 0.45),
    liner: new THREE.MeshStandardMaterial({ color: 0xEEF1F4, roughness: 0.45, emissive: 0x5aa9ff, emissiveIntensity: 0 }),
    foil: new THREE.MeshStandardMaterial({ color: 0xC9CED4, metalness: 0.45, roughness: 0.36 }),
    alu: new THREE.MeshStandardMaterial({ color: 0xBFC5CC, metalness: 0.5, roughness: 0.34 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xD5D9DE, metalness: 1, roughness: 0.22 }),
    ceramic: pla(0xF3F1EC, 0.7),
    pcbBlack: pla(0x16181C, 0.5), pcbBlue: pla(0x1F4FAF, 0.5), relayBlue: pla(0x2C6FD8, 0.35),
    terminal: pla(0x2F9E5B, 0.5), wireRed: pla(0xC0392B, 0.5), wireBlack: pla(0x1A1A1A, 0.5),
    glass: new THREE.MeshStandardMaterial({ color: 0xDDEBFA, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.35 }),
    fluid: new THREE.MeshStandardMaterial({ color: 0xBFE0FF, roughness: 0.1, transparent: true, opacity: 0.55 }),
    cap: pla(0xE07A1F, 0.4),
    slot: pla(0x0E1013, 0.8),
  };

  const box = (w, h, d, mat, r = 0.12) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), mat);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  };
  const at = (obj, x, y, z) => { obj.position.set(x, y, z); return obj; };
  const cyl = (r, h, mat, seg = 28) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  };

  // Open-top box made of a floor and four walls.
  function openBox(w, h, d, t, mat) {
    const g = new THREE.Group();
    g.add(at(box(w, t, d, mat), 0, t / 2, 0));
    g.add(at(box(t, h, d, mat), -w / 2 + t / 2, h / 2, 0));
    g.add(at(box(t, h, d, mat), w / 2 - t / 2, h / 2, 0));
    g.add(at(box(w - 2 * t, h, t, mat), 0, h / 2, d / 2 - t / 2));
    g.add(at(box(w - 2 * t, h, t, mat), 0, h / 2, -d / 2 + t / 2));
    return g;
  }

  // Half of the two-tone outer shell, split down the middle like the printed parts.
  function shellHalf(side, mat) {
    const g = new THREE.Group();
    const s = side; // -1 left, +1 right
    g.add(at(box(W / 2, T, D, mat), s * W / 4, T / 2, 0));
    g.add(at(box(T, H, D, mat), s * (W / 2 - T / 2), H / 2, 0));
    g.add(at(box(W / 2 - T, H, T, mat), s * (W / 4 - T / 2), H / 2, D / 2 - T / 2));
    g.add(at(box(W / 2 - T, H, T, mat), s * (W / 4 - T / 2), H / 2, -D / 2 + T / 2));
    return g;
  }

  // ---------- Model (units ≈ cm) ----------
  const W = 14, H = 12, D = 14, T = 0.6;
  const rig = new THREE.Group();
  scene.add(rig);
  rig.add(contact);

  const parts = {};
  const add = (name, obj) => { parts[name] = obj; rig.add(obj); obj.userData.base = obj.position.clone(); return obj; };

  add('shellL', shellHalf(-1, M.orange));
  add('shellR', shellHalf(1, M.teal));

  const insW = W - 2 * T - 0.05, insD = D - 2 * T - 0.05, insT = 0.75;
  add('insulation', at(openBox(insW, H - T - 0.3, insD, insT, M.foil), 0, T, 0));

  // Liner with its contents: medication vials, temperature probe and the cold plate.
  const liner = new THREE.Group();
  const lW = insW - 2 * insT - 0.1, lD = insD - 2 * insT - 0.1;
  liner.add(openBox(lW, H - T - insT - 0.4, lD, 0.35, M.liner));
  for (let i = 0; i < 3; i++) {
    const v = new THREE.Group();
    v.add(at(cyl(0.75, 3.4, M.glass), 0, 1.7, 0));
    v.add(at(cyl(0.62, 2.4, M.fluid), 0, 1.3, 0));
    v.add(at(cyl(0.6, 0.6, M.cap), 0, 3.7, 0));
    v.position.set(-2.2 + i * 2.0, 0.35, -0.6 + (i % 2) * 1.4);
    liner.add(v);
  }
  const probe = at(cyl(0.22, 2.6, M.steel), 1.2, 0.9, 2.6);
  probe.rotation.z = Math.PI / 2;
  liner.add(probe);
  const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.1, 0.9, 2.6), new THREE.Vector3(-1.4, 1.2, 2.9),
    new THREE.Vector3(-lW / 2 + 0.6, 3.5, 2.2), new THREE.Vector3(-lW / 2 + 0.25, 6.5, 1.5)
  ]), 40, 0.09, 8), M.wireBlack);
  cable.castShadow = true;
  liner.add(cable);
  const coldPlate = at(box(0.35, 4, 4, M.alu, 0.05), lW / 2 - 0.4, 5.2, 0);
  liner.add(coldPlate);
  add('liner', at(liner, 0, T + insT, 0));
  parts.probe = probe; parts.vials = liner.children[2];

  // Lid: printed cap with an insulating layer underneath and a grip.
  const lid = new THREE.Group();
  lid.add(at(box(W + 0.3, 1.0, D + 0.3, M.graphite, 0.25), 0, 0.5, 0));
  lid.add(at(box(insW - 0.2, 0.5, insD - 0.2, M.foil, 0.05), 0, -0.25, 0));
  lid.add(at(box(5, 0.5, 1.4, M.graphite, 0.25), 0, 1.2, 0));
  add('lid', at(lid, 0, H, 0));

  // Peltier stack on the right wall: module, heat sink, fan.
  const peltier = new THREE.Group();
  peltier.add(box(0.45, 4, 4, M.ceramic, 0.04));
  const lead = (mat, z) => {
    const w = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -2, z), new THREE.Vector3(0.4, -3, z), new THREE.Vector3(0.6, -4.2, z * 2)
    ]), 16, 0.07, 6), mat);
    w.castShadow = true; return w;
  };
  peltier.add(lead(M.wireRed, 0.6), lead(M.wireBlack, -0.6));
  add('peltier', at(peltier, W / 2 + 0.23, 6, 0));

  const sink = new THREE.Group();
  sink.add(at(box(0.6, 7.4, 7.4, M.alu, 0.06), 0, 0, 0));
  for (let i = 0; i < 11; i++) sink.add(at(box(2.3, 7.2, 0.16, M.alu, 0.03), 1.4, 0, -3.5 + i * 0.7));
  add('sink', at(sink, W / 2 + 0.75, 6, 0));

  const fan = new THREE.Group();
  const frameT = 0.75;
  fan.add(at(box(2.4, frameT, 8, M.black, 0.1), 0, 4 - frameT / 2, 0));
  fan.add(at(box(2.4, frameT, 8, M.black, 0.1), 0, -4 + frameT / 2, 0));
  fan.add(at(box(2.4, 8, frameT, M.black, 0.1), 0, 0, 4 - frameT / 2));
  fan.add(at(box(2.4, 8, frameT, M.black, 0.1), 0, 0, -4 + frameT / 2));
  const hub = cyl(1.3, 2.0, M.black); hub.rotation.z = Math.PI / 2; fan.add(hub);
  const blades = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const b = box(0.12, 2.6, 1.3, M.black, 0.05);
    b.position.y = 2.2; b.rotation.y = 0.45;
    const arm = new THREE.Group(); arm.add(b); arm.rotation.x = (i / 7) * Math.PI * 2;
    blades.add(arm);
  }
  fan.add(blades);
  for (const r of [1.7, 2.7, 3.6]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.06, 6, 48), M.steel);
    ring.rotation.y = Math.PI / 2; ring.position.x = 1.25; fan.add(ring);
  }
  add('fan', at(fan, W / 2 + 4.45, 6, 0));

  // Electronics pod bonded to the left wall: black tray + grey control-unit cover with the OLED.
  const podW = 5, podX = -W / 2 - podW / 2 - 0.02;
  add('tray', at(openBox(podW, 5, 12, 0.45, M.black), podX, 0, 0));

  const cover = new THREE.Group();
  cover.add(box(podW, 4, 12, M.grey, 0.3));
  for (let i = 0; i < 2; i++) {
    const slot = box(0.1, 0.45, 6.5, M.slot, 0.08);
    slot.position.set(-podW / 2 - 0.01, -0.6 - i * 1.1, 1.8);
    cover.add(slot);
  }
  // OLED module window on the outward face.
  const oledCanvas = document.createElement('canvas');
  oledCanvas.width = 512; oledCanvas.height = 256;
  const oledTex = new THREE.CanvasTexture(oledCanvas);
  oledTex.colorSpace = THREE.SRGBColorSpace;
  const oled = new THREE.Group();
  oled.add(box(0.2, 2.9, 3.0, M.pcbBlue, 0.04));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.45),
    new THREE.MeshBasicMaterial({ map: oledTex, toneMapped: false }));
  screen.rotation.y = -Math.PI / 2;
  screen.position.x = -0.11;
  oled.add(screen);
  oled.position.set(-podW / 2 - 0.02, 0.3, -3.2);
  cover.add(oled);
  add('cover', at(cover, podX, 7, 0));

  // Components inside the tray.
  const esp = new THREE.Group();
  esp.add(box(2.8, 0.16, 5.4, M.pcbBlack, 0.04));
  esp.add(at(box(1.7, 0.32, 1.9, M.steel, 0.04), 0, 0.22, -1.2));
  esp.add(at(box(0.9, 0.3, 0.6, M.steel, 0.05), 0, 0.2, 2.55));
  esp.add(at(box(0.25, 0.5, 4.6, M.black, 0.03), -1.25, -0.3, 0.2));
  esp.add(at(box(0.25, 0.5, 4.6, M.black, 0.03), 1.25, -0.3, 0.2));
  add('esp', at(esp, podX, 1.3, -2.4));

  const relay = new THREE.Group();
  relay.add(box(1.9, 0.16, 4.2, M.pcbBlue, 0.04));
  relay.add(at(box(1.5, 1.5, 1.9, M.relayBlue, 0.08), 0, 0.85, -0.6));
  relay.add(at(box(1.1, 0.9, 1.5, M.terminal, 0.06), 0, 0.55, 1.4));
  const relayLed = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0x551111, emissive: 0xff2a2a, emissiveIntensity: 0 }));
  relayLed.position.set(0.6, 0.18, 0.4);
  relay.add(relayLed);
  add('relay', at(relay, podX, 1.0, 3.0));

  const buzzer = new THREE.Group();
  buzzer.add(cyl(0.6, 0.8, M.black));
  buzzer.add(at(cyl(0.12, 0.05, M.slot, 12), 0, 0.42, 0));
  add('buzzer', at(buzzer, podX + 1.2, 1.2, 0.6));

  // ---------- Exploded offsets per step (rig-local) ----------
  const OFF = {
    // Enclosure layers lift out of the shell as a vertical stack.
    insulation: { 1: [0, 7.5, 0], 5: [0, 7, 0] },
    liner:      { 1: [0, 15.5, 0], 5: [0, 14, 0] },
    lid:        { 1: [0, 25, -1], 5: [0, 21.5, 0] },
    peltier:    { 2: [3.2, 0, 0], 5: [2.2, 0, 0] },
    sink:       { 2: [7.0, 0, 0], 5: [4.6, 0, 0] },
    fan:        { 2: [12.0, 0, 0], 5: [7.6, 0, 0] },
    tray:       { 3: [-3.5, 0, 0], 5: [-2.5, 0, 0] },
    cover:      { 3: [-3.5, 9.5, 0], 5: [-2.5, 8.5, 0] },
    esp:        { 3: [-3.5, 5.6, -1.6], 5: [-2.5, 5.2, -1.2] },
    relay:      { 3: [-3.5, 5.6, 1.4], 5: [-2.5, 5.2, 1.2] },
    buzzer:     { 3: [-4.7, 3.0, -0.6], 5: [-3.7, 4.2, -0.4] },
  };

  // Camera + model orientation keyframes per step.
  const KF = {
    rot:  [0.72, 0.35, -0.3, 1.15, 1.2, 0.66],
    elev: [0.46, 0.75, 0.4, 0.45, 0.3, 0.42],
  };

  // Labels anchored to parts.
  const LABELS = [
    { part: 'lid', step: 1, en: 'Insulated lid', ar: 'غطاء معزول', dy: 1.6 },
    { part: 'shellL', step: 1, en: 'Printed outer shell', ar: 'الغلاف الخارجي المطبوع', dx: 17, dy: 1, dz: 6 },
    { part: 'insulation', step: 1, en: 'Insulation layer', ar: 'طبقة العزل', dx: -14, dy: 9, dz: 2 },
    { part: 'liner', step: 1, en: 'Inner liner', ar: 'البطانة الداخلية', dx: -14, dy: 6, dz: 2 },
    { part: 'peltier', step: 2, en: 'Peltier module', ar: 'وحدة بلتييه', dy: -2.6 },
    { part: 'sink', step: 2, en: 'Heat sink', ar: 'مشتت الحرارة', dx: 1.4, dy: 6.6 },
    { part: 'fan', step: 2, en: 'Fan', ar: 'المروحة', dy: 4.8 },
    { part: 'cover', step: 3, en: 'Control unit + OLED', ar: 'وحدة التحكم + شاشة OLED', dy: 2.6 },
    { part: 'esp', step: 3, en: 'ESP32', ar: 'ESP32', dy: 1.0 },
    { part: 'relay', step: 3, en: 'Relay', ar: 'المرحّل', dy: 2.2 },
    { part: 'buzzer', step: 3, en: 'Buzzer', ar: 'الصفارة', dy: -0.9, dx: -0.6 },
    { part: 'tray', step: 3, en: 'Electronics bay', ar: 'حجيرة الإلكترونيات', dx: -2.6, dy: -0.6 },
  ];
  const labelEls = (labelLayer ? LABELS : []).map(l => {
    const el = document.createElement('div');
    el.className = 'x-label';
    labelLayer.appendChild(el);
    return el;
  });
  function setLabelText() {
    const ar = document.documentElement.lang === 'ar';
    labelEls.forEach((el, i) => { const l = LABELS[i]; el.textContent = ar ? l.ar : l.en; });
  }
  setLabelText();
  new MutationObserver(() => { setLabelText(); dirty = true; if (!running) draw(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

  // Readable mirror of the OLED for the control-logic step.
  let lastHud = '';
  function updateHud(temp, on) {
    if (!hud) return;
    const t = isArabic()
      ? { temp: 'القراءة (محاكاة)', cutoff: 'حد التشغيل', relay: 'خرج المرحّل', buzzer: 'الصفارة', on: 'يعمل', off: 'متوقف' }
      : { temp: 'Reading (simulated)', cutoff: 'Cutoff', relay: 'Relay output', buzzer: 'Buzzer', on: 'On', off: 'Off' };
    const state = `<b class="${on ? 'on' : ''}">${on ? t.on : t.off}</b>`;
    const html =
      `<div><span>${t.temp}</span><b dir="ltr">${temp.toFixed(1)} °C</b></div>` +
      `<div><span>${t.cutoff}</span><b dir="ltr">${CUTOFF.toFixed(1)} °C</b></div>` +
      `<div><span>${t.relay}</span>${state}</div>` +
      `<div><span>${t.buzzer}</span>${state}</div>`;
    if (html !== lastHud) { hud.innerHTML = html; lastHud = html; }
  }

  // ---------- OLED ----------
  const CUTOFF = 20; // tempCutoff in medicine_cooler.ino
  let lastOled = '';
  // Same four lines the firmware prints.
  function drawOled(temp, on) {
    const sig = temp.toFixed(1) + on;
    if (sig === lastOled) return;
    lastOled = sig;
    const g = oledCanvas.getContext('2d');
    const mono = 'ui-monospace, Menlo, Consolas, monospace';
    g.fillStyle = '#02060a'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#5fd0ff';
    g.font = `600 38px ${mono}`; g.fillText('Medicine Cooler', 22, 46);
    g.font = `700 78px ${mono}`; g.fillText(temp.toFixed(1) + ' C', 22, 128);
    g.font = `600 34px ${mono}`;
    g.fillText('Cutoff: ' + CUTOFF.toFixed(1) + ' C', 22, 184);
    g.fillText('STATUS: ' + (on ? 'COOLING ON' : 'OFF / SAFE'), 22, 232);
    oledTex.needsUpdate = true;
  }

  // ---------- Animation ----------
  // One weight per step, always summing to 1; the selected step eases to 1 and the rest to 0.
  let step = 0, loopT = 0;
  let yaw = 0, spin = 0;               // dragged turn, and its leftover momentum
  let aimX = 0, aimY = 0, leanX = 0, leanY = 0; // pointer response, eased
  const w = [1, 0, 0, 0, 0, 0];
  const mix = arr => arr.reduce((sum, val, i) => sum + val * w[i], 0);
  let dirty = true, running = false, isOpen = false, moved = true, onScreen = true, last = 0;
  const v = new THREE.Vector3(), lookAt = new THREE.Vector3(), Y_AXIS = new THREE.Vector3(0, 1, 0);
  const camDir = new THREE.Vector3(), bounds = new THREE.Box3(), centre = new THREE.Vector3(), corner = new THREE.Vector3();

  // Camera distance change needed for the model to just fill the given half-width/height.
  // Sized from the circle the model sweeps, so turning it never changes its scale.
  let radius = 1;
  function fitScale(xLim, yLim) {
    camera.updateMatrixWorld();
    let s = 0;
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        corner.set(lookAt.x + x * radius, y, lookAt.z + z * radius).project(camera);
        s = Math.max(s, Math.abs(corner.x) / xLim, Math.abs(corner.y) / yLim);
      }
    }
    return s;
  }
  function measure() {
    rig.rotation.set(0, 0, 0);
    contact.visible = false;
    rig.updateMatrixWorld(true);
    bounds.makeEmpty();
    for (const obj of Object.values(parts)) if (obj.parent === rig) bounds.expandByObject(obj);
    contact.visible = true;
    bounds.getCenter(centre);
    radius = (follow ? 0.92 : 1.04) * Math.hypot(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z) / 2;
    contact.position.set(centre.x, 0.01, centre.z);
    contact.scale.set((bounds.max.x - bounds.min.x) * 1.3, D * 1.75, 1);
    contact.material.opacity = 1 - 0.35 * (w[1] + w[5]);
  }

  let homing = false;                  // ease a dragged turn back to the view's own angle
  function setStep(i, instant = false) {
    settleIntro();
    step = i; loopT = 0; spin = 0; dirty = moved = true;
    if (instant) w.forEach((_, k) => { w[k] = k === i ? 1 : 0; });
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); homing = true;
    wake();
  }

  // Introduction: one slow swing out and back, so the object reads as something you can turn.
  const INTRO = 2.4;
  let introT = -1, swing = 0;
  function settleIntro() { if (introT >= 0) { yaw += swing; swing = 0; introT = -1; } }
  let turned = false;
  function noteTurn() { if (!turned) { turned = true; onTurn?.(); } }

  function update(dt) {
    for (const [name, steps] of Object.entries(OFF)) {
      const obj = parts[name], b = obj.userData.base;
      let x = 0, y = 0, z = 0;
      for (const [s, o] of Object.entries(steps)) { x += o[0] * w[s]; y += o[1] * w[s]; z += o[2] * w[s]; }
      obj.position.set(b.x + x, b.y + y, b.z + z);
    }
    if (moved) { measure(); moved = false; }

    // Control logic: the firmware's single 20 °C cutoff, driven by a simulated falling reading.
    let temp = 21.9;
    if (step === 4) {
      loopT += dt;
      if (!reduceMotion.matches) temp = 24 - 6 * Math.min(1, Math.max(0, (loopT - 1) / 7));
    }
    const on = temp > CUTOFF;
    drawOled(temp, on);
    updateHud(temp, on);
    relayLed.material.emissiveIntensity = on ? 2.2 : 0;

    // Frame the whole model whatever its exploded shape, then lean in on the display for the last view.
    rig.rotation.y = mix(KF.rot) + yaw + swing + leanX;
    rig.updateMatrixWorld(true);
    lookAt.copy(centre).applyAxisAngle(Y_AXIS, rig.rotation.y);
    camDir.set(0, mix(KF.elev) + leanY, 1).normalize();
    let dist = 80;
    for (let i = 0; i < 3; i++) {
      camera.position.copy(camDir).multiplyScalar(dist).add(lookAt);
      camera.lookAt(lookAt);
      // Centre what is actually visible: the near bottom edge and the far top edge.
      camera.updateMatrixWorld();
      const low = corner.set(lookAt.x, bounds.min.y, lookAt.z + radius).project(camera).y;
      const high = corner.set(lookAt.x, bounds.max.y, lookAt.z - radius).project(camera).y;
      const shift = (low + high) / 2 * dist * Math.tan(camera.fov * Math.PI / 360);
      lookAt.y += shift; camera.position.y += shift;
      dist *= fitScale(follow ? 0.95 : 0.9, 0.94);
    }
    lookAt.lerp(parts.cover.getWorldPosition(v), 0.6 * w[4]);
    camera.position.copy(camDir).multiplyScalar(dist * (1 - 0.25 * w[4])).add(lookAt);
    camera.lookAt(lookAt);

    // Labels.
    const rect = labelEls.length && canvas.getBoundingClientRect();
    labelEls.forEach((el, i) => {
      const l = LABELS[i];
      const on = w[l.step] > 0.75;
      el.classList.toggle('is-on', on);
      parts[l.part].getWorldPosition(v);
      v.add(new THREE.Vector3(l.dx || 0, l.dy || 0, l.dz || 0).applyAxisAngle(Y_AXIS, rig.rotation.y));
      v.project(camera);
      const half = el.offsetWidth / 2 + 6;
      const x = Math.min(Math.max((v.x * 0.5 + 0.5) * rect.width, half), rect.width - half), y = (-v.y * 0.5 + 0.5) * rect.height;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    });

    return step === 4 && !reduceMotion.matches && loopT < 8.2;
  }

  function resize() {
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch) return;
    renderer.setSize(cw, ch, false);
    camera.aspect = cw / ch;
    camera.updateProjectionMatrix();
    dirty = true;
    draw();
  }
  function draw() { update(0); renderer.render(scene, camera); }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.5, (now - last) / 1000); last = now;
    const k = reduceMotion.matches ? 1 : 1 - Math.exp(-dt * 6);
    let moving = false;
    for (let i = 0; i < STEPS; i++) {
      const d = (i === step ? 1 : 0) - w[i];
      if (Math.abs(d) > 0.0008) { w[i] += d * k; moving = true; }
      else w[i] = i === step ? 1 : 0;
    }
    if (moving) moved = true;
    // Leftover spin after a drag, and the lean towards the pointer.
    if (dragX === null && Math.abs(spin) > 0.0005) { yaw += spin * dt * 60; spin *= Math.exp(-dt * 4); moving = true; }
    if (homing) { yaw += (0 - yaw) * k; moving = true; if (Math.abs(yaw) < 0.001) { yaw = 0; homing = false; } }
    const dx = aimX - leanX, dy = aimY - leanY;
    if (Math.abs(dx) + Math.abs(dy) > 0.0005) { const e = 1 - Math.exp(-dt * 3.5); leanX += dx * e; leanY += dy * e; moving = true; }
    if (introT >= 0) {
      introT += Math.min(dt, 0.05);
      if (introT >= INTRO) { introT = -1; swing = 0; } else swing = -0.5 * Math.sin(Math.PI * introT / INTRO) ** 2;
      moving = true;
    }
    const playing = update(dt);
    dirty = false;
    renderer.render(scene, camera);
    // Stop asking for frames once everything has settled; wake() starts again.
    if (moving || playing) requestAnimationFrame(frame); else running = false;
  }
  function wake() {
    if (running || !isOpen || !onScreen) return;
    running = true; last = performance.now(); requestAnimationFrame(frame);
  }
  new IntersectionObserver(entries => {
    onScreen = entries[entries.length - 1].isIntersecting;
    if (onScreen) wake(); else running = false;
  }).observe(canvas);

  // Drag sideways to turn the model; vertical swipes still scroll the page.
  let dragX = null, travelled = 0;
  canvas.addEventListener('pointerdown', e => {
    if (e.button) return;
    settleIntro();
    dragX = e.clientX; travelled = 0; spin = 0; homing = false;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (dragX === null) return;
    const dx = e.clientX - dragX;
    // A finger has to travel a little first, so starting to scroll doesn't nudge the model.
    if (e.pointerType === 'touch' && !travelled && Math.abs(dx) < 6) return;
    travelled += Math.abs(dx); dragX = e.clientX;
    const turn = dx * 0.008;
    yaw += turn; spin = reduceMotion.matches ? 0 : turn * 0.6; dirty = true;
    if (travelled > 24) noteTurn();
    wake();
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { dragX = null; wake(); });
  canvas.addEventListener('webglcontextlost', () => { isOpen = running = false; onLost?.(); });

  // The model leans a few degrees towards a mouse anywhere on the page's first screen.
  if (follow && !reduceMotion.matches && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    window.addEventListener('pointermove', e => {
      if (!onScreen || dragX !== null) return;
      const r = canvas.getBoundingClientRect();
      const nx = (e.clientX - r.left - r.width / 2) / window.innerWidth, ny = (e.clientY - r.top - r.height / 2) / window.innerHeight;
      aimX = Math.max(-1, Math.min(1, nx)) * 0.32;
      aimY = Math.max(-1, Math.min(1, ny)) * 0.12;
      wake();
    }, { passive: true });
  }

  new ResizeObserver(resize).observe(canvas);
  resize();
  return {
    setView: setStep,
    turn(amount) { settleIntro(); homing = false; yaw += amount; dirty = true; noteTurn(); wake(); },
    intro() { if (!reduceMotion.matches && !turned && step === 0) { introT = 0; wake(); } },
    open() { isOpen = true; dirty = true; wake(); },
    stop() { isOpen = running = false; },
  };
}
