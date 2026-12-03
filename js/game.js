import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';

// Heading lives in one place. yaw 0 faces world -Z (Three.js object forward).
// A / left stick increases yaw, which is a left turn when facing -Z.
function forwardXZ(yaw) {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}
function rightXZ(yaw) {
  const f = forwardXZ(yaw);
  return { x: -f.z, z: f.x };
}
function yawToFace(dx, dz) {
  return Math.atan2(-dx, -dz);
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function hypot(x, z) { return Math.hypot(x, z); }

function assertFrameMath() {
  const f = forwardXZ(0);
  const r = rightXZ(0);
  if (Math.abs(f.x) > 1e-6 || Math.abs(f.z + 1) > 1e-6) throw new Error('forward yaw 0');
  if (Math.abs(r.x - 1) > 1e-6 || Math.abs(r.z) > 1e-6) throw new Error('right yaw 0');
  const f2 = forwardXZ(Math.PI / 2);
  const r2 = rightXZ(Math.PI / 2);
  if (f2.x > -0.99 || Math.abs(f2.z) > 1e-6) throw new Error('forward yaw 90');
  if (Math.abs(r2.x) > 1e-6 || r2.z > -0.99) throw new Error('right yaw 90');
}

const params = new URLSearchParams(location.search);
const SELFTEST = params.has('selftest');
const SKIP_TITLE = SELFTEST || params.has('skiptitle');
const DEBUG = params.has('debug');

const STEP = 40;
const ROAD_HALF = 6;
const ROADS = [];
for (let i = -5; i <= 5; i++) ROADS.push(i * STEP);

const MISSIONS = [
  { id: 'vault', name: 'Central Bank Vault Smash', type: 'vault', payout: 2800, stars: 5, x: 160, z: 80, blurb: 'Ram the vault door, then grab the bags.' },
  { id: 'convoy', name: 'Armored Convoy Intercept', type: 'convoy', payout: 1800, stars: 3, x: -160, z: 80, blurb: 'Run the armored truck off its route.' },
  { id: 'diamond', name: 'Diamond Store Smash-and-Grab', type: 'diamond', payout: 1600, stars: 3, x: -160, z: -160, blurb: 'Break the glass and pocket the stones.' },
  { id: 'atm', name: 'Cyber-ATM Hack & Haul', type: 'atm', payout: 900, stars: 2, x: 80, z: 160, blurb: 'Stay in the ring for 15 seconds.' },
  { id: 'vip', name: 'VIP Witness Escape', type: 'vip', payout: 2200, stars: 4, x: -160, z: -40, drop: { x: 80, z: -160 }, blurb: 'Pick up the witness and deliver them.' },
  { id: 'museum', name: 'Art Museum Laser Heist', type: 'museum', payout: 2000, stars: 3, x: 160, z: 160, blurb: 'Hold the safe pocket between the lasers.' },
  { id: 'casino', name: 'Casino Chip Hijack', type: 'casino', payout: 1500, stars: 2, x: -80, z: 160, blurb: 'Scoop every chip around the casino.' },
  { id: 'race', name: 'Street Race Syndicate Takeover', type: 'race', payout: 1200, stars: 1, x: -80, z: -80, blurb: 'Hit every gate before the clock dies.', points: [
    { x: -80, z: -80 }, { x: 80, z: -80 }, { x: 160, z: 0 }, { x: 80, z: 80 }, { x: -80, z: 0 },
  ] },
  { id: 'gold', name: 'Gold Bullion Train Depot Raid', type: 'gold', payout: 2400, stars: 4, x: 200, z: -80, blurb: 'Snatch the bullion off the sliding flatbed.' },
  { id: 'lab', name: 'Secret Tech Lab Blueprint Theft', type: 'lab', payout: 2100, stars: 3, x: -160, z: 160, blurb: 'Hold the download. Leaving resets it.' },
  { id: 'harbor', name: 'Harbor Contraband Pickup', type: 'harbor', payout: 1700, stars: 3, x: 0, z: -200, blurb: 'Grab the crate at the dock.' },
  { id: 'turf', name: 'Rival Crew Turf Sabotage', type: 'turf', payout: 1400, stars: 2, x: 80, z: -160, blurb: 'Ram all three rival caches.', points: [
    { x: 80, z: -160 }, { x: 160, z: -160 }, { x: 160, z: -80 },
  ] },
];

const UPGRADES = [
  { id: 'speed', name: 'Top Speed', max: 5, costs: [400, 700, 1100, 1700, 2500], desc: 'Higher top end and a touch more pull.' },
  { id: 'handle', name: 'Drift Handling', max: 5, costs: [350, 650, 1000, 1500, 2200], desc: 'Sharper steering and cleaner drifts.' },
  { id: 'armor', name: 'Armor Plating', max: 5, costs: [400, 750, 1200, 1800, 2600], desc: 'More hit points. Fills the bar on buy.' },
  { id: 'nitro', name: 'Nitro Capacity', max: 5, costs: [300, 600, 950, 1400, 2000], desc: 'Bigger bottle and faster recharge.' },
  { id: 'rate', name: 'Turret Fire Rate', max: 5, costs: [450, 800, 1300, 1900, 2700], desc: 'The roof gun cycles faster.' },
  { id: 'damage', name: 'Turret Damage', max: 5, costs: [450, 800, 1300, 1900, 2700], desc: 'Rounds punch harder.' },
  { id: 'repair', name: 'Repair Kit', max: 5, costs: [250, 500, 800, 1200, 1700], desc: 'You own a kit. Upgrades cut the cooldown.' },
  { id: 'emp', name: 'EMP Shockwave', max: 5, costs: [800, 600, 900, 1300, 1800], desc: 'First buy unlocks the blast.' },
  { id: 'bribe', name: 'Bribe / Scanner', max: 5, costs: [700, 550, 850, 1200, 1700], desc: 'Drop one star. Upgrades cut the cooldown.' },
];

const PAINTS = {
  stock: { name: 'Stock', cost: 0, color: new THREE.Color(1, 1, 1) },
  cyan: { name: 'Cyan Ice', cost: 350, color: new THREE.Color(0.62, 1, 1) },
  magenta: { name: 'Magenta Night', cost: 350, color: new THREE.Color(1, 0.6, 0.95) },
  gold: { name: 'Bullion', cost: 500, color: new THREE.Color(1, 0.84, 0.42) },
  midnight: { name: 'Midnight', cost: 350, color: new THREE.Color(0.42, 0.52, 0.9) },
};

const SAVE_KEY = 'neon-getaway-save-v1';

const $ = (id) => document.getElementById(id);
const bootlog = $('bootlog');
function bootLog(msg) {
  console.log(msg);
  bootlog.textContent += msg + '\n';
}

function defaultSave() {
  return {
    cash: 250,
    up: { speed: 0, handle: 0, armor: 0, nitro: 0, rate: 0, damage: 0, repair: 0, emp: 0, bribe: 0 },
    paint: 'stock',
    underglow: false,
    van: false,
    vehicle: 'car',
    mute: false,
    career: { cops: 0, heists: 0, earned: 0, bestDrift: 0 },
  };
}
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    const data = Object.assign(defaultSave(), JSON.parse(raw));
    data.up = Object.assign(defaultSave().up, data.up || {});
    data.career = Object.assign({ cops: 0, heists: 0, earned: 0, bestDrift: 0 }, data.career || {});
    data.career.cops = data.career.cops | 0;
    data.career.heists = data.career.heists | 0;
    data.career.earned = data.career.earned | 0;
    data.career.bestDrift = Math.max(0, Number(data.career.bestDrift) || 0);
    for (const u of UPGRADES) data.up[u.id] = clamp(data.up[u.id] | 0, 0, u.max);
    if (!PAINTS[data.paint]) data.paint = 'stock';
    if (data.vehicle === 'van' && !data.van) data.vehicle = 'car';
    if (data.vehicle !== 'van' && data.vehicle !== 'car') data.vehicle = 'car';
    return data;
  } catch (err) {
    bootLog('save reset ' + err);
    return defaultSave();
  }
}
let save = loadSave();
function saveGame() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (err) { bootLog('save failed ' + err); }
}

function rankName() {
  let name = RANKS[0].name;
  const earned = save.career ? save.career.earned : 0;
  for (const r of RANKS) if (earned >= r.at) name = r.name;
  return name;
}
function noteRank() {
  const name = rankName();
  const el = $('rank');
  if (el) el.textContent = name;
  if (shownRank && name !== shownRank) {
    toast('Promoted: ' + name);
    chime();
    saveGame();
  }
  shownRank = name;
}
function addEarned(amount) {
  save.career.earned += amount;
  noteRank();
}
function grantTrunk(base) {
  const amt = Math.max(1, Math.round(base * (combo > 1 ? combo : 1)));
  carried += amt;
  addEarned(amt);
  return amt;
}
function stats() {
  const u = save.up;
  const van = save.vehicle === 'van';
  return {
    maxSpeed: (32 + u.speed * 3.4) * (van ? 0.84 : 1),
    accel: (24 + u.speed * 1.1) * (van ? 0.72 : 1),
    handling: (van ? 0.78 : 1) * (1 + u.handle * 0.14),
    armorMax: (100 + u.armor * 30) * (van ? 1.75 : 1),
    nitroMax: 100 + u.nitro * 22,
    nitroRegen: 10 + u.nitro * 3.5,
    fireRate: 3.2 + u.rate * 1.15,
    damage: 16 + u.damage * 9,
    repairCd: Math.max(8, 42 - u.repair * 6),
    empCd: Math.max(7, 34 - Math.max(0, u.emp - 1) * 5),
    bribeCd: Math.max(8, 48 - Math.max(0, u.bribe - 1) * 7),
    empOn: u.emp >= 1,
    bribeOn: u.bribe >= 1,
  };
}

let cash = save.cash;
let carried = 0;
let stars = 0;
let armor = 100;
let nitro = 70;
let mode = 'title';
let started = false;
let mission = null;
let escort = false;
let heatTimer = 0;
let dispatchT = 0;
let gameT = 0;
let shake = 0;
let crashCd = 0;
let oilCd = 0;
let empCd = 0;
let repairCd = 0;
let bribeCd = 0;
let nitroOn = false;
let flashA = 0;
let saveT = 0;
let testT = 0;
let testDone = false;
let bankLatch = false;
let objective = 'Drive into a glowing ring to start a job.';
let combo = 1;
let driftT = 0;
let driftGrace = 0;
let slowLeft = 0;
let shownRank = '';
let pauseFrom = 'play';
let bonusToast = 0;
let street = null;
let streetWait = 24;
const power = { dmg: 0, shield: 0, nitro: 0 };
const breakables = [];
const shards = [];
const worldLoot = [];
const RANKS = [
  { name: 'Rookie Driver', at: 0 },
  { name: 'Wheelman', at: 2000 },
  { name: 'Crew Lieutenant', at: 8000 },
  { name: 'Syndicate Ace', at: 18000 },
  { name: 'City Kingpin', at: 40000 },
];

const player = {
  x: 0, z: 22, y: 0, yaw: 0, vx: 0, vz: 0,
  length: 4.7, width: 2.05, height: 1.6,
  jumpT: -1,
  mesh: null,
  model: null,
  foot: null,
};
let playerMode = 'driving';
let onFoot = false;
function setPlayerMode(next) {
  playerMode = next === 'onFoot' ? 'onFoot' : 'driving';
  onFoot = playerMode === 'onFoot';
}
let weapon = 1;
let footBob = 0;
let smokeT = 0;
let mouseFire = false;
const parked = { x: 0, z: 22, yaw: 0, active: false };
let carLength = 4.7;
let carWidth = 2.05;
let carHeight = 1.6;
const smokes = [];

const keys = new Set();
const held = { gas: false, brake: false, nitro: false, fire: false };
const edges = { interact: false, oil: false, emp: false, repair: false, bribe: false, exit: false };
let stickX = 0;

function consumeEdges() {
  const e = Object.assign({}, edges);
  edges.interact = edges.oil = edges.emp = edges.repair = edges.bribe = edges.exit = false;
  return e;
}
function gasOn() { return held.gas || keys.has('KeyW') || keys.has('ArrowUp') || (SELFTEST && !testDone); }
function brakeOn() { return held.brake || keys.has('KeyS') || keys.has('ArrowDown'); }
function nitroHeld() { return held.nitro || keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight'); }
function fireHeld() { return held.fire || mouseFire; }
function steerInput() {
  let s = -stickX;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) s += 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) s -= 1;
  return clamp(s, -1, 1);
}

const TOUCH_UI = window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(hover: none)').matches;
if (TOUCH_UI) {
  document.body.classList.add('touch');
  $('touch').hidden = false;
}

const MOVE_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
  'Space', 'ShiftLeft', 'ShiftRight',
]);
function isDriveCode(code) {
  return code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight';
}
function onKeyDown(e) {
  if (isDriveCode(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (mode !== 'play' && MOVE_CODES.has(e.code)) return;
  keys.add(e.code);
  if (e.code === 'KeyE') edges.interact = true;
  if (e.code === 'KeyF') edges.exit = true;
  if (e.code === 'KeyQ') edges.oil = true;
  if (e.code === 'KeyR') edges.emp = true;
  if (e.code === 'KeyG') edges.repair = true;
  if (e.code === 'KeyB') edges.bribe = true;
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'Escape') {
    if (mode === 'play' && started && !SELFTEST) openPause();
    else closeOverlays();
  }
  if (mode === 'dialogue' && dlg && dlg.shown) {
    const n = { Digit1: 0, Digit2: 1, Digit3: 2 }[e.code];
    if (n != null) {
      const btn = $('dlg-choices').children[n];
      if (btn) btn.click();
    }
  } else if (onFoot && mode === 'play') {
    if (e.code === 'Digit1') weapon = 1;
    if (e.code === 'Digit2') weapon = 2;
    if (e.code === 'Digit3') weapon = 3;
    syncFootUi();
  }
}
function onKeyUp(e) {
  if (isDriveCode(e.code)) e.preventDefault();
  keys.delete(e.code);
}
window.addEventListener('keydown', onKeyDown);
window.addEventListener('keyup', onKeyUp);

const pointers = new Map();
function bindHolds() {
  for (const btn of $('actions').querySelectorAll('button')) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (btn.dataset.hold) {
        btn.setPointerCapture(e.pointerId);
        held[btn.dataset.hold] = true;
        btn.classList.add('pressed');
        pointers.set(e.pointerId, btn);
      }
      if (btn.dataset.tap) edges[btn.dataset.tap] = true;
    });
  }
  const release = (e) => {
    const btn = pointers.get(e.pointerId);
    if (!btn) return;
    pointers.delete(e.pointerId);
    if (btn.dataset.hold) {
      held[btn.dataset.hold] = false;
      btn.classList.remove('pressed');
    }
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  $('interact-btn').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    edges.interact = true;
  });
  $('exit-btn').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    edges.exit = true;
  });
  $('hotbar').addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    e.preventDefault();
    weapon = Number(btn.dataset.w) || 1;
    syncFootUi();
  });
  const stick = $('stick');
  const knob = $('knob');
  let sid = null;
  const moveStick = (e) => {
    const rect = stick.getBoundingClientRect();
    const max = rect.width * 0.36;
    let dx = e.clientX - (rect.left + rect.width / 2);
    let dy = e.clientY - (rect.top + rect.height / 2);
    const m = Math.hypot(dx, dy) || 1;
    if (m > max) { dx *= max / m; dy *= max / m; }
    stickX = dx / max;
    knob.style.left = (46 + dx) + 'px';
    knob.style.top = (46 + dy) + 'px';
  };
  stick.addEventListener('pointerdown', (e) => {
    sid = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    moveStick(e);
  });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) moveStick(e); });
  const endStick = (e) => {
    if (e.pointerId !== sid) return;
    sid = null;
    stickX = 0;
    knob.style.left = '46px';
    knob.style.top = '46px';
  };
  stick.addEventListener('pointerup', endStick);
  stick.addEventListener('pointercancel', endStick);
}
function releaseInput() {
  keys.clear();
  held.gas = false;
  held.brake = false;
  held.nitro = false;
  held.fire = false;
  stickX = 0;
  mouseFire = false;
  for (const btn of pointers.values()) btn.classList.remove('pressed');
  pointers.clear();
  const knob = $('knob');
  if (knob) {
    knob.style.left = '46px';
    knob.style.top = '46px';
  }
}
bindHolds();
window.addEventListener('blur', releaseInput);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) releaseInput();
});

let audio = null;
function startAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (audio) {
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    return;
  }
  const ctx = new AC();
  const master = ctx.createGain();
  master.gain.value = save.mute ? 0 : 0.85;
  master.connect(ctx.destination);
  const engine = ctx.createOscillator();
  engine.type = 'sawtooth';
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  const eg = ctx.createGain();
  eg.gain.value = 0.0;
  engine.connect(filter);
  filter.connect(eg);
  eg.connect(master);
  engine.start();
  const s1 = ctx.createOscillator();
  const s2 = ctx.createOscillator();
  s1.type = 'square';
  s2.type = 'square';
  s1.frequency.value = 640;
  s2.frequency.value = 860;
  const sg1 = ctx.createGain();
  const sg2 = ctx.createGain();
  sg1.gain.value = 0;
  sg2.gain.value = 0;
  s1.connect(sg1); s2.connect(sg2);
  sg1.connect(master); sg2.connect(master);
  s1.start(); s2.start();
  const drone = ctx.createOscillator();
  drone.type = 'sine';
  drone.frequency.value = 55;
  const dg = ctx.createGain();
  dg.gain.value = 0.025;
  drone.connect(dg); dg.connect(master);
  drone.start();
  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noiseBuf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  audio = { ctx, master, engine, filter, eg, sg1, sg2, noiseBuf, t: 0 };
}
function blip(freq, dur, type, gain) {
  if (!audio || save.mute) return;
  const { ctx, master } = audio;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type || 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(gain, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g); g.connect(master);
  o.start();
  o.stop(ctx.currentTime + dur + 0.02);
}
function noise(dur, gain) {
  if (!audio || save.mute) return;
  const { ctx, master, noiseBuf } = audio;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const g = ctx.createGain();
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 900;
  g.gain.setValueAtTime(gain, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start();
  src.stop(ctx.currentTime + dur);
}
function chime() {
  blip(523, 0.12, 'sine', 0.08);
  setTimeout(() => blip(659, 0.12, 'sine', 0.07), 90);
  setTimeout(() => blip(784, 0.18, 'sine', 0.07), 170);
}
function toggleMute() {
  save.mute = !save.mute;
  if (audio) audio.master.gain.value = save.mute ? 0 : 0.85;
  $('mute-btn').textContent = save.mute ? 'Muted' : 'Sound';
  saveGame();
}
$('mute-btn').textContent = save.mute ? 'Muted' : 'Sound';
$('mute-btn').addEventListener('click', () => { startAudio(); toggleMute(); });

const renderer = new THREE.WebGLRenderer({ antialias: !TOUCH_UI, powerPreference: 'high-performance', stencil: false });
let pixelCap = Math.min(window.devicePixelRatio || 1, 1.5);
renderer.setPixelRatio(pixelCap);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.domElement.id = 'c';
$('view').appendChild(renderer.domElement);
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button != null && e.button !== 0) return;
  if (!started || mode !== 'play') return;
  mouseFire = true;
});
window.addEventListener('pointerup', () => { mouseFire = false; });
window.addEventListener('pointercancel', () => { mouseFire = false; });

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe07860);
scene.fog = new THREE.Fog(0xe07860, 100, 300);
const camera = new THREE.PerspectiveCamera(62, 1, 0.12, 520);
const cam = { x: 0, y: 8, z: 36 };
const hemi = new THREE.HemisphereLight(0xc4a0ff, 0x3a1848, 1.2);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffd0ea, 1.25);
sun.position.set(-40, 80, 30);
scene.add(sun);

const solids = [];
const props = new THREE.Group();
scene.add(props);
const hazards = [];
const oils = [];
const shots = [];
const marks = [];
const npcs = [];
const cops = [];
let templates = null;
let passenger = null;
let glow = null;
let shadow = null;
let empRing = null;
const beacons = [];

const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  gem: new THREE.OctahedronGeometry(0.42, 0),
  chip: new THREE.CylinderGeometry(0.42, 0.42, 0.12, 8),
  pole: new THREE.CylinderGeometry(0.08, 0.1, 3.2, 5),
  lampHead: new THREE.BoxGeometry(0.55, 0.16, 0.28),
  cone: new THREE.ConeGeometry(0.26, 0.62, 5),
  hydrant: new THREE.CylinderGeometry(0.18, 0.24, 0.62, 6),
};
const matCache = {};
function lambert(color, emissive, intensity) {
  const key = color + ':' + (emissive || 0) + ':' + (intensity || 0);
  if (!matCache[key]) {
    matCache[key] = new THREE.MeshLambertMaterial({
      color,
      emissive: emissive || 0x000000,
      emissiveIntensity: intensity || 0,
    });
  }
  return matCache[key];
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pointsOf(m) {
  const pts = [{ x: m.x, z: m.z }];
  if (m.drop) pts.push(m.drop);
  if (m.points) pts.push(...m.points);
  return pts;
}
function lotOf(m) {
  let x = m.x + 16;
  let z = m.z + 16;
  if (x > 186) x = m.x - 16;
  if (z > 186) z = m.z - 16;
  if (z < -186) z = m.z + 16;
  if (x < -186) x = m.x + 16;
  return { x, z };
}
function cleared(x, z) {
  if (x * x + z * z < 46 * 46) return true;
  for (const m of MISSIONS) {
    for (const p of pointsOf(m)) {
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < 34 * 34) return true;
    }
  }
  return false;
}

function instanced(geo, mat, items) {
  if (!items.length) return null;
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(it.rx || 0, it.ry || 0, 0);
    dummy.scale.set(it.sx, it.sy, it.sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  scene.add(mesh);
  return mesh;
}

function addSky() {
  const geo = new THREE.SphereGeometry(300, 28, 16);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const zenith = new THREE.Color(0x7a3d90);
  const mid = new THREE.Color(0xe07080);
  const horizon = new THREE.Color(0xff9158);
  const below = new THREE.Color(0x4a2860);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 300;
    if (y > 0.62) c.copy(zenith).lerp(mid, 1 - (y - 0.62) / 0.38);
    else if (y > 0.04) c.copy(mid).lerp(horizon, 1 - (y - 0.04) / 0.58);
    else if (y > -0.04) c.copy(horizon).lerp(below, (-y) / 0.04);
    else c.copy(below);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false }));
  scene.add(sky);
}

function buildCity() {
  addSky();
  const grid = document.createElement('canvas');
  grid.width = 128; grid.height = 128;
  const gg = grid.getContext('2d');
  gg.fillStyle = '#3a3652';
  gg.fillRect(0, 0, 128, 128);
  gg.strokeStyle = '#524c6e';
  gg.strokeRect(0, 0, 128, 128);
  const gridTex = new THREE.CanvasTexture(grid);
  gridTex.wrapS = gridTex.wrapT = THREE.RepeatWrapping;
  gridTex.repeat.set(36, 36);
  gridTex.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), new THREE.MeshLambertMaterial({ map: gridTex, color: 0xffffff }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  scene.add(ground);
  buildCity.roadStrips = [];

  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = 64; roadCanvas.height = 128;
  const rg = roadCanvas.getContext('2d');
  rg.fillStyle = '#191a28';
  rg.fillRect(0, 0, 64, 128);
  rg.fillStyle = '#2c3148';
  rg.fillRect(0, 0, 5, 128);
  rg.fillRect(59, 0, 5, 128);
  rg.fillStyle = '#e6e2d2';
  rg.fillRect(30, 10, 4, 26);
  rg.fillRect(30, 74, 4, 26);
  function roadMat(repeatU, repeatV) {
    const tex = new THREE.CanvasTexture(roadCanvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatU, repeatV);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshLambertMaterial({ map: tex });
  }
  const mapLen = 400;
  const nsMat = roadMat(1, mapLen / 8);
  const ewMat = roadMat(mapLen / 8, 1);
  const nsGeo = new THREE.PlaneGeometry(ROAD_HALF * 2, mapLen);
  const ewGeo = new THREE.PlaneGeometry(mapLen, ROAD_HALF * 2);
  for (const r of ROADS) {
    const ns = new THREE.Mesh(nsGeo, nsMat);
    ns.rotation.x = -Math.PI / 2;
    ns.position.set(r, 0.03, 0);
    scene.add(ns);
    buildCity.roadStrips.push(ns);
    const ew = new THREE.Mesh(ewGeo, ewMat);
    ew.rotation.x = -Math.PI / 2;
    ew.position.set(0, 0.035, r);
    scene.add(ew);
    buildCity.roadStrips.push(ew);
  }

  const rng = mulberry32(20261202);
  buildCity.blocks = [];
  const facades = [0x241433, 0x1a1030, 0x102033, 0x2a1428].map((c) => []);
  const windows = [0x14f1ff, 0xff2bd6, 0x8cff6b, 0xffc14d].map(() => []);
  let buildingCount = 0;
  for (let ix = 0; ix < ROADS.length - 1; ix++) {
    for (let iz = 0; iz < ROADS.length - 1; iz++) {
      const x0 = ROADS[ix] + ROAD_HALF;
      const x1 = ROADS[ix + 1] - ROAD_HALF;
      const z0 = ROADS[iz] + ROAD_HALF;
      const z1 = ROADS[iz + 1] - ROAD_HALF;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      if (cleared(cx, cz)) continue;
      const n = rng() < 0.45 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const bw = 6 + rng() * 5;
        const bd = 6 + rng() * 5;
        const bh = 8 + rng() * (rng() < 0.16 ? 36 : 18);
        const x = k === 0 ? x0 + bw / 2 + 0.6 : x1 - bw / 2 - 0.6;
        const z = k === 0 ? z0 + bd / 2 + 0.6 : z1 - bd / 2 - 0.6;
        const ci = (ix + iz + k) % 4;
        facades[ci].push({ x, y: bh / 2, z, sx: bw, sy: bh, sz: bd });
        windows[ci].push({ x: x + bw / 2 + 0.06, y: bh * 0.55, z, sx: 0.12, sy: bh * 0.42, sz: bd * 0.5 });
        windows[(ci + 1) % 4].push({ x, y: bh + 0.08, z, sx: bw * 0.85, sy: 0.1, sz: 0.22 });
        solids.push({ minX: x - bw / 2, maxX: x + bw / 2, minZ: z - bd / 2, maxZ: z + bd / 2, h: bh });
        buildCity.blocks.push({ x, z, bw, bd, bh, ry: ((ix * 3 + iz + k) % 4) * (Math.PI / 2) });
        buildingCount++;
      }
    }
  }
  const facadeColors = [0x241433, 0x1a1030, 0x102033, 0x2a1428];
  const neonColors = [0x14f1ff, 0xff2bd6, 0x8cff6b, 0xffc14d];
  buildCity.boxArt = [];
  for (let i = 0; i < 4; i++) {
    const facade = instanced(GEO.box, lambert(facadeColors[i], 0x000000, 0), facades[i]);
    const win = instanced(GEO.box, lambert(neonColors[i], neonColors[i], 0.85), windows[i]);
    if (facade) buildCity.boxArt.push(facade);
    if (win) buildCity.boxArt.push(win);
  }
  bootLog('buildings ' + buildingCount);

  const lotGeo = new THREE.PlaneGeometry(1, 1);
  lotGeo.rotateX(-Math.PI / 2);
  const lotItems = [];
  for (let ix = 0; ix < ROADS.length - 1; ix++) {
    for (let iz = 0; iz < ROADS.length - 1; iz++) {
      const x0 = ROADS[ix] + ROAD_HALF;
      const x1 = ROADS[ix + 1] - ROAD_HALF;
      const z0 = ROADS[iz] + ROAD_HALF;
      const z1 = ROADS[iz + 1] - ROAD_HALF;
      lotItems.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, sx: x1 - x0, sz: z1 - z0 });
    }
  }
  const lotMesh = new THREE.InstancedMesh(lotGeo, new THREE.MeshLambertMaterial({ color: 0x4e4968 }), lotItems.length);
  lotMesh.frustumCulled = false;
  const lotDummy = new THREE.Object3D();
  for (let i = 0; i < lotItems.length; i++) {
    const it = lotItems[i];
    lotDummy.position.set(it.x, 0.02, it.z);
    lotDummy.scale.set(it.sx, 1, it.sz);
    lotDummy.updateMatrix();
    lotMesh.setMatrixAt(i, lotDummy.matrix);
  }
  lotMesh.instanceMatrix.needsUpdate = true;
  scene.add(lotMesh);

  const wallMat = lambert(0x6a3868, 0x000000, 0);
  const lim = 208;
  const walls = [
    { x: 0, z: -lim, sx: 420, sz: 3 },
    { x: 0, z: lim, sx: 420, sz: 3 },
    { x: -lim, z: 0, sx: 3, sz: 420 },
    { x: lim, z: 0, sx: 3, sz: 420 },
  ];
  for (const w of walls) {
    const mesh = new THREE.Mesh(GEO.box, wallMat);
    mesh.scale.set(w.sx, 8, w.sz);
    mesh.position.set(w.x, 4, w.z);
    scene.add(mesh);
    solids.push({ minX: w.x - w.sx / 2, maxX: w.x + w.sx / 2, minZ: w.z - w.sz / 2, maxZ: w.z + w.sz / 2, h: 8 });
  }

  const garage = new THREE.Mesh(GEO.box, lambert(0x10241c, 0x39ffb6, 0.25));
  garage.scale.set(16, 7, 11);
  garage.position.set(26, 3.5, -22);
  scene.add(garage);
  const garageSolid = { minX: 18, maxX: 34, minZ: -27.5, maxZ: -16.5, h: 7 };
  solids.push(garageSolid);
  buildCity.garage = garage;
  buildCity.garageSolid = garageSolid;
  const sign = labelMesh('SAFEHOUSE', '#39ffb6');
  sign.position.set(26, 8.2, -16.4);
  scene.add(sign);
  buildCity.sign = sign;

  for (const m of MISSIONS) {
    m.cool = 0;
    m.lot = lotOf(m);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.14, 6, 28), new THREE.MeshBasicMaterial({ color: 0x3df0ff }));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(m.x, 0.22, m.z);
    scene.add(ring);
    const bld = new THREE.Mesh(GEO.box, lambert(0x1a1030, 0x14f1ff, 0.05));
    const bh = 8 + (m.stars * 1.4);
    bld.scale.set(12, bh, 10);
    bld.position.set(m.lot.x, bh / 2, m.lot.z);
    scene.add(bld);
    const landmarkSolid = {
      minX: m.lot.x - 6, maxX: m.lot.x + 6, minZ: m.lot.z - 5, maxZ: m.lot.z + 5, h: bh,
    };
    solids.push(landmarkSolid);
    const tag = labelMesh(m.name.split(' ').slice(0, 2).join(' '), '#3df0ff');
    tag.position.set(m.lot.x, bh + 1.2, m.lot.z);
    scene.add(tag);
    m.landmark = bld;
    m.pillar = null;
    m.solid = landmarkSolid;
    m.tag = tag;
    beacons.push({ mission: m, ring });
  }

  const rampMat = lambert(0xffc14d, 0xffc14d, 0.35);
  const ramps = [
    { x: 0, z: 120, ry: 0 },
    { x: 0, z: -120, ry: Math.PI },
    { x: 120, z: 0, ry: Math.PI / 2 },
    { x: -120, z: 0, ry: -Math.PI / 2 },
  ];
  for (const r of ramps) {
    const mesh = new THREE.Mesh(GEO.box, rampMat);
    mesh.scale.set(7, 0.45, 3.2);
    mesh.rotation.z = 0;
    mesh.rotation.y = r.ry;
    mesh.position.set(r.x, 0.35, r.z);
    scene.add(mesh);
    r.mesh = mesh;
  }
  buildCity.ramps = ramps;
  spawnBreakables();
  drawSolidDebug();
}

function drawSolidDebug() {
  if (!DEBUG) return;
  if (drawSolidDebug.mesh) scene.remove(drawSolidDebug.mesh);
  const pts = [];
  for (const b of solids) {
    if (b.dead) continue;
    const y = 0.8;
    const x0 = b.minX, x1 = b.maxX, z0 = b.minZ, z1 = b.maxZ;
    pts.push(x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  drawSolidDebug.mesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x39ffb6 }));
  scene.add(drawSolidDebug.mesh);
}

function labelMesh(text, color) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = color;
  g.font = 'bold 54px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  mesh.userData.billboard = true;
  return mesh;
}

function prepareVehicle(gltfScene, targetLength) {
  const centerPivot = new THREE.Group();
  centerPivot.add(gltfScene);
  const b0 = new THREE.Box3().setFromObject(centerPivot);
  gltfScene.position.sub(b0.getCenter(new THREE.Vector3()));
  const spin = new THREE.Group();
  spin.add(centerPivot);
  let bestYaw = 0;
  let bestLen = -1;
  for (const yaw of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
    spin.rotation.y = yaw;
    spin.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(spin).getSize(new THREE.Vector3());
    if (size.z > bestLen) { bestLen = size.z; bestYaw = yaw; }
  }
  spin.rotation.y = bestYaw;
  spin.updateMatrixWorld(true);
  const endMax = (sign) => {
    let maxY = -1e9;
    const v = new THREE.Vector3();
    gltfScene.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += 3) {
        v.fromBufferAttribute(pos, i);
        o.localToWorld(v);
        if (sign > 0 && v.z > bestLen * 0.28) maxY = Math.max(maxY, v.y);
        if (sign < 0 && v.z < -bestLen * 0.28) maxY = Math.max(maxY, v.y);
      }
    });
    return maxY;
  };
  const plusH = endMax(1);
  const minusH = endMax(-1);
  // Higher end is the rear (spoiler, antenna, light bar). Nose stays on local -Z.
  if (plusH < minusH) spin.rotation.y += Math.PI;
  spin.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(spin);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  spin.position.set(-center.x, -box.min.y, -center.z);
  const root = new THREE.Group();
  const scale = targetLength / Math.max(size.x, size.z);
  root.scale.setScalar(scale);
  root.add(spin);
  root.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(root);
  const fittedSize = fitted.getSize(new THREE.Vector3());
  root.userData.length = fittedSize.z;
  root.userData.width = fittedSize.x;
  root.userData.height = fittedSize.y;
  const s = root.scale.x;
  const lampGeo = new THREE.SphereGeometry(0.11 / s, 8, 6);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.name = 'nose-light';
    lamp.position.set((side * fittedSize.x * 0.28) / s, (fitted.min.y + fittedSize.y * 0.32) / s, (fitted.min.z + fittedSize.z * 0.06) / s);
    root.add(lamp);
  }
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    o.castShadow = false;
    o.receiveShadow = false;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if ('metalness' in m && m.metalness > 0.55) m.metalness = 0.22;
      if ('roughness' in m && m.roughness < 0.35) m.roughness = 0.5;
      if (m.color) m.userData.baseHex = m.color.getHex();
    }
  });
  const againPlus = endMax(1);
  const againMinus = endMax(-1);
  bootLog('mount len ' + fittedSize.z.toFixed(2) + ' rear+ ' + againPlus.toFixed(3) + ' nose- ' + againMinus.toFixed(3));
  return root;
}

function applyTint(root, name) {
  const tint = (PAINTS[name] || PAINTS.stock).color;
  root.traverse((o) => {
    if (!o.isMesh || !o.material || o.name === 'nose-light') return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if (m.userData.baseHex == null || !m.color) continue;
      m.color.setHex(m.userData.baseHex).multiply(tint);
    }
  });
}
function clonePainted(template) {
  const model = template.clone(true);
  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (Array.isArray(o.material)) o.material = o.material.map((m) => m.clone());
    else o.material = o.material.clone();
  });
  applyTint(model, save.paint);
  return model;
}

function circleOut(cx, cz, rad, box) {
  if (box.dead) return null;
  const qx = Math.max(box.minX, Math.min(cx, box.maxX));
  const qz = Math.max(box.minZ, Math.min(cz, box.maxZ));
  const dx = cx - qx;
  const dz = cz - qz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= rad * rad) return null;
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    const pen = rad - d;
    return { dx: (dx / d) * pen, dz: (dz / d) * pen, nx: dx / d, nz: dz / d };
  }
  const left = cx - box.minX;
  const right = box.maxX - cx;
  const down = cz - box.minZ;
  const up = box.maxZ - cz;
  const m = Math.min(left, right, down, up);
  if (m === left) return { dx: -(left + rad), dz: 0, nx: -1, nz: 0 };
  if (m === right) return { dx: right + rad, dz: 0, nx: 1, nz: 0 };
  if (m === down) return { dx: 0, dz: -(down + rad), nx: 0, nz: -1 };
  return { dx: 0, dz: up + rad, nx: 0, nz: 1 };
}
function blocked(x, z, rad) {
  if (Math.abs(x) > 206 || Math.abs(z) > 206) return true;
  for (let i = 0; i < solids.length; i++) {
    if (circleOut(x, z, rad, solids[i])) return true;
  }
  return false;
}
function resolvePlayer(air) {
  let hitSpeed = 0;
  for (let pass = 0; pass < 3; pass++) {
    player.x = clamp(player.x, -206, 206);
    player.z = clamp(player.z, -206, 206);
    const f = forwardXZ(player.yaw);
    const hx = player.length * 0.3;
    const r = onFoot ? 0.36 : Math.max(0.7, player.width * 0.42);
    const centers = [
      [player.x, player.z, r],
      [player.x + f.x * hx, player.z + f.z * hx, r * 0.88],
      [player.x - f.x * hx, player.z - f.z * hx, r * 0.88],
    ];
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (air && s.h < player.y) continue;
      for (let k = 0; k < centers.length; k++) {
        const push = circleOut(centers[k][0], centers[k][1], centers[k][2], s);
        if (!push) continue;
        player.x += push.dx;
        player.z += push.dz;
        for (let j = 0; j < centers.length; j++) {
          centers[j][0] += push.dx;
          centers[j][1] += push.dz;
        }
        const vn = player.vx * push.nx + player.vz * push.nz;
        if (vn < 0) {
          player.vx -= push.nx * vn * 1.15;
          player.vz -= push.nz * vn * 1.15;
          if (-vn > hitSpeed) hitSpeed = -vn;
        }
      }
    }
  }
  if (!air && hitSpeed > 9) crash(hitSpeed);
}
function resolveCircle(body, radius) {
  body.x = clamp(body.x, -206, 206);
  body.z = clamp(body.z, -206, 206);
  for (let i = 0; i < solids.length; i++) {
    const push = circleOut(body.x, body.z, radius, solids[i]);
    if (!push) continue;
    body.x += push.dx;
    body.z += push.dz;
    const vn = body.vx * push.nx + body.vz * push.nz;
    if (vn < 0) {
      body.vx -= push.nx * vn * 1.2;
      body.vz -= push.nz * vn * 1.2;
    }
  }
}

const sparkCount = 90;
const sparkPos = new Float32Array(sparkCount * 3);
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
const sparkPoints = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: 0xffcc88, size: 0.28, transparent: true, depthWrite: false }));
scene.add(sparkPoints);
const sparkState = Array.from({ length: sparkCount }, () => ({ life: 0, x: 0, y: -20, z: 0, vx: 0, vy: 0, vz: 0 }));
function burst(x, y, z, n) {
  let left = n;
  for (const s of sparkState) {
    if (left <= 0) break;
    if (s.life > 0) continue;
    s.life = 0.35 + Math.random() * 0.3;
    s.x = x; s.y = y; s.z = z;
    s.vx = (Math.random() - 0.5) * 8;
    s.vy = 2 + Math.random() * 6;
    s.vz = (Math.random() - 0.5) * 8;
    left--;
  }
}
function updateSparks(dt) {
  for (let i = 0; i < sparkState.length; i++) {
    const s = sparkState[i];
    if (s.life <= 0) {
      sparkPos[i * 3 + 1] = -40;
      continue;
    }
    s.life -= dt;
    s.vy -= 12 * dt;
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    sparkPos[i * 3] = s.x;
    sparkPos[i * 3 + 1] = s.y;
    sparkPos[i * 3 + 2] = s.z;
  }
  sparkGeo.attributes.position.needsUpdate = true;
}

function layMark() {
  const f = forwardXZ(player.yaw);
  const r = rightXZ(player.yaw);
  for (const side of [-1, 1]) {
    let m = marks.find((item) => item.life <= 0);
    if (!m) {
      if (marks.length > 70) m = marks[0];
      else {
        m = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.7), new THREE.MeshBasicMaterial({ color: 0x0c0c12, transparent: true, depthWrite: false }));
        m.rotation.x = -Math.PI / 2;
        scene.add(m);
        marks.push(m);
      }
    }
    m.life = 2.4;
    m.position.set(player.x - f.x * 0.8 + r.x * side * player.width * 0.32, 0.05, player.z - f.z * 0.8 + r.z * side * player.width * 0.32);
    m.rotation.z = -player.yaw;
    m.material.opacity = 0.55;
  }
  marks.sort((a, b) => a.life - b.life);
}
function updateMarks(dt) {
  for (const m of marks) {
    if (m.life <= 0) { m.visible = false; continue; }
    m.life -= dt;
    m.visible = true;
    m.material.opacity = clamp(m.life / 2.4, 0, 0.55);
  }
}

function makeNPC(def) {
  const g = new THREE.Group();
  let actor = null;
  if (templates && templates.npc) {
    actor = cloneActor(templates.npc);
    tintClone(actor, def.color, 0.28);
    keepSkin(actor);
    g.add(actor);
  } else {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 1.05, 6), lambert(def.color, 0x000000, 0));
    body.position.y = 0.7;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), lambert(0xffd2b8, 0x000000, 0));
    head.position.y = 1.42;
    g.add(body, head);
  }
  const bang = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.46, 4), new THREE.MeshBasicMaterial({ color: 0xffe14a }));
  bang.position.y = 2.15;
  g.add(bang);
  scene.add(g);
  return Object.assign({ mesh: g, actor, bang, phase: Math.random() * 6 }, def);
}

const NPC_DEFS = [
  {
    name: 'VEX', color: 0x39ffb6, x: 14, z: 12, roam: null,
    tree: {
      start: { text: 'Drive the car inside the garage. The door drops, the stars clear, and the trunk banks.', choices: [
        { t: 'Where is the real money?', n: 'money' },
        { t: 'How do the stars work?', n: 'heat' },
        { t: 'I am rolling.', n: null },
      ] },
      money: { text: 'Central Bank is the five-star smash. Harbor and the ATM are how a broke driver gets a stake.', choices: [{ t: 'Got it.', n: null }] },
      heat: { text: 'Stars fall if you stay clear of sirens, or you buy the bribe in the garage and burn one. Spikes at four stars. SWAT vans at five.', choices: [{ t: 'Understood.', n: null }] },
    },
  },
  {
    name: 'RIN', color: 0x3df0ff, x: -16, z: 14, roam: null,
    tree: {
      start: { text: 'Speed and armor live in the garage. The armored van is a tank once you unlock it. Nitro makes a ram count double.', choices: [
        { t: 'What should I buy first?', n: 'first' },
        { t: 'Thanks.', n: null, tip: 50 },
      ] },
      first: { text: 'Repair kit cooldown, then top speed. Fire rate is how you turn a chase into scrap money.', choices: [{ t: 'On it.', n: null }] },
    },
  },
  {
    name: 'JAZZ', color: 0xff3ec8, x: 0, z: 70, roam: { axis: 'z', base: 70, amp: 28, other: 0 },
    tree: {
      start: { text: 'I watch the grid. If a cruiser is inside scanner range the minimap paints it red. Outrun the ring, do not park in it.', choices: [
        { t: 'Any soft job?', n: 'soft' },
        { t: 'Keep watching.', n: null },
      ] },
      soft: { text: 'The syndicate race is one star. The ATM hack is two, if you can sit still for fifteen seconds.', choices: [{ t: 'Good look.', n: null }] },
    },
  },
  {
    name: 'NOVA', color: 0xffc14d, x: -80, z: 0, roam: { axis: 'x', base: -80, amp: 36, other: 0 },
    tree: {
      start: { text: 'Drift when you steer hard at speed. Ramps on the main cross will jump you over a roadblock. Oil is Q. Leave it in their line.', choices: [
        { t: 'And the turret?', n: 'gun' },
        { t: 'I will remember.', n: null },
      ] },
      gun: { text: 'Hold F. It picks the nearest cruiser inside range. Wrecked cops drop scrap into the trunk. You still have to bank it.', choices: [{ t: 'Loud and clear.', n: null }] },
    },
  },
  {
    name: 'BIT', color: 0x8cff6b, x: -160, z: 148, roam: null,
    tree: {
      start: { text: 'Lab download dies if you roll out of the ring. The ATM pauses instead. Museum lasers wipe the steal if you touch one. Stand in the dark pocket.', choices: [
        { t: 'EMP?', n: 'emp' },
        { t: 'Noted.', n: null },
      ] },
      emp: { text: 'Buy it, then hit R. It parks every cruiser in the bubble. It does not touch your own engine.', choices: [{ t: 'Handy.', n: null }] },
    },
  },
  {
    name: 'GOLDIE', color: 0xffd24a, x: -80, z: 148, roam: null,
    tree: {
      start: { text: 'I fence what you bank, not what you carry. Die in the street and the trunk is theirs. The vault, the depot, and the witness pay the most.', choices: [
        { t: 'Convoy?', n: 'van' },
        { t: 'See you at the pad.', n: null },
      ] },
      van: { text: 'The armored truck loops the east-west road. Ram it until it dies, then take the case. Same truck you can unlock as a driver.', choices: [{ t: 'I want that truck.', n: null }] },
    },
  },
];

function nearestNPC() {
  let best = null;
  let bd = 7;
  for (const n of npcs) {
    const d = hypot(n.x - player.x, n.z - player.z);
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}
function nearestCopDist() {
  let best = 999;
  for (const c of cops) {
    if (!c.alive) continue;
    best = Math.min(best, hypot(c.x - player.x, c.z - player.z));
  }
  return best;
}
function pointInBox(x, z, b) {
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}
function carCorners() {
  const f = forwardXZ(player.yaw);
  const r = rightXZ(player.yaw);
  const hx = player.length * 0.46;
  const hz = player.width * 0.46;
  return [
    [player.x + f.x * hx + r.x * hz, player.z + f.z * hx + r.z * hz],
    [player.x + f.x * hx - r.x * hz, player.z + f.z * hx - r.z * hz],
    [player.x - f.x * hx + r.x * hz, player.z - f.z * hx + r.z * hz],
    [player.x - f.x * hx - r.x * hz, player.z - f.z * hx - r.z * hz],
  ];
}
function inSafehouse() {
  const box = buildCity.garageInside;
  if (!box || onFoot) return false;
  if (!pointInBox(player.x, player.z, box)) return false;
  let inside = 0;
  for (const [x, z] of carCorners()) if (pointInBox(x, z, box)) inside++;
  return inside >= 2;
}

let dlg = null;
function openDialogue(npc) {
  releaseInput();
  mode = 'dialogue';
  $('dialogue').hidden = false;
  dlg = { npc, node: 'start', i: 0, shown: false, full: '' };
  showNode();
}
function showNode() {
  const node = dlg.npc.tree[dlg.node];
  dlg.full = node.text;
  dlg.i = 0;
  dlg.shown = false;
  $('dlg-who').textContent = dlg.npc.name;
  $('dlg-text').textContent = '';
  $('dlg-choices').textContent = '';
}
function chooseNode(choice) {
  if (choice.tip && !dlg.npc.tipped) {
    dlg.npc.tipped = true;
    cash += choice.tip;
    addEarned(choice.tip);
    toast('$' + choice.tip + ' for the trouble.');
    chime();
    save.cash = cash;
    saveGame();
  }
  if (!choice.n) closeDialogue();
  else {
    dlg.node = choice.n;
    showNode();
  }
}
function closeDialogue() {
  dlg = null;
  $('dialogue').hidden = true;
  if (mode === 'dialogue') mode = 'play';
}
function updateDialogue(dt) {
  if (!dlg) return;
  const node = dlg.npc.tree[dlg.node];
  if (dlg.i < node.text.length) {
    dlg.i += dt * 55;
    $('dlg-text').textContent = node.text.slice(0, Math.floor(dlg.i));
    return;
  }
  $('dlg-text').textContent = node.text;
  if (dlg.shown) return;
  dlg.shown = true;
  const box = $('dlg-choices');
  for (const choice of node.choices) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'choice';
    b.textContent = choice.t;
    b.addEventListener('click', () => chooseNode(choice));
    box.appendChild(b);
  }
}
$('dlg-text').addEventListener('pointerdown', () => {
  if (!dlg) return;
  dlg.i = dlg.npc.tree[dlg.node].text.length;
});

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2400);
}
function setObj(text) { objective = text; }

function hurt(amount) {
  if (power.shield > 0) amount *= 0.35;
  armor -= amount;
  if (armor <= 0) bust();
}
function crash(impact) {
  if (crashCd > 0) return;
  crashCd = 0.4;
  const dmg = Math.max(4, (impact - 8) * 1.15) * (nitroOn ? 0.55 : 1) * (save.vehicle === 'van' ? 0.7 : 1);
  hurt(dmg);
  shake = Math.min(1, impact / 26);
  burst(player.x, 0.6, player.z, 10);
  noise(0.22, 0.4);
  flashA = 0.35;
}
function bust() {
  settleDrift();
  releaseInput();
  carried = 0;
  stars = 0;
  dispatchT = 0;
  escort = false;
  armor = stats().armorMax;
  nitro = Math.max(nitro, 30);
  player.x = 0;
  player.z = 22;
  player.y = 0;
  player.yaw = 0;
  player.vx = 0;
  player.vz = 0;
  player.jumpT = -1;
  if (playerMode === 'onFoot') {
    setPlayerMode('driving');
    parked.active = false;
    if (player.foot) player.foot.visible = false;
    player.length = carLength;
    player.width = carWidth;
    player.height = carHeight;
    syncFootUi();
  }
  cleanupMission();
  clearHazards();
  for (const c of cops) retireCop(c);
  toast('Busted. The trunk is gone.');
  noise(0.45, 0.5);
  flashA = 0.7;
  mode = 'busted';
  bust.t = 1.3;
}

function clearGroup(group) {
  while (group.children.length) group.remove(group.children[0]);
}
function purgeDeadSolids() {
  for (let i = solids.length - 1; i >= 0; i--) if (solids[i].dead) solids.splice(i, 1);
}
function cleanupMission() {
  if (mission && mission.van) mission.van.alive = false;
  mission = null;
  escort = false;
  clearGroup(props);
  purgeDeadSolids();
}
function completeMission() {
  const def = mission.def;
  carried += def.payout;
  addEarned(def.payout);
  save.career.heists += 1;
  stars = def.stars;
  def.cool = 24;
  heatTimer = 0;
  dispatchT = 6;
  toast('+$' + def.payout + ' in the trunk. ' + def.stars + '-star heat.');
  chime();
  burst(player.x, 1, player.z, 12);
  cleanupMission();
  setObj('Lose the cops and drive inside the garage.');
  syncHeat();
  saveGame();
}

function lootMesh(kind) {
  if (templates && templates.pallet) {
    const mesh = templates.pallet.clone(true);
    mesh.scale.multiplyScalar(kind === 'chip' ? 0.62 : 0.85);
    return mesh;
  }
  return new THREE.Mesh(kind === 'chip' ? GEO.chip : GEO.gem, kind === 'chip' ? lambert(0x14f1ff, 0x14f1ff, 0.8) : lambert(0xffd24a, 0xffc14d, 0.7));
}
function spawnPickup(x, z, kind) {
  const mesh = lootMesh(kind);
  mesh.position.set(x, 0.8, z);
  props.add(mesh);
  mission.items.push({ mesh, x, z, got: false, kind, phase: Math.random() * 6 });
}
function collectItems() {
  let pending = 0;
  for (const it of mission.items) {
    if (it.got) continue;
    if (it.move) it.move(it);
    const lift = templates && templates.pallet ? 0.02 : 0.75;
    it.mesh.position.set(it.x, lift + Math.sin(gameT * 3 + it.phase) * 0.1, it.z);
    it.mesh.rotation.y += 0.05;
    if (hypot(player.x - it.x, player.z - it.z) < 2.15 && player.y < 2) {
      it.got = true;
      it.mesh.visible = false;
      chime();
    } else pending++;
  }
  return pending;
}
function addSolidMesh(x, y, z, sx, sy, sz, mat, h) {
  const mesh = new THREE.Mesh(GEO.box, mat);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  props.add(mesh);
  const solid = { minX: x - sx / 2, maxX: x + sx / 2, minZ: z - sz / 2, maxZ: z + sz / 2, h, dead: false };
  solids.push(solid);
  return { mesh, solid, x, z, hp: 0 };
}

function startMission(def) {
  if (def.cool > 0) { toast('That crew is laying low.'); return; }
  if (stars > 0) { toast('Lose the heat before the next job.'); return; }
  if (mission) return;
  mission = { def, t: 0, items: [], phase: 0, cp: 0, lasers: [], crates: [] };
  if (def.type === 'vault') {
    if (buildCity.vaultDoor) {
      const door = buildCity.vaultDoor;
      door.hp = 140;
      door.opened = false;
      door.bagsSpawned = false;
      door.mesh.visible = true;
      door.solid.dead = false;
      if (!solids.includes(door.solid)) solids.push(door.solid);
      mission.door = door;
      for (const laser of buildCity.vaultLasers || []) laser.mesh.visible = true;
    } else {
      const dx = def.x - def.lot.x;
      const dz = def.z - def.lot.z;
      const len = Math.hypot(dx, dz) || 1;
      const x = def.lot.x + (dx / len) * 8;
      const z = def.lot.z + (dz / len) * 8;
      const door = addSolidMesh(x, 1.4, z, 3.4, 2.8, 0.7, lambert(0xffc14d, 0xffc14d, 0.4), 3.2);
      door.hp = 150;
      door.mesh.rotation.y = yawToFace(-dx, -dz);
      mission.door = door;
    }
    setObj('On foot: shoot the vault or hack it. E hacks up close.');
  } else if (def.type === 'convoy') {
    const mesh = templates.van.clone(true);
    mesh.position.set(def.x, 0, def.z);
    props.add(mesh);
    mission.van = { x: def.x, z: def.z, dir: 1, hp: 180, alive: true, mesh, radius: 1.7 };
    setObj('Ram the armored truck.');
  } else if (def.type === 'diamond') {
    const spots = [[6, 0], [-6, 0], [0, 6], [0, -6]];
    mission.panes = spots.map(([ox, oz]) => {
      const pane = addSolidMesh(def.lot.x + ox * 0.55, 1.1, def.lot.z + oz * 0.55, Math.abs(ox) > 0 ? 0.3 : 4.5, 2.1, Math.abs(oz) > 0 ? 0.3 : 4.5, new THREE.MeshLambertMaterial({ color: 0x9ff6ff, transparent: true, opacity: 0.45 }), 2.2);
      pane.hp = 40;
      return pane;
    });
    setObj('Smash the glass.');
  } else if (def.type === 'atm') setObj('Hold the ATM ring for 15s.');
  else if (def.type === 'lab') setObj('Stay in the lab ring. Leaving resets the steal.');
  else if (def.type === 'vip') setObj('Pick up the witness.');
  else if (def.type === 'museum') {
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(GEO.box, new THREE.MeshBasicMaterial({ color: 0xff3355 }));
      mesh.scale.set(14, 0.08, 0.12);
      props.add(mesh);
      mission.lasers.push({ mesh, ang: i * 2.1 });
    }
    setObj('Stand in the safe pocket for 8s.');
  } else if (def.type === 'casino') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      spawnPickup(def.x + Math.cos(a) * 9, def.z + Math.sin(a) * 9, 'chip');
    }
    setObj('Collect the chips.');
  } else if (def.type === 'race') {
    mission.gates = def.points.map((p, i) => {
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.12, 6, 20), new THREE.MeshBasicMaterial({ color: i === 0 ? 0x39ffb6 : 0x3df0ff }));
      mesh.position.set(p.x, 2.2, p.z);
      props.add(mesh);
      return mesh;
    });
    setObj('Gate 1 of ' + def.points.length + '.');
  } else if (def.type === 'gold') {
    for (let i = 0; i < 6; i++) {
      spawnPickup(def.x, def.z, 'gem');
      const it = mission.items[i];
      const base = def.z + (i - 2.5) * 3;
      it.x = def.x;
      it.move = (item) => {
        item.z = base + Math.sin(gameT * 0.85 + i) * 14;
      };
    }
    setObj('Grab the bullion.');
  } else if (def.type === 'harbor') {
    spawnPickup(def.x, def.z + 2, 'gem');
    setObj('Pick up the contraband.');
  } else if (def.type === 'turf') {
    mission.crates = def.points.map((p) => {
      const crate = addSolidMesh(p.x + 8, 0.7, p.z + 8, 1.8, 1.4, 1.8, lambert(0xff8a1e, 0xff8a1e, 0.35), 1.6);
      crate.hp = 55;
      return crate;
    });
    setObj('Ram the rival caches.');
  }
}

function updateMission(dt) {
  if (!mission) return;
  const def = mission.def;
  const sp = hypot(player.vx, player.vz);
  if (def.type === 'vault' && mission.door && mission.door.hp > 0) {
    const d = hypot(player.x - mission.door.x, player.z - mission.door.z);
    if (!onFoot && d < 3.2 && sp > 8 && player.y < 1.3) {
      mission.door.hp -= sp * dt * 26 * (nitroOn ? 1.5 : 1);
      if (mission.door.hp <= 0) breachVault();
    }
    for (const laser of buildCity.vaultLasers || []) {
      if (!laser.mesh.visible) continue;
      const along = (player.x - laser.x) * laser.nx + (player.z - laser.z) * laser.nz;
      const side = Math.abs((player.x - laser.x) * laser.nz - (player.z - laser.z) * laser.nx);
      if (Math.abs(along) < laser.half && side < 0.45 && player.y < 1.7 && onFoot) {
        if (crashCd <= 0) {
          crashCd = 0.45;
          hurt(8);
          flashA = 0.28;
          blip(180, 0.1, 'sawtooth', 0.07);
        }
      }
    }
  }
  if (def.type === 'convoy' && mission.van && mission.van.hp > 0) {
    const van = mission.van;
    van.x += van.dir * 11 * dt;
    if (van.x > 175) van.dir = -1;
    if (van.x < -175) van.dir = 1;
    van.yaw = yawToFace(van.dir, 0);
    van.mesh.position.set(van.x, 0, van.z);
    van.mesh.rotation.y = van.yaw;
    const d = hypot(player.x - van.x, player.z - van.z);
    if (d < player.length * 0.45 + van.radius && sp > 7 && player.y < 1.2) {
      van.hp -= sp * dt * 20 * (nitroOn ? 1.8 : 1) * (save.vehicle === 'van' ? 1.35 : 1);
      if (crashCd <= 0) crash(Math.min(sp, 14));
    }
    setObj('Truck integrity ' + Math.max(0, Math.ceil(van.hp)) + '.');
    if (van.hp <= 0) {
      van.alive = false;
      spawnPickup(van.x, van.z, 'gem');
      setObj('Take the case.');
      burst(van.x, 1, van.z, 14);
    }
  }
  if (def.type === 'diamond' && mission.panes) {
    for (const pane of mission.panes) {
      if (pane.hp <= 0) continue;
      const d = hypot(player.x - pane.x, player.z - pane.z);
      if (d < 3.4 && sp > 7) {
        pane.hp -= sp * dt * 18;
        if (pane.hp <= 0) {
          pane.mesh.visible = false;
          pane.solid.dead = true;
          spawnPickup(pane.x, pane.z, 'gem');
          burst(pane.x, 1, pane.z, 8);
          noise(0.15, 0.25);
        }
      }
    }
  }
  if (def.type === 'atm' || def.type === 'lab') {
    const d = hypot(player.x - def.x, player.z - def.z);
    const need = def.type === 'atm' ? 15 : 12;
    if (d < 9) mission.t += dt;
    else if (def.type === 'lab') mission.t = Math.max(0, mission.t - dt * 2);
    setObj((def.type === 'atm' ? 'Hack ' : 'Download ') + Math.min(100, Math.floor((mission.t / need) * 100)) + '%');
    if (mission.t >= need) completeMission();
  }
  if (def.type === 'vip') {
    if (mission.phase === 0 && hypot(player.x - def.x, player.z - def.z) < 3.2) {
      mission.phase = 1;
      escort = true;
      dispatchT = 6;
      syncHeat();
      setObj('Deliver the witness to the south drop.');
    } else if (mission.phase === 1 && hypot(player.x - def.drop.x, player.z - def.drop.z) < 7) {
      escort = false;
      completeMission();
    }
  }
  if (def.type === 'museum') {
    const cx = def.lot.x;
    const cz = def.lot.z;
    let hit = false;
    for (const laser of mission.lasers) {
      laser.ang += dt * 0.85;
      const dirx = Math.cos(laser.ang);
      const dirz = -Math.sin(laser.ang);
      laser.mesh.position.set(cx, 1.05, cz);
      laser.mesh.rotation.y = laser.ang;
      const dx = player.x - cx;
      const dz = player.z - cz;
      const along = dx * dirx + dz * dirz;
      const side = dx * Math.sin(laser.ang) + dz * Math.cos(laser.ang);
      const safe = hypot(dx, dz) < 3.1;
      if (!safe && Math.abs(along) < 7 && Math.abs(side) < 0.7 && player.y < 1.6) hit = true;
    }
    if (hypot(player.x - cx, player.z - cz) < 3.1) mission.t += dt;
    if (hit && crashCd <= 0) {
      mission.t = 0;
      crashCd = 0.45;
      hurt(10);
      flashA = 0.3;
      blip(180, 0.12, 'sawtooth', 0.08);
    }
    setObj('Safe pocket ' + Math.min(8, mission.t).toFixed(1) + ' / 8s');
    if (mission.t >= 8) completeMission();
  }
  if (def.type === 'race') {
    mission.t += dt;
    const left = Math.max(0, 52 - mission.t);
    const cp = def.points[mission.cp];
    if (mission.gates) {
      mission.gates.forEach((g, i) => { g.material.color.set(i === mission.cp ? 0x39ffb6 : 0x226066); });
    }
    if (cp && hypot(player.x - cp.x, player.z - cp.z) < 6.5) {
      mission.cp++;
      blip(740, 0.08, 'square', 0.06);
      if (mission.cp >= def.points.length) completeMission();
    }
    if (mission) setObj('Gate ' + Math.min(def.points.length, mission.cp + 1) + ' / ' + def.points.length + '  ' + left.toFixed(0) + 's');
    if (mission && mission.t > 52) {
      toast('The syndicate left you.');
      cleanupMission();
      setObj('The race is cold. Find another ring.');
    }
  }
  if (def.type === 'turf') {
    let left = 0;
    for (const crate of mission.crates) {
      if (crate.hp <= 0) continue;
      left++;
      const d = hypot(player.x - crate.x, player.z - crate.z);
      if (d < 2.8 && sp > 9) {
        crate.hp -= sp * dt * 16;
        if (crate.hp <= 0) {
          crate.mesh.visible = false;
          crate.solid.dead = true;
          burst(crate.x, 0.8, crate.z, 10);
          noise(0.2, 0.3);
          left--;
        }
      }
    }
    setObj('Caches left ' + left);
    if (left <= 0) completeMission();
  }
  if (mission && mission.items.length) {
    const pending = collectItems();
    if (pending === 0 && def.type !== 'atm' && def.type !== 'lab' && def.type !== 'museum' && def.type !== 'race' && def.type !== 'vip' && def.type !== 'turf') {
      completeMission();
    }
  }
}

function makeCop(kind) {
  const template = kind === 'swat' ? templates.van : templates.police;
  const mesh = template.clone(true);
  const bar = new THREE.Group();
  const red = new THREE.Mesh(GEO.box, new THREE.MeshBasicMaterial({ color: 0xff2244 }));
  const blue = new THREE.Mesh(GEO.box, new THREE.MeshBasicMaterial({ color: 0x2266ff }));
  const s = template.scale.x || 1;
  red.scale.set(0.35 / s, 0.12 / s, 0.16 / s);
  blue.scale.set(0.35 / s, 0.12 / s, 0.16 / s);
  red.position.set(-0.22 / s, template.userData.height / s * 0.92, 0);
  blue.position.set(0.22 / s, template.userData.height / s * 0.92, 0);
  bar.add(red, blue);
  mesh.add(bar);
  scene.add(mesh);
  mesh.visible = false;
  return {
    kind, mesh, lights: { red, blue }, alive: false, x: 0, z: 0, yaw: 0, vx: 0, vz: 0,
    hp: 40, radius: template.userData.width * 0.46, disableT: 0, spinT: 0,
  };
}
function retireCop(c) {
  c.alive = false;
  c.mesh.visible = false;
}
function spawnCop(kind) {
  let c = cops.find((o) => !o.alive && o.kind === kind);
  if (!c) {
    c = makeCop(kind);
    cops.push(c);
  }
  c.alive = true;
  c.mesh.visible = true;
  c.hp = kind === 'swat' ? 130 : 34 + stars * 8;
  c.disableT = 0;
  c.spinT = 0;
  c.vx = 0;
  c.vz = 0;
  c.launchT = 3;
  const spot = copSpawnPoint(c);
  c.x = spot.x;
  c.z = spot.z;
  c.yaw = yawToFace(player.x - spot.x, player.z - spot.z);
  return c;
}
function copSpawnPoint(self) {
  const soft = [];
  if (parked.active) soft.push(parked);
  if (buildCity.vaultDoor) soft.push(buildCity.vaultDoor);
  const clearOf = (x, z) => {
    if (hypot(x - player.x, z - player.z) < 90) return false;
    for (const p of soft) if (hypot(x - p.x, z - p.z) < 28) return false;
    for (const o of cops) {
      if (!o.alive || o === self) continue;
      if (hypot(x - o.x, z - o.z) < 18) return false;
    }
    return !blocked(x, z, 1.8);
  };
  const spots = [];
  for (let i = 0; i < ROADS.length; i++) {
    for (let j = 0; j < ROADS.length; j++) {
      const x = ROADS[i];
      const z = ROADS[j];
      const d = hypot(x - player.x, z - player.z);
      if (d > 130 || !clearOf(x, z)) continue;
      spots.push({ x, z, d });
    }
  }
  if (spots.length) return spots[(Math.random() * spots.length) | 0];
  let best = null;
  for (let i = 0; i < ROADS.length; i++) {
    for (let j = 0; j < ROADS.length; j++) {
      const x = ROADS[i];
      const z = ROADS[j];
      if (!clearOf(x, z) || blocked(x, z, 1.8)) continue;
      const d = hypot(x - player.x, z - player.z);
      if (!best || d < best.d) best = { x, z, d };
    }
  }
  if (best) return best;
  const x = clamp(Math.round((player.x + (player.x >= 0 ? -120 : 120)) / STEP) * STEP, -200, 200);
  const z = clamp(Math.round(player.z / STEP) * STEP, -200, 200);
  return { x, z };
}
function syncHeat() {
  let policeNeed = 0;
  let swatNeed = 0;
  if (stars > 0) {
    policeNeed = [0, 2, 3, 4, 4, 5][stars] || 0;
    swatNeed = stars >= 5 ? 2 : stars >= 4 ? 1 : 0;
  } else if (escort) policeNeed = 2;
  const live = (kind) => cops.filter((c) => c.alive && c.kind === kind);
  for (const c of live('police').slice(policeNeed)) retireCop(c);
  for (const c of live('swat').slice(swatNeed)) retireCop(c);
  if (dispatchT > 0) return;
  while (live('police').length < policeNeed) spawnCop('police');
  while (live('swat').length < swatNeed) spawnCop('swat');
}
function damageCop(c, amount) {
  if (!c.alive) return;
  c.hp -= amount;
  burst(c.x, 0.8, c.z, 4);
  if (c.hp <= 0) {
    retireCop(c);
    save.career.cops += 1;
    const scrap = grantTrunk(180);
    burst(c.x, 1, c.z, 16);
    noise(0.28, 0.45);
    toast('+$' + scrap + ' scrap in the trunk.');
    if (stars > 0) setTimeout(syncHeat, 6000);
  }
}
function updateCops(dt) {
  const blink = Math.sin(gameT * 14) > 0;
  for (const c of cops) {
    if (!c.alive) continue;
    if (c.disableT > 0) {
      c.disableT -= dt;
      c.vx *= Math.exp(-4 * dt);
      c.vz *= Math.exp(-4 * dt);
    } else if (c.spinT > 0) {
      c.spinT -= dt;
      c.yaw += 5 * dt;
      c.vx *= Math.exp(-2.2 * dt);
      c.vz *= Math.exp(-2.2 * dt);
    } else {
      const dx = player.x - c.x;
      const dz = player.z - c.z;
      const dist = hypot(dx, dz) || 1;
      let tx = dx / dist;
      let tz = dz / dist;
      const f = forwardXZ(c.yaw);
      const r = rightXZ(c.yaw);
      const charging = stars > 0 && dist < 46;
      if (!charging && blocked(c.x + f.x * 8, c.z + f.z * 8, c.radius * 0.9)) {
        const leftBlocked = blocked(c.x - r.x * 5, c.z - r.z * 5, c.radius);
        const rightBlocked = blocked(c.x + r.x * 5, c.z + r.z * 5, c.radius);
        if (rightBlocked && !leftBlocked) { tx = -r.x; tz = -r.z; }
        else { tx = r.x; tz = r.z; }
      }
      const desired = yawToFace(tx, tz);
      let diff = desired - c.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turn = c.kind === 'swat' ? 1.8 : 2.6;
      c.yaw += clamp(diff, -turn * dt, turn * dt);
      const ff = forwardXZ(c.yaw);
      let maxS = (26 + stars * 3) * (c.kind === 'swat' ? 0.8 : 1);
      let accel = 42;
      if (c.launchT > 0) {
        c.launchT -= dt;
        accel = 28;
      } else if (stars > 0 && dist < 48) {
        accel = 96;
        maxS = Math.max(maxS, 40 + stars * 3);
        c.vx += (dx / dist) * 58 * dt;
        c.vz += (dz / dist) * 58 * dt;
      }
      c.vx += ff.x * accel * dt;
      c.vz += ff.z * accel * dt;
      const sp = hypot(c.vx, c.vz) || 1;
      if (sp > maxS) { c.vx *= maxS / sp; c.vz *= maxS / sp; }
    }
    c.x += c.vx * dt;
    c.z += c.vz * dt;
    resolveCircle(c, c.radius);
    for (const o of oils) {
      if (o.life <= 0) continue;
      if (hypot(c.x - o.x, c.z - o.z) < 2.2) {
        c.spinT = Math.max(c.spinT, 1.15);
        c.vx *= 0.4; c.vz *= 0.4;
      }
    }
    const pd = hypot(c.x - player.x, c.z - player.z);
    const minD = c.radius + Math.max(0.8, player.width * 0.42);
    if (pd < minD && player.y < 1.1) {
      const nx = (player.x - c.x) / Math.max(pd, 0.001);
      const nz = (player.z - c.z) / Math.max(pd, 0.001);
      const pen = minD - pd;
      player.x += nx * pen * 0.55;
      player.z += nz * pen * 0.55;
      c.x -= nx * pen * 0.45;
      c.z -= nz * pen * 0.45;
      const impact = hypot(player.vx - c.vx, player.vz - c.vz);
      if (impact > 4.5 && crashCd <= 0 && !onFoot) {
        const ram = (nitroOn ? 2.1 : 1) * (save.vehicle === 'van' ? 1.55 : 1);
        damageCop(c, impact * 1.3 * ram);
        hurt(impact * 0.95 * (nitroOn ? 0.45 : 1) * (save.vehicle === 'van' ? 0.62 : 1));
        shake = Math.min(1.25, impact / 14);
        burst((player.x + c.x) * 0.5, 0.7, (player.z + c.z) * 0.5, 14);
        noise(0.12, 0.62);
        crashCd = 0.28;
      }
    }
    c.mesh.position.set(c.x, 0, c.z);
    c.mesh.rotation.y = c.yaw;
    c.lights.red.visible = blink;
    c.lights.blue.visible = !blink;
  }
}

function clearHazards() {
  for (const h of hazards) {
    scene.remove(h.mesh);
    if (h.solid) h.solid.dead = true;
  }
  hazards.length = 0;
  purgeDeadSolids();
}
function spawnRoadblock() {
  const f = forwardXZ(player.yaw);
  const r = rightXZ(player.yaw);
  const cx = player.x + f.x * 26;
  const cz = player.z + f.z * 26;
  for (let i = -1; i <= 1; i++) {
    const x = cx + r.x * i * 2.4;
    const z = cz + r.z * i * 2.4;
    if (blocked(x, z, 0.8)) continue;
    const mesh = new THREE.Mesh(GEO.box, lambert(0xff3355, 0xff3355, 0.4));
    mesh.scale.set(2.1, 1.1, 0.8);
    mesh.position.set(x, 0.55, z);
    mesh.rotation.y = player.yaw;
    scene.add(mesh);
    const solid = { minX: x - 1.1, maxX: x + 1.1, minZ: z - 1.1, maxZ: z + 1.1, h: 1.15, dead: false };
    solids.push(solid);
    hazards.push({ mesh, solid, life: 16, kind: 'block' });
  }
}
function spawnSpikes() {
  const f = forwardXZ(player.yaw);
  const x = player.x + f.x * 18;
  const z = player.z + f.z * 18;
  const mesh = new THREE.Mesh(GEO.box, new THREE.MeshBasicMaterial({ color: 0xdddddd }));
  mesh.scale.set(5.5, 0.08, 1.3);
  mesh.position.set(x, 0.08, z);
  mesh.rotation.y = player.yaw;
  scene.add(mesh);
  hazards.push({ mesh, solid: null, life: 14, kind: 'spike', x, z, hit: false });
}
let hazardT = 0;
function updateHazards(dt) {
  if (stars >= 3) {
    hazardT += dt;
    if (hazardT > 12) {
      hazardT = 0;
      spawnRoadblock();
      if (stars >= 4) spawnSpikes();
    }
  } else hazardT = 0;
  for (let i = hazards.length - 1; i >= 0; i--) {
    const h = hazards[i];
    h.life -= dt;
    if (h.kind === 'spike' && !h.hit && player.y < 0.7 && hypot(player.x - h.x, player.z - h.z) < 3.1) {
      h.hit = true;
      player.vx *= 0.28;
      player.vz *= 0.28;
      hurt(18);
      shake = 0.7;
      toast('Spike strip.');
      noise(0.2, 0.35);
    }
    if (h.life <= 0) {
      scene.remove(h.mesh);
      if (h.solid) h.solid.dead = true;
      hazards.splice(i, 1);
    }
  }
}

function dropOil() {
  if (oilCd > 0) return;
  oilCd = 3.2;
  const f = forwardXZ(player.yaw);
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(1.7, 14), new THREE.MeshBasicMaterial({ color: 0x1a1208, transparent: true, opacity: 0.85, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(player.x - f.x * player.length * 0.55, 0.06, player.z - f.z * player.length * 0.55);
  scene.add(mesh);
  oils.push({ mesh, x: mesh.position.x, z: mesh.position.z, life: 8 });
  noise(0.12, 0.12);
}
function fireEmp() {
  empRing.position.set(player.x, 0.4, player.z);
  empRing.scale.setScalar(0.2);
  empRing.visible = true;
  empRing.userData.life = 0.45;
  for (const c of cops) {
    if (!c.alive) continue;
    if (hypot(c.x - player.x, c.z - player.z) < 22) {
      c.disableT = 3.2;
      c.vx = 0; c.vz = 0;
    }
  }
  noise(0.25, 0.3);
  blip(140, 0.2, 'sawtooth', 0.1);
  toast('EMP.');
}
function useRepair() {
  if (repairCd > 0) { toast('Repair cooling ' + Math.ceil(repairCd) + 's'); return; }
  armor = stats().armorMax;
  repairCd = stats().repairCd;
  blip(520, 0.1, 'sine', 0.07);
  toast('Armor patched.');
}
function useBribe() {
  const st = stats();
  if (!st.bribeOn) { toast('Buy the bribe in the garage.'); return; }
  if (bribeCd > 0) { toast('Bribe cooling ' + Math.ceil(bribeCd) + 's'); return; }
  if (stars <= 0) { toast('No heat to buy off.'); return; }
  stars -= 1;
  bribeCd = st.bribeCd;
  heatTimer = 0;
  toast(stars ? 'One star bought off.' : 'The board is clean.');
  chime();
  syncHeat();
}
function useGadget(edge) {
  const st = stats();
  if (edge.oil) dropOil();
  if (edge.emp) {
    if (!st.empOn) toast('Buy the EMP in the garage.');
    else if (empCd > 0) toast('EMP cooling ' + Math.ceil(empCd) + 's');
    else { fireEmp(); empCd = st.empCd; }
  }
  if (edge.repair) useRepair();
  if (edge.bribe) useBribe();
}

function nearestTarget() {
  let best = null;
  let bd = 46;
  for (const c of cops) {
    if (!c.alive) continue;
    const d = hypot(c.x - player.x, c.z - player.z);
    if (d < bd) { bd = d; best = c; }
  }
  if (mission && mission.van && mission.van.alive && mission.van.hp > 0) {
    const d = hypot(mission.van.x - player.x, mission.van.z - player.z);
    if (d < bd) best = mission.van;
  }
  return best;
}
let fireCd = 0;
function shoot(target) {
  const shot = shots.find((s) => !s.alive);
  if (!shot) return;
  shot.alive = true;
  shot.life = 1.1;
  shot.grenade = false;
  shot.mesh.scale.setScalar(1);
  shot.dmg = stats().damage * (power.dmg > 0 ? 2 : 1) * (nitroOn ? 1.15 : 1);
  shot.x = player.x;
  shot.y = player.y + player.height * 0.72;
  shot.z = player.z;
  const dx = target.x - shot.x;
  const dz = target.z - shot.z;
  const d = hypot(dx, dz) || 1;
  shot.vx = (dx / d) * 76;
  shot.vz = (dz / d) * 76;
  shot.mesh.visible = true;
  shot.mesh.position.set(shot.x, shot.y, shot.z);
  blip(920, 0.05, 'square', 0.05);
}
function updateShots(dt) {
  for (const s of shots) {
    if (!s.alive) continue;
    s.life -= dt;
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    s.mesh.position.set(s.x, s.y, s.z);
    let hit = null;
    for (const c of cops) {
      if (c.alive && hypot(c.x - s.x, c.z - s.z) < c.radius + 0.4) { hit = c; break; }
    }
    if (!hit && mission && mission.van && mission.van.alive && hypot(mission.van.x - s.x, mission.van.z - s.z) < 2) {
      mission.van.hp -= s.dmg;
      burst(s.x, s.y, s.z, 4);
      s.alive = false;
      s.mesh.visible = false;
      if (mission.van.hp <= 0) {
        mission.van.alive = false;
        spawnPickup(mission.van.x, mission.van.z, 'gem');
        setObj('Take the case.');
      }
      continue;
    }
    if (hit) {
      damageCop(hit, s.dmg);
      burst(s.x, s.y, s.z, s.grenade ? 12 : 5);
      if (s.grenade) explodeGrenade(s);
      s.alive = false;
      s.mesh.visible = false;
      continue;
    }
    if (mission && mission.door && mission.door.hp > 0 && hypot(mission.door.x - s.x, mission.door.z - s.z) < 1.7 && s.y < 2.4) {
      mission.door.hp -= s.dmg * (s.grenade ? 4 : 1);
      burst(s.x, s.y, s.z, 6);
      if (s.grenade) explodeGrenade(s);
      s.alive = false;
      s.mesh.visible = false;
      if (mission.door.hp <= 0) breachVault();
      continue;
    }
    if (s.life <= 0 || blocked(s.x, s.z, 0.2)) {
      if (s.grenade) explodeGrenade(s);
      else if (s.life > 0) burst(s.x, s.y, s.z, 4);
      s.alive = false;
      s.mesh.visible = false;
    }
  }
}

let markT = 0;
function syncFootUi() {
  const bar = $('hotbar');
  if (bar) {
    bar.hidden = !onFoot;
    for (const btn of bar.querySelectorAll('button')) btn.classList.toggle('on', Number(btn.dataset.w) === weapon);
  }
  const exitBtn = $('exit-btn');
  if (exitBtn) exitBtn.textContent = onFoot ? 'ENTER CAR' : 'EXIT CAR';
}
function toggleFoot() {
  if (!player.mesh || mode !== 'play') return;
  if (!onFoot) {
    parked.x = player.x;
    parked.z = player.z;
    parked.yaw = player.yaw;
    parked.active = true;
    const side = rightXZ(player.yaw);
    player.x += side.x * (player.width * 0.65 + 0.7);
    player.z += side.z * (player.width * 0.65 + 0.7);
    player.vx = 0;
    player.vz = 0;
    player.y = 0;
    player.jumpT = -1;
    carLength = player.length;
    carWidth = player.width;
    carHeight = player.height;
    player.length = 0.7;
    player.width = 0.7;
    player.height = 1.7;
    setPlayerMode('onFoot');
    if (player.foot) player.foot.visible = true;
    toast('On foot.');
  } else if (parked.active && hypot(player.x - parked.x, player.z - parked.z) < 6.5) {
    player.x = parked.x;
    player.z = parked.z;
    player.yaw = parked.yaw;
    player.vx = 0;
    player.vz = 0;
    player.y = 0;
    player.length = carLength;
    player.width = carWidth;
    player.height = carHeight;
    setPlayerMode('driving');
    parked.active = false;
    if (player.foot) player.foot.visible = false;
    toast('Back in the seat.');
  } else {
    toast('Get closer to the car.');
  }
  syncFootUi();
}
function fireFoot() {
  const shot = shots.find((s) => !s.alive);
  if (!shot) return;
  const f = forwardXZ(player.yaw);
  const side = rightXZ(player.yaw);
  shot.alive = true;
  shot.grenade = weapon === 3;
  shot.life = shot.grenade ? 1.5 : 0.75;
  shot.dmg = stats().damage * (power.dmg > 0 ? 2 : 1) * (weapon === 2 ? 0.42 : weapon === 3 ? 2.4 : 1);
  shot.x = player.x + f.x * 0.65 + side.x * 0.22;
  shot.y = 1.2;
  shot.z = player.z + f.z * 0.65 + side.z * 0.22;
  const speed = weapon === 3 ? 16 : weapon === 2 ? 58 : 48;
  shot.vx = f.x * speed;
  shot.vz = f.z * speed;
  shot.mesh.visible = true;
  shot.mesh.material.color.set(shot.grenade ? 0x7cf6ff : 0xffe27a);
  shot.mesh.scale.setScalar(shot.grenade ? 1.8 : 1);
  fireCd = weapon === 2 ? 0.08 : weapon === 3 ? 0.9 : 0.26;
  blip(weapon === 2 ? 1460 : weapon === 3 ? 210 : 860, 0.045, 'square', 0.055);
}
function explodeGrenade(s) {
  burst(s.x, 0.8, s.z, 16);
  noise(0.2, 0.4);
  blip(90, 0.16, 'sawtooth', 0.08);
  for (const c of cops) {
    if (!c.alive) continue;
    if (hypot(c.x - s.x, c.z - s.z) < 8) {
      c.disableT = Math.max(c.disableT, 2.4);
      damageCop(c, 18);
    }
  }
  if (mission && mission.door && mission.door.hp > 0 && hypot(mission.door.x - s.x, mission.door.z - s.z) < 7) {
    mission.door.hp = 0;
    breachVault();
  }
}
function breachVault() {
  const door = mission && mission.door;
  if (!door || door.opened) return;
  door.hp = 0;
  door.opened = true;
  if (door.mesh) door.mesh.visible = false;
  if (door.solid) door.solid.dead = true;
  for (const laser of buildCity.vaultLasers || []) laser.mesh.visible = false;
  if (!door.bagsSpawned) {
    door.bagsSpawned = true;
    const spots = door.bagSpots || [];
    if (spots.length) {
      for (const p of spots) spawnPickup(p.x, p.z, 'gem');
    } else {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        spawnPickup(door.x + Math.cos(a) * 2.2, door.z + Math.sin(a) * 2.2, 'gem');
      }
    }
  }
  setObj('Grab the cash bags, then get back to the car.');
  burst(door.x, 1.2, door.z, 16);
  noise(0.3, 0.45);
}
function updateOnFoot(dt) {
  const steer = steerInput();
  const gas = gasOn();
  const brake = brakeOn();
  player.yaw += steer * 2.5 * dt;
  const f = forwardXZ(player.yaw);
  let sp = 0;
  if (gas) sp = nitroHeld() ? 11.2 : 6.1;
  else if (brake) sp = -4.4;
  player.vx = f.x * sp;
  player.vz = f.z * sp;
  player.x += player.vx * dt;
  player.z += player.vz * dt;
  player.y = 0;
  resolvePlayer(false);
  if (player.foot) {
    player.foot.visible = true;
    player.foot.rotation.y = player.yaw;
    if (player.foot.userData.mixer) {
      player.foot.position.set(player.x, 0, player.z);
      const moving = Math.abs(sp) > 0.4;
      playActor(player.foot, !moving ? 'idle' : (sp > 8 ? 'run' : 'walk'), 0.12);
      const action = player.foot.userData.actions[player.foot.userData.clipName];
      if (action) action.timeScale = sp < -0.4 ? -1 : 1;
      player.foot.userData.mixer.update(dt);
    } else {
      footBob += Math.abs(sp) > 0.4 ? dt * 11 : 0;
      player.foot.position.set(player.x, Math.abs(Math.sin(footBob)) * 0.07, player.z);
    }
  }
  if (player.mesh && parked.active) {
    player.mesh.position.set(parked.x, 0, parked.z);
    player.mesh.rotation.y = parked.yaw;
  }
  if (shadow) {
    shadow.position.set(player.x, 0.04, player.z);
    shadow.scale.setScalar(0.55);
  }
  if (glow) glow.visible = false;
  if (passenger) passenger.visible = false;
  if (fireHeld() && fireCd <= 0) fireFoot();
}
function updateSmoke(dt) {
  const low = armor < stats().armorMax * 0.34 && started && mode === 'play';
  smokeT -= dt;
  if (low && smokeT <= 0) {
    smokeT = 0.11;
    let puff = smokes.find((p) => p.life <= 0);
    if (!puff) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 5), new THREE.MeshBasicMaterial({ color: 0x6a7384, transparent: true, depthWrite: false }));
      scene.add(mesh);
      puff = { mesh, life: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0 };
      smokes.push(puff);
    }
    const f = forwardXZ(onFoot ? player.yaw : (parked.active ? parked.yaw : player.yaw));
    const ox = onFoot ? player.x : (parked.active ? parked.x : player.x);
    const oz = onFoot ? player.z : (parked.active ? parked.z : player.z);
    puff.life = 0.8;
    puff.x = ox - f.x * 1.4;
    puff.y = 0.45;
    puff.z = oz - f.z * 1.4;
    puff.vx = -f.x * 0.6 + (Math.random() - 0.5);
    puff.vz = -f.z * 0.6 + (Math.random() - 0.5);
  }
  for (const p of smokes) {
    if (p.life <= 0) { p.mesh.visible = false; continue; }
    p.life -= dt;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.y += dt * 0.8;
    p.mesh.visible = true;
    p.mesh.position.set(p.x, p.y, p.z);
    p.mesh.scale.setScalar(1 + (0.8 - p.life) * 2.2);
    p.mesh.material.opacity = Math.max(0, p.life);
  }
}
function updatePlayer(dt, edge) {
  if (edge.exit) toggleFoot();
  crashCd = Math.max(0, crashCd - dt);
  oilCd = Math.max(0, oilCd - dt);
  empCd = Math.max(0, empCd - dt);
  repairCd = Math.max(0, repairCd - dt);
  bribeCd = Math.max(0, bribeCd - dt);
  fireCd = Math.max(0, fireCd - dt);
  const st = stats();
  if (playerMode === 'onFoot') {
    if (edge.repair) useRepair();
    updateOnFoot(dt);
    return;
  }
  useGadget(edge);
  const gas = gasOn();
  const brake = brakeOn();
  const steer = steerInput();
  const infNitro = power.nitro > 0 && gas;
  if (infNitro || (nitroHeld() && nitro > 1 && (gas || hypot(player.vx, player.vz) > 6))) {
    nitroOn = true;
    if (!infNitro) nitro = Math.max(0, nitro - 30 * dt);
  } else {
    nitroOn = false;
    nitro = Math.min(st.nitroMax, nitro + st.nitroRegen * dt);
  }
  const f0 = forwardXZ(player.yaw);
  const moving = player.vx * f0.x + player.vz * f0.z;
  const spNow = hypot(player.vx, player.vz);
  const turn = (1.05 + Math.min(spNow, 24) / 24 * 1.45) * st.handling;
  player.yaw += steer * turn * dt * (moving < -1 ? -1 : 1);
  const f = forwardXZ(player.yaw);
  const r = rightXZ(player.yaw);
  let fs = player.vx * f.x + player.vz * f.z;
  let ls = player.vx * r.x + player.vz * r.z;
  const accel = st.accel * (nitroOn ? 1.55 : 1) * (player.y > 0.45 ? 0.3 : 1);
  if (gas) fs += accel * dt;
  if (brake) fs -= accel * 0.9 * dt;
  const drift = Math.abs(steer) > 0.55 && Math.abs(fs) > 11 && player.y < 0.4;
  noteDrift(dt, drift);
  ls *= Math.exp(-((drift ? 1.65 : 7.4) * st.handling) * dt);
  fs *= Math.exp(-0.25 * dt);
  if (!gas && !brake) {
    const dec = 11 * dt;
    if (Math.abs(fs) <= dec) fs = 0;
    else fs -= Math.sign(fs) * dec;
  }
  fs = clamp(fs, -st.maxSpeed * 0.45, st.maxSpeed * (nitroOn ? 1.36 : 1));
  player.vx = f.x * fs + r.x * ls;
  player.vz = f.z * fs + r.z * ls;
  if (player.jumpT >= 0) {
    player.jumpT += dt;
    const u = player.jumpT / 0.86;
    player.y = Math.sin(Math.min(u, 1) * Math.PI) * 3.15;
    if (u >= 1) {
      player.jumpT = -1;
      player.y = 0;
      const air = grantTrunk(80);
      toast('Air time +$' + air);
      chime();
    }
  } else if (spNow > 14) {
    for (const ramp of buildCity.ramps) {
      if (hypot(player.x - ramp.x, player.z - ramp.z) < 4.2) {
        player.jumpT = 0;
        slowLeft = 2.05;
      }
    }
  }
  player.x += player.vx * dt;
  player.z += player.vz * dt;
  resolvePlayer(player.y > 1.05);
  markT -= dt;
  if (drift && player.y < 0.3 && spNow > 8 && markT <= 0) {
    markT = 0.08;
    layMark();
  }
  if (fireHeld() && fireCd <= 0) {
    const target = nearestTarget();
    if (target) {
      shoot(target);
      fireCd = 1 / st.fireRate;
    }
  }
  player.mesh.position.set(player.x, player.y, player.z);
  player.mesh.rotation.y = player.yaw;
  shadow.position.set(player.x, 0.045, player.z);
  if (glow) {
    glow.visible = !!save.underglow;
    glow.position.set(player.x, 0.18, player.z);
  }
  if (passenger) {
    const show = !!(mission && mission.def.type === 'vip' && mission.phase === 1);
    passenger.visible = show;
    passenger.position.set(player.x, player.y + 1.35, player.z);
  }
}

function updateCamera(dt) {
  const f = forwardXZ(player.yaw);
  let dist = onFoot ? 5.6 : 11.2 + (save.vehicle === 'van' ? 1.4 : 0);
  if (onFoot) {
    const vault = MISSIONS.find((m) => m.id === 'vault');
    if (vault && hypot(player.x - vault.lot.x, player.z - vault.lot.z) < 14) dist = 2.15;
  }
  const height = (onFoot ? 2.5 : 5.4) + player.y * 0.25;
  const tx = player.x - f.x * dist;
  const ty = player.y + height;
  const tz = player.z - f.z * dist;
  const k = 1 - Math.exp(-4.2 * dt);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  cam.z += (tz - cam.z) * k;
  shake = Math.max(0, shake - dt * 1.7);
  camera.position.set(cam.x + (Math.random() - 0.5) * shake * 0.55, cam.y + (Math.random() - 0.5) * shake * 0.35, cam.z);
  const look = onFoot ? 2.1 : 4.5;
  camera.lookAt(player.x + f.x * look, player.y + (onFoot ? 1.25 : 1.1), player.z + f.z * look);
  const fov = (nitroOn ? 70 : 62) + (innerHeight > innerWidth ? 8 : 0);
  if (Math.abs(camera.fov - fov) > 0.5) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}

function updateAudio() {
  if (!audio) return;
  const sp = hypot(player.vx, player.vz);
  audio.t += 0.016;
  audio.engine.frequency.value = 42 + sp * 3.1 + (gasOn() ? 28 : 0) + (nitroOn ? 40 : 0);
  audio.filter.frequency.value = 380 + sp * 18;
  audio.eg.gain.value = mode === 'play' ? 0.035 + Math.min(0.07, sp * 0.0022) + (gasOn() ? 0.02 : 0) : 0.01;
  const siren = (stars > 0 || escort) && mode === 'play';
  const w = (Math.sin(audio.t * 8) + 1) / 2;
  audio.sg1.gain.value = siren ? 0.03 * w : 0;
  audio.sg2.gain.value = siren ? 0.03 * (1 - w) : 0;
}

function setGarageDoor(shut) {
  const door = buildCity.garageDoor;
  if (!door) return;
  const target = shut ? door.userData.shutY : door.userData.openY;
  door.position.y += (target - door.position.y) * 0.28;
  const span = door.userData.openY - door.userData.shutY;
  const closed = span > 0 ? (door.userData.openY - door.position.y) / span : 0;
  door.visible = closed > 0.04;
}
function tryBank() {
  if (!inSafehouse()) {
    bankLatch = false;
    setGarageDoor(false);
    return;
  }
  setGarageDoor(true);
  if (stars > 0 && !escort) {
    stars = 0;
    heatTimer = 0;
    dispatchT = 0;
    clearHazards();
    syncHeat();
    toast('Door down. Heat is gone.');
  }
  if (!bankLatch && hypot(player.vx, player.vz) < 12) {
    bankLatch = true;
    if (carried > 0) {
      cash += carried;
      toast('Banked $' + carried + '.');
      chime();
      carried = 0;
      save.cash = cash;
      saveGame();
    }
    openShop();
  }
}
function updateHeat(dt) {
  if (dispatchT > 0) {
    dispatchT -= dt;
    if (dispatchT <= 0) {
      dispatchT = 0;
      syncHeat();
    }
  } else if (stars > 0 && nearestCopDist() > 54 && !inSafehouse()) heatTimer += dt;
  else if (!(inSafehouse() && nearestCopDist() > 20)) heatTimer = Math.max(0, heatTimer - dt);
  if (stars > 0 && heatTimer > 8) {
    stars -= 1;
    heatTimer = 0;
    toast(stars ? stars + ' star' + (stars > 1 ? 's' : '') + ' left.' : 'Heat cleared.');
    syncHeat();
    if (stars < 3) clearHazards();
  }
}

function promptText() {
  const npc = nearestNPC();
  if (npc) return 'E  Talk to ' + npc.name;
  if (!mission && stars === 0) {
    for (const m of MISSIONS) {
      if (hypot(player.x - m.x, player.z - m.z) < 11) {
        return m.cool > 0 ? m.name + ' cooling' : 'E  ' + m.name;
      }
    }
  }
  if (inSafehouse() && stars === 0 && nearestCopDist() > 18 && hypot(player.vx, player.vz) < 8) return 'E  Open garage';
  return '';
}
function doInteract() {
  const npc = nearestNPC();
  if (npc) { openDialogue(npc); return; }
  if (mission && mission.def && mission.def.type === 'vault' && mission.door && mission.door.hp > 0 && onFoot) {
    if (hypot(player.x - mission.door.x, player.z - mission.door.z) < 2.6) {
      breachVault();
      return;
    }
  }
  if (!mission && stars === 0) {
    for (const m of MISSIONS) {
      if (hypot(player.x - m.x, player.z - m.z) < 11) { startMission(m); return; }
    }
  } else if (!mission && stars > 0) {
    for (const m of MISSIONS) {
      if (hypot(player.x - m.x, player.z - m.z) < 11) { toast('Lose the heat first.'); return; }
    }
  }
  if (inSafehouse()) openShop();
}
function checkRingEntry() {
  if (mode !== 'play' || mission || stars > 0) return;
  for (const m of MISSIONS) {
    if (m.cool > 0) continue;
    if (hypot(player.x - m.x, player.z - m.z) < 7.2) {
      startMission(m);
      return;
    }
  }
}

const mapCanvas = $('minimap');
const mapCtx = mapCanvas.getContext('2d');
function drawMap() {
  const w = mapCanvas.width;
  const h = mapCanvas.height;
  const ctx = mapCtx;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(6,8,18,0.92)';
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, w / 2 - 1, 0, Math.PI * 2);
  ctx.fill();
  const scale = (w * 0.5 - 8) / 210;
  const to = (x, z) => [w / 2 + x * scale, h / 2 + z * scale];
  ctx.strokeStyle = 'rgba(90,100,130,0.85)';
  ctx.lineWidth = 2;
  for (const road of ROADS) {
    let a = to(road, -200); let b = to(road, 200);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    a = to(-200, road); b = to(200, road);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  let p = to(0, 0);
  ctx.fillStyle = '#39ffb6';
  ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, 7); ctx.fill();
  for (const m of MISSIONS) {
    p = to(m.x, m.z);
    ctx.fillStyle = mission && mission.def === m ? '#ffffff' : m.cool > 0 ? '#445066' : '#ff3ec8';
    ctx.fillRect(p[0] - 2, p[1] - 2, 4, 4);
  }
  ctx.fillStyle = '#ffe14a';
  for (const n of npcs) {
    p = to(n.x, n.z);
    ctx.fillRect(p[0] - 1.5, p[1] - 1.5, 3, 3);
  }
  ctx.fillStyle = '#ff3355';
  for (const c of cops) if (c.alive) {
    p = to(c.x, c.z);
    ctx.beginPath(); ctx.arc(p[0], p[1], 2.4, 0, 7); ctx.fill();
  }
  if (street) {
    p = to(street.x, street.z);
    ctx.fillStyle = street.kind === 'crate' ? '#39ffb6' : street.kind === 'truck' ? '#ffc14d' : '#ffffff';
    ctx.beginPath(); ctx.arc(p[0], p[1], 3, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#ffd24a';
  for (const it of worldLoot) {
    p = to(it.x, it.z);
    ctx.fillRect(p[0] - 1.5, p[1] - 1.5, 3, 3);
  }
  const f = forwardXZ(player.yaw);
  const r = rightXZ(player.yaw);
  p = to(player.x, player.z);
  ctx.fillStyle = '#3df0ff';
  ctx.beginPath();
  ctx.moveTo(p[0] + f.x * 8, p[1] + f.z * 8);
  ctx.lineTo(p[0] - f.x * 4 + r.x * 4, p[1] - f.z * 4 + r.z * 4);
  ctx.lineTo(p[0] - f.x * 4 - r.x * 4, p[1] - f.z * 4 - r.z * 4);
  ctx.closePath();
  ctx.fill();
}
function updateArrow() {
  let tx = null; let tz = null;
  if (mission) {
    const def = mission.def;
    if (def.type === 'vip' && mission.phase === 1) { tx = def.drop.x; tz = def.drop.z; }
    else if (def.type === 'race') { const p = def.points[mission.cp]; if (p) { tx = p.x; tz = p.z; } }
    else if (def.type === 'museum' || def.type === 'diamond') { tx = def.lot.x; tz = def.lot.z; }
    else { tx = def.x; tz = def.z; }
  } else if (carried > 0 || stars > 0) { tx = 26; tz = -22; }
  const wrap = $('arrow-wrap');
  if (tx == null) { wrap.hidden = true; return; }
  wrap.hidden = false;
  const f = forwardXZ(player.yaw);
  const r = rightXZ(player.yaw);
  const dx = tx - player.x;
  const dz = tz - player.z;
  const ahead = dx * f.x + dz * f.z;
  const side = dx * r.x + dz * r.z;
  $('arrow').style.transform = 'rotate(' + Math.atan2(side, ahead) + 'rad)';
}

function updateHUD() {
  $('cash').textContent = '$' + cash;
  $('carried').textContent = (onFoot ? 'Bag $' : 'Trunk $') + carried;
  let starTxt = '';
  for (let i = 0; i < 5; i++) starTxt += i < stars ? '★' : '☆';
  const starEl = $('stars');
  starEl.textContent = stars ? starTxt : escort ? 'ESCORT' : '';
  starEl.classList.toggle('on', stars > 0);
  $('objective').textContent = objective;
  const st = stats();
  $('armor-fill').style.width = clamp(armor / st.armorMax, 0, 1) * 100 + '%';
  $('nitro-fill').style.width = clamp(nitro / st.nitroMax, 0, 1) * 100 + '%';
  $('speed').innerHTML = Math.round(hypot(player.vx, player.vz) * 2.4) + '<small> MPH</small>';
  const comboEl = $('combo');
  if (combo > 1) { comboEl.hidden = false; comboEl.textContent = combo + 'x'; }
  else comboEl.hidden = true;
  const bits = [];
  if (power.dmg > 0) bits.push('2x DMG ' + Math.ceil(power.dmg) + 's');
  if (power.shield > 0) bits.push('SHIELD ' + Math.ceil(power.shield) + 's');
  if (power.nitro > 0) bits.push('INF NITRO ' + Math.ceil(power.nitro) + 's');
  $('power').textContent = bits.join('  ');
  $('rank').textContent = rankName();
  $('vignette').classList.toggle('hurt', armor < st.armorMax * 0.28);
  const text = mode === 'play' ? promptText() : '';
  $('prompt').hidden = !text;
  $('prompt').textContent = text;
  $('interact-btn').hidden = !text;
  if (text) $('interact-btn').textContent = text.indexOf('Talk') >= 0 ? 'TALK' : text.indexOf('garage') >= 0 ? 'GARAGE' : 'ROB';
  flashA = Math.max(0, flashA - 0.016);
  $('flash').style.opacity = String(flashA);
}

function renderShop() {
  $('shop-cash').textContent = '$' + cash + ' banked';
  const up = $('shop-upgrades');
  up.textContent = '';
  for (const u of UPGRADES) {
    const lv = save.up[u.id];
    const row = document.createElement('div');
    row.className = 'row';
    const left = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = u.name;
    const pips = document.createElement('div');
    pips.className = 'pips';
    pips.textContent = '●'.repeat(lv) + '○'.repeat(u.max - lv);
    const desc = document.createElement('p');
    desc.textContent = u.desc;
    left.append(title, pips, desc);
    const btn = document.createElement('button');
    btn.type = 'button';
    if (lv >= u.max) { btn.textContent = 'MAX'; btn.disabled = true; }
    else { btn.textContent = '$' + u.costs[lv]; btn.addEventListener('click', () => buyUpgrade(u)); }
    row.append(left, btn);
    up.appendChild(row);
  }
  const skins = $('shop-skins');
  skins.textContent = '';
  for (const id of Object.keys(PAINTS)) {
    const p = PAINTS[id];
    const row = document.createElement('div');
    row.className = 'skin-row';
    const label = document.createElement('div');
    label.textContent = 'Paint · ' + p.name + (save.paint === id ? ' (on)' : '');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ghost';
    if (save.paint === id) { btn.textContent = 'Equipped'; btn.disabled = true; }
    else if (p.cost === 0) { btn.textContent = 'Equip'; btn.addEventListener('click', () => equipPaint(id, 0)); }
    else { btn.textContent = '$' + p.cost; btn.addEventListener('click', () => equipPaint(id, p.cost)); }
    row.append(label, btn);
    skins.appendChild(row);
  }
  const glowRow = document.createElement('div');
  glowRow.className = 'skin-row';
  const glowLabel = document.createElement('div');
  glowLabel.textContent = 'Neon underglow' + (save.underglow ? ' (owned)' : '');
  const glowBtn = document.createElement('button');
  glowBtn.type = 'button';
  if (save.underglow) {
    glowBtn.textContent = glow.visible ? 'Hide' : 'Show';
    glowBtn.addEventListener('click', () => { glow.visible = !glow.visible; renderShop(); });
  } else {
    glowBtn.textContent = '$900';
    glowBtn.addEventListener('click', () => {
      if (cash < 900) { toast('Not enough banked cash.'); return; }
      cash -= 900; save.underglow = true; save.cash = cash; saveGame(); renderShop();
    });
  }
  glowRow.append(glowLabel, glowBtn);
  skins.appendChild(glowRow);
  const vanRow = document.createElement('div');
  vanRow.className = 'skin-row';
  const vanLabel = document.createElement('div');
  vanLabel.textContent = save.vehicle === 'van' ? 'Driving the armored van' : 'Sports coupe';
  const vanBtn = document.createElement('button');
  vanBtn.type = 'button';
  if (!save.van) {
    vanBtn.textContent = 'Unlock van $8000';
    vanBtn.addEventListener('click', () => {
      if (cash < 8000) { toast('Not enough banked cash.'); return; }
      cash -= 8000; save.van = true; save.vehicle = 'van'; save.cash = cash;
      setVehicle('van'); armor = stats().armorMax; saveGame(); renderShop(); toast('Van unlocked.');
    });
  } else {
    vanBtn.textContent = save.vehicle === 'van' ? 'Switch to coupe' : 'Switch to van';
    vanBtn.addEventListener('click', () => {
      save.vehicle = save.vehicle === 'van' ? 'car' : 'van';
      setVehicle(save.vehicle);
      armor = Math.min(armor, stats().armorMax);
      saveGame(); renderShop();
    });
  }
  vanRow.append(vanLabel, vanBtn);
  skins.appendChild(vanRow);
}
function buyUpgrade(u) {
  const lv = save.up[u.id];
  if (lv >= u.max) return;
  const cost = u.costs[lv];
  if (cash < cost) { toast('Not enough banked cash.'); return; }
  cash -= cost;
  save.up[u.id] = lv + 1;
  save.cash = cash;
  if (u.id === 'armor') armor = stats().armorMax;
  nitro = Math.min(nitro, stats().nitroMax);
  saveGame();
  blip(660, 0.08, 'square', 0.05);
  renderShop();
}
function equipPaint(id, cost) {
  if (cost && cash < cost) { toast('Not enough banked cash.'); return; }
  if (cost) cash -= cost;
  save.paint = id;
  save.cash = cash;
  if (player.model) applyTint(player.model, id);
  saveGame();
  renderShop();
}
function openShop() {
  if (!inSafehouse() && (stars > 0 || nearestCopDist() < 18)) {
    toast('Too hot to open the garage.');
    return;
  }
  releaseInput();
  mode = 'shop';
  $('shop').hidden = false;
  renderShop();
}
function closeShop() {
  $('shop').hidden = true;
  if (mode === 'shop') mode = 'play';
}
function closeOverlays() {
  if (mode === 'dialogue') closeDialogue();
  else if (mode === 'shop') closeShop();
  else if (mode === 'pause') closePause();
  else if (mode === 'help') {
    $('title').hidden = true;
    mode = 'play';
  }
}
function fillPause() {
  $('pause-rank').textContent = rankName();
  const box = $('pause-stats');
  box.textContent = '';
  const c = save.career;
  const rows = [
    ['Cops wrecked', String(c.cops | 0)],
    ['Heists completed', String(c.heists | 0)],
    ['Cash earned', '$' + (c.earned | 0)],
    ['Longest drift', (c.bestDrift || 0).toFixed(1) + 's'],
    ['Banked', '$' + cash],
    ['In the trunk', '$' + carried],
  ];
  for (const [label, value] of rows) {
    const row = document.createElement('div');
    row.className = 'stat-row';
    const a = document.createElement('span');
    a.textContent = label;
    const b = document.createElement('strong');
    b.textContent = value;
    row.append(a, b);
    box.appendChild(row);
  }
}
function openPause() {
  if (!started || mode === 'title' || mode === 'pause' || mode === 'shop' || mode === 'dialogue') return;
  releaseInput();
  pauseFrom = mode;
  mode = 'pause';
  fillPause();
  $('pause').hidden = false;
}
function closePause() {
  $('pause').hidden = true;
  if (mode === 'pause') mode = pauseFrom || 'play';
}
$('shop-close').addEventListener('click', closeShop);

function setVehicle(id) {
  if (player.model) player.mesh.remove(player.model);
  player.model = clonePainted(templates[id]);
  player.mesh.add(player.model);
  player.length = templates[id].userData.length;
  player.width = templates[id].userData.width;
  player.height = templates[id].userData.height;
  if (glow) glow.scale.setScalar(player.width * 0.62);
  if (shadow) shadow.scale.setScalar(player.width * 0.55);
}

function updateNPCs(dt) {
  for (const n of npcs) {
    const px = n.x;
    const pz = n.z;
    if (n.roam) {
      n.phase += dt * 0.45;
      if (n.roam.axis === 'z') n.z = n.roam.base + Math.sin(n.phase) * n.roam.amp;
      else n.x = n.roam.base + Math.sin(n.phase) * n.roam.amp;
    }
    const speed = dt > 0 ? Math.hypot(n.x - px, n.z - pz) / dt : 0;
    if (speed > 0.35) n.mesh.rotation.y = yawToFace(n.x - px, n.z - pz);
    n.mesh.position.set(n.x, 0, n.z);
    if (n.actor && n.actor.userData.mixer) {
      playActor(n.actor, speed > 0.35 ? 'walk' : 'idle', 0.18);
      n.actor.userData.mixer.update(dt);
    }
    n.bang.position.y = 2.15 + Math.sin(gameT * 3 + n.phase) * 0.12;
    n.bang.lookAt(camera.position);
  }
}
function updateBillboards() {
  scene.traverse((o) => {
    if (o.userData && o.userData.billboard) o.lookAt(camera.position);
  });
}
function updateBeacons() {
  for (const b of beacons) {
    const hot = mission && mission.def === b.mission;
    b.ring.material.color.set(b.mission.cool > 0 ? 0x334455 : hot ? 0x39ffb6 : 0xffc14d);
    b.ring.position.y = 0.22 + Math.sin(gameT * 2 + b.mission.x) * 0.05;
    if (b.mission.cool > 0) b.mission.cool = Math.max(0, b.mission.cool - 0.016);
  }
}

function settleDrift() {
  if (driftT > (save.career.bestDrift || 0)) save.career.bestDrift = Math.round(driftT * 10) / 10;
  driftT = 0;
  driftGrace = 0;
  combo = 1;
}
function noteDrift(dt, drifting) {
  if (drifting) {
    driftT += dt;
    driftGrace = 1.25;
    const next = driftT >= 4 ? 5 : driftT >= 2.2 ? 3 : driftT >= 0.8 ? 2 : 1;
    if (next > combo) {
      combo = next;
      nitro = Math.min(stats().nitroMax, nitro + (next === 2 ? 22 : next === 3 ? 34 : 48));
      toast(next + 'x DRIFT');
      blip(480 + next * 70, 0.08, 'square', 0.06);
    } else combo = next;
    return;
  }
  if (driftGrace > 0) { driftGrace -= dt; return; }
  if (driftT > 0) settleDrift();
}
function keepSkin(root) {
  root.traverse((o) => {
    if (!o.isSkinnedMesh || !o.material) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) m.skinning = true;
  });
}
function cloneActor(template) {
  if (!template || !template.userData.rigged) return template.clone(true);
  const mesh = cloneSkeleton(template);
  const mixer = new THREE.AnimationMixer(mesh);
  const actions = {};
  for (const clip of template.userData.clips || []) {
    actions[clip.name] = mixer.clipAction(clip);
  }
  mesh.userData.mixer = mixer;
  mesh.userData.actions = actions;
  mesh.userData.clipName = '';
  if (actions.idle) {
    actions.idle.play();
    mesh.userData.clipName = 'idle';
  }
  return mesh;
}
function playActor(mesh, name, fade) {
  const actions = mesh && mesh.userData.actions;
  if (!actions) return;
  const next = actions[name] || (name === 'run' ? actions.walk : null) || actions.idle;
  if (!next) return;
  const key = next.getClip().name;
  if (mesh.userData.clipName === key) return;
  const prev = actions[mesh.userData.clipName];
  next.reset().fadeIn(fade).play();
  if (prev && prev !== next) prev.fadeOut(fade);
  mesh.userData.clipName = key;
}
function tintClone(root, hex, amount) {
  const tint = new THREE.Color(hex);
  const mix = amount == null ? 0.4 : amount;
  root.traverse((o) => {
    if (!o.isMesh || !o.material || o.name === 'nose-light') return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const cloned = list.map((m) => {
      const c = m.clone();
      if (c.color) c.color.lerp(tint, mix);
      return c;
    });
    o.material = Array.isArray(o.material) ? cloned : cloned[0];
  });
}
// Fronts were checked by rendering each mesh toward the camera.
// Bank columns, garage bays, the casino arch, and the fixer's face all
// point +Z in the file. A yaw of PI turns that face onto local -Z.
function prepareStatic(gltfScene, opt) {
  const spin = new THREE.Group();
  spin.add(gltfScene);
  spin.rotation.y = opt.yaw || 0;
  spin.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(spin);
  const center = box.getCenter(new THREE.Vector3());
  spin.position.set(-center.x, -box.min.y, -center.z);
  const size = box.getSize(new THREE.Vector3());
  const root = new THREE.Group();
  const scale = opt.footprint ? opt.footprint / Math.max(size.x, size.z, 0.001) : opt.height / Math.max(size.y, 0.001);
  root.scale.setScalar(scale);
  root.add(spin);
  root.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.userData.sx = fitted.x;
  root.userData.sy = fitted.y;
  root.userData.sz = fitted.z;
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    o.castShadow = false;
    o.receiveShadow = false;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if ('metalness' in m && m.metalness > 0.55) m.metalness = 0.22;
      if ('roughness' in m && m.roughness < 0.35) m.roughness = 0.5;
    }
  });
  return root;
}
// Skinned clips stay in bone space. The yaw is an inner group so the outer
// object's rotation.y can stay the world heading. Do not bake this into geometry.
function prepareActor(gltf, opt) {
  const spin = new THREE.Group();
  spin.add(gltf.scene);
  spin.rotation.y = opt.yaw || 0;
  spin.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(spin);
  const center = box.getCenter(new THREE.Vector3());
  spin.position.set(-center.x, -box.min.y, -center.z);
  const size = box.getSize(new THREE.Vector3());
  const root = new THREE.Group();
  root.scale.setScalar((opt.height || size.y) / Math.max(size.y, 0.001));
  root.add(spin);
  root.userData.rigged = true;
  root.userData.clips = (gltf.animations || []).filter((clip) => clip.duration >= 0.08);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    o.castShadow = false;
    o.receiveShadow = false;
    if (!o.material) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if ('metalness' in m && m.metalness > 0.55) m.metalness = 0.22;
      if ('roughness' in m && m.roughness < 0.35) m.roughness = 0.5;
    }
  });
  return root;
}
function placeStatic(template, x, z, yaw) {
  const mesh = template.clone(true);
  mesh.position.set(x, 0, z);
  mesh.rotation.y = yaw;
  mesh.updateMatrixWorld(true);
  scene.add(mesh);
  return mesh;
}
function solidFromMesh(mesh, inset, openFront, faceYaw) {
  const b = new THREE.Box3().setFromObject(mesh);
  const sx = b.max.x - b.min.x;
  const sz = b.max.z - b.min.z;
  const padX = sx * (1 - inset) * 0.5;
  const padZ = sz * (1 - inset) * 0.5;
  const solid = {
    minX: b.min.x + padX,
    maxX: b.max.x - padX,
    minZ: b.min.z + padZ,
    maxZ: b.max.z - padZ,
    h: Math.max(2.2, b.max.y * 0.96),
  };
  if (openFront) {
    const f = forwardXZ(faceYaw);
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    if (Math.abs(f.x) >= Math.abs(f.z)) {
      if (f.x > 0) solid.maxX = cx;
      else solid.minX = cx;
    } else if (f.z > 0) solid.maxZ = cz;
    else solid.minZ = cz;
  }
  return solid;
}
function worldFromLocal(ox, oz, yaw, lx, lz) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return { x: ox + lx * c + lz * s, z: oz - lx * s + lz * c };
}
function bakeParts(root) {
  root.updateMatrixWorld(true);
  const parts = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const geo = o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    parts.push({ geo, mat: Array.isArray(o.material) ? o.material[0] : o.material });
  });
  return parts;
}
function addInstances(parts, items) {
  if (!parts.length || !items.length) return;
  const dummy = new THREE.Object3D();
  for (const part of parts) {
    const mesh = new THREE.InstancedMesh(part.geo, part.mat, items.length);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.y || 0, it.z);
      dummy.rotation.set(0, it.ry || 0, 0);
      dummy.scale.set(it.sx == null ? 1 : it.sx, it.sy == null ? 1 : it.sy, it.sz == null ? 1 : it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    scene.add(mesh);
  }
}
function prepareFlat(gltfScene, targetX, targetZ, targetY) {
  const spin = new THREE.Group();
  spin.add(gltfScene);
  const tries = [[0, 0, 0], [Math.PI / 2, 0, 0], [-Math.PI / 2, 0, 0], [0, 0, Math.PI / 2], [0, 0, -Math.PI / 2]];
  let best = tries[0];
  let bestH = 1e9;
  for (const rot of tries) {
    spin.rotation.set(rot[0], rot[1], rot[2]);
    spin.updateMatrixWorld(true);
    const s = new THREE.Box3().setFromObject(spin).getSize(new THREE.Vector3());
    if (s.y < bestH) { bestH = s.y; best = rot; }
  }
  spin.rotation.set(best[0], best[1], best[2]);
  spin.updateMatrixWorld(true);
  let size = new THREE.Box3().setFromObject(spin).getSize(new THREE.Vector3());
  if (size.x > size.z) {
    spin.rotation.y += Math.PI / 2;
    spin.updateMatrixWorld(true);
    size = new THREE.Box3().setFromObject(spin).getSize(new THREE.Vector3());
  }
  const box = new THREE.Box3().setFromObject(spin);
  const center = box.getCenter(new THREE.Vector3());
  spin.position.set(-center.x, -box.min.y, -center.z);
  const root = new THREE.Group();
  root.scale.set(targetX / Math.max(size.x, 0.001), targetY / Math.max(size.y, 0.001), targetZ / Math.max(size.z, 0.001));
  root.add(spin);
  root.updateMatrixWorld(true);
  root.userData.sx = targetX;
  root.userData.sy = targetY;
  root.userData.sz = targetZ;
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    o.castShadow = false;
    o.receiveShadow = false;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if ('metalness' in m && m.metalness > 0.55) m.metalness = 0.22;
      if ('roughness' in m && m.roughness < 0.35) m.roughness = 0.5;
    }
  });
  return root;
}
function mountCityArt() {
  if (templates.roadStraight) {
    for (const strip of buildCity.roadStrips || []) strip.visible = false;
    const straight = prepareFlat(templates.roadStraight, 21, 20, 0.16);
    const cross = templates.roadCross ? prepareFlat(templates.roadCross, 22, 22, 0.14) : null;
    const runs = [];
    const crossings = [];
    for (let i = 0; i < ROADS.length; i++) {
      for (let j = 0; j < ROADS.length; j++) {
        if (cross) crossings.push({ x: ROADS[i], y: 0, z: ROADS[j], ry: (i + j) % 2 ? Math.PI / 2 : 0 });
      }
      for (let j = 0; j < ROADS.length - 1; j++) {
        const mid = (ROADS[j] + ROADS[j + 1]) / 2;
        runs.push({ x: ROADS[i], y: 0.03, z: mid, ry: 0 });
        runs.push({ x: mid, y: 0.03, z: ROADS[i], ry: Math.PI / 2 });
      }
    }
    addInstances(bakeParts(straight), runs);
    if (cross) addInstances(bakeParts(cross), crossings);
    bootLog('roads ' + runs.length + '+' + crossings.length);
  }
  const groups = [
    { tpl: templates.towerA, items: [] },
    { tpl: templates.towerB, items: [] },
    { tpl: templates.shop, items: [] },
  ].filter((g) => g.tpl);
  if (groups.length && buildCity.blocks) {
    for (const mesh of buildCity.boxArt || []) scene.remove(mesh);
    buildCity.boxArt = [];
    for (const b of buildCity.blocks) {
      const tall = b.bh > 18;
      let group = groups[groups.length - 1];
      if (tall && templates.towerA) group = groups.find((g) => g.tpl === templates.towerA);
      if (tall && templates.towerB && ((b.x + b.z) < 0)) group = groups.find((g) => g.tpl === templates.towerB) || group;
      if (!tall && templates.shop) group = groups.find((g) => g.tpl === templates.shop);
      const fit = group.tpl.userData;
      group.items.push({
        x: b.x, y: 0, z: b.z, ry: b.ry,
        sx: b.bw / Math.max(fit.sx, 0.001),
        sy: Math.max(0.45, b.bh / Math.max(fit.sy, 0.001)),
        sz: b.bd / Math.max(fit.sz, 0.001),
      });
    }
    for (const group of groups) addInstances(bakeParts(group.tpl), group.items);
    bootLog('instanced blocks ' + buildCity.blocks.length);
  }
  for (const m of MISSIONS) {
    if (m.id === 'vault' || m.id === 'casino' || m.id === 'museum') continue;
    const tpl = (m.stars >= 3 && templates.towerB) ? templates.towerB : (templates.shop || templates.towerA);
    if (!tpl || !m.landmark) continue;
    scene.remove(m.landmark);
    m.landmark = null;
    const yaw = yawToFace(m.x - m.lot.x, m.z - m.lot.z);
    placeStatic(tpl, m.lot.x, m.lot.z, yaw);
    m.tag.position.y = tpl.userData.sy + 1.1;
  }
  if (templates.props) {
    const pack = prepareStatic(templates.props, { height: 3.1, yaw: 0 });
    const spots = [];
    for (let i = 0; i < ROADS.length - 1; i++) {
      for (let j = 0; j < ROADS.length - 1; j++) {
        if ((i + j) % 2) continue;
        const x = ROADS[i] + 8.4;
        const z = ROADS[j] + 10;
        if (cleared(x, z)) continue;
        spots.push({ x, y: 0, z, ry: 0 });
      }
    }
    addInstances(bakeParts(pack), spots);
    bootLog('props ' + spots.length);
  }
}
function orientedSolid(ox, oz, yaw, lx, lz, sx, sz, h) {
  let minX = 1e9;
  let maxX = -1e9;
  let minZ = 1e9;
  let maxZ = -1e9;
  for (const px of [-sx / 2, sx / 2]) {
    for (const pz of [-sz / 2, sz / 2]) {
      const w = worldFromLocal(ox, oz, yaw, lx + px, lz + pz);
      if (w.x < minX) minX = w.x;
      if (w.x > maxX) maxX = w.x;
      if (w.z < minZ) minZ = w.z;
      if (w.z > maxZ) maxZ = w.z;
    }
  }
  const solid = { minX, maxX, minZ, maxZ, h };
  solids.push(solid);
  return solid;
}
function buildBankInterior(ox, oz, yaw) {
  const room = new THREE.Group();
  room.position.set(ox, 0, oz);
  room.rotation.y = yaw;
  const basic = (color) => new THREE.MeshBasicMaterial({ color });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 6.4), basic(0x6d5c4c));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.08, -2.7);
  room.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 6.4), basic(0x2a2040));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, 3.25, -2.7);
  room.add(ceil);
  const wallMat = basic(0x3a3058);
  const left = new THREE.Mesh(GEO.box, wallMat);
  left.scale.set(0.28, 3.2, 6.2);
  left.position.set(-4.5, 1.6, -2.7);
  const right = left.clone();
  right.position.x = 4.5;
  const back = new THREE.Mesh(GEO.box, basic(0x4a3d58));
  back.scale.set(9.2, 3.2, 0.28);
  back.position.set(0, 1.6, -0.35);
  room.add(left, right, back);
  const counterMat = basic(0x12343c);
  const topMat = basic(0x39e7ff);
  for (const side of [-1, 1]) {
    const counter = new THREE.Mesh(GEO.box, counterMat);
    counter.scale.set(1.5, 1.05, 2.1);
    counter.position.set(side * 3.05, 0.52, -3.5);
    const top = new THREE.Mesh(GEO.box, topMat);
    top.scale.set(1.55, 0.08, 2.15);
    top.position.set(side * 3.05, 1.08, -3.5);
    room.add(counter, top);
  }
  buildCity.vaultLasers = [];
  for (let i = 0; i < 3; i++) {
    const beam = new THREE.Mesh(GEO.box, new THREE.MeshBasicMaterial({ color: i === 1 ? 0xff3355 : 0xff8899, transparent: true, opacity: 0.92 }));
    beam.scale.set(6.6, 0.06, 0.06);
    beam.position.set(0, 0.7 + i * 0.55, -2.35);
    beam.visible = false;
    room.add(beam);
    const w = worldFromLocal(ox, oz, yaw, 0, -2.35);
    const axis = worldFromLocal(ox, oz, yaw, 1, 0);
    buildCity.vaultLasers.push({ mesh: beam, x: w.x, z: w.z, nx: axis.x - ox, nz: axis.z - oz, half: 3.3 });
  }
  const doorMesh = new THREE.Mesh(GEO.box, basic(0xffc14d));
  doorMesh.scale.set(3.4, 2.5, 0.22);
  doorMesh.position.set(0, 1.28, -1.35);
  room.add(doorMesh);
  const frame = new THREE.Mesh(GEO.box, basic(0x8a7040));
  frame.scale.set(4.1, 2.9, 0.12);
  frame.position.set(0, 1.45, -1.15);
  room.add(frame);
  const at = worldFromLocal(ox, oz, yaw, 0, -1.35);
  const bagSpots = [];
  for (let i = 0; i < 5; i++) bagSpots.push(worldFromLocal(ox, oz, yaw, (i - 2) * 0.7, -0.72));
  orientedSolid(ox, oz, yaw, -4.6, -2.4, 0.45, 5.4, 3.2);
  orientedSolid(ox, oz, yaw, 4.6, -2.4, 0.45, 5.4, 3.2);
  buildCity.vaultShell = orientedSolid(ox, oz, yaw, 0, -0.2, 9.2, 0.45, 3.2);
  buildCity.vaultDoor = {
    mesh: doorMesh,
    solid: orientedSolid(ox, oz, yaw, 0, -1.35, 3.4, 0.4, 2.6),
    hp: 140,
    opened: false,
    bagsSpawned: false,
    bagSpots,
    x: at.x,
    z: at.z,
  };
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 0.16), basic(0xff2bd6));
  strip.position.set(0, 3.05, -4.2);
  const strip2 = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 0.1), basic(0x3df0ff));
  strip2.position.set(0, 0.12, -4.6);
  strip2.rotation.x = -Math.PI / 2;
  room.add(strip, strip2);
  scene.add(room);
}
function armGarage(mesh, yaw) {
  const b = new THREE.Box3().setFromObject(mesh);
  const f = forwardXZ(yaw);
  const cx = (b.min.x + b.max.x) / 2;
  const cz = (b.min.z + b.max.z) / 2;
  const hx = (b.max.x - b.min.x) / 2;
  const hz = (b.max.z - b.min.z) / 2;
  const reach = Math.abs(f.x) >= Math.abs(f.z) ? hx : hz;
  const width = Math.abs(f.x) >= Math.abs(f.z) ? (b.max.z - b.min.z) : (b.max.x - b.min.x);
  const doorH = Math.min(3.3, Math.max(2.3, b.max.y * 0.42));
  const door = new THREE.Mesh(GEO.box, lambert(0x1a2430, 0x39ffb6, 0.22));
  door.scale.set(width * 0.62, doorH, 0.18);
  door.rotation.y = yaw;
  door.userData.openY = b.max.y + doorH * 0.65;
  door.userData.shutY = doorH * 0.5;
  door.position.set(cx + f.x * (reach - 0.35), door.userData.openY, cz + f.z * (reach - 0.35));
  door.visible = false;
  scene.add(door);
  buildCity.garageDoor = door;
  const pad = 0.7;
  const inside = { minX: b.min.x + pad, maxX: b.max.x - pad, minZ: b.min.z + pad, maxZ: b.max.z - pad };
  if (Math.abs(f.x) >= Math.abs(f.z)) {
    if (f.x > 0) inside.minX = cx + 0.15;
    else inside.maxX = cx - 0.15;
  } else if (f.z > 0) {
    inside.minZ = cz + 0.15;
    inside.maxZ = b.max.z + 1.6;
  } else {
    inside.maxZ = cz - 0.15;
    inside.minZ = b.min.z - 1.6;
  }
  buildCity.garageInside = inside;
  bootLog('garage inside ' + inside.minX.toFixed(1) + ',' + inside.minZ.toFixed(1));
}
function mountProps() {
  if (!templates) return;
  mountCityArt();
  if (templates.bank) {
    const m = MISSIONS.find((item) => item.id === 'vault');
    if (m && m.landmark) {
      scene.remove(m.landmark);
      m.landmark = null;
      if (m.pillar) m.pillar.visible = false;
      m.solid.dead = true;
      const yaw = 0;
      const mesh = placeStatic(templates.bank, m.lot.x, m.lot.z, yaw);
      buildBankInterior(m.lot.x, m.lot.z, yaw);
      m.solid = buildCity.vaultShell;
      m.tag.position.y = templates.bank.userData.sy + 1.1;
      bootLog('bank ' + templates.bank.userData.sx.toFixed(1) + 'x' + templates.bank.userData.sy.toFixed(1));
    }
  }
  if (templates.casino) {
    for (const id of ['casino', 'museum']) {
      const m = MISSIONS.find((item) => item.id === id);
      if (!m || !m.landmark) continue;
      scene.remove(m.landmark);
      m.landmark = null;
      if (m.pillar) m.pillar.visible = false;
      m.solid.dead = true;
      const yaw = yawToFace(m.x - m.lot.x, m.z - m.lot.z);
      const mesh = placeStatic(templates.casino, m.lot.x, m.lot.z, yaw);
      m.solid = solidFromMesh(mesh, 0.72, id === 'museum', yaw);
      solids.push(m.solid);
      m.tag.position.y = templates.casino.userData.sy + 1.1;
    }
    bootLog('casino ' + templates.casino.userData.sx.toFixed(1) + 'x' + templates.casino.userData.sy.toFixed(1));
  }
  if (templates.safe && buildCity.garage) {
    buildCity.garage.visible = false;
    buildCity.garageSolid.dead = true;
    const yaw = Math.PI;
    const mesh = placeStatic(templates.safe, 26, -22, yaw);
    buildCity.garageSolid = solidFromMesh(mesh, 0.78, true, yaw);
    solids.push(buildCity.garageSolid);
    const f = forwardXZ(yaw);
    const reach = templates.safe.userData.sz * 0.5 + 0.5;
    buildCity.sign.position.set(26 + f.x * reach, templates.safe.userData.sy + 0.7, -22 + f.z * reach);
    armGarage(mesh, yaw);
    bootLog('safehouse ' + templates.safe.userData.sx.toFixed(1) + 'x' + templates.safe.userData.sz.toFixed(1));
  }
  purgeDeadSolids();
  drawSolidDebug();
  const vault = MISSIONS.find((item) => item.id === 'vault');
  if (vault && vault.solid) bootLog(circleOut(vault.x, vault.z, 2, vault.solid) ? 'bank ring FAIL' : 'bank ring clear');
  if (templates.safe && buildCity.garageInside) {
    bootLog(circleOut(0, 0, 2, buildCity.garageSolid) ? 'pad FAIL' : 'pad clear');
    const g = buildCity.garageInside;
    const cx = (g.minX + g.maxX) / 2;
    const cz = (g.minZ + g.maxZ) / 2;
    bootLog(circleOut(cx, cz, 1.05, buildCity.garageSolid) ? 'bay FAIL' : 'bay open');
  }
  const museum = MISSIONS.find((item) => item.id === 'museum');
  if (museum && museum.solid && templates.casino) {
    const yaw = yawToFace(museum.x - museum.lot.x, museum.z - museum.lot.z);
    const f = forwardXZ(yaw);
    const px = museum.lot.x + f.x * 2.2;
    const pz = museum.lot.z + f.z * 2.2;
    bootLog(circleOut(px, pz, 1.1, museum.solid) ? 'museum pocket FAIL' : 'museum pocket open');
  }
}
let water = [];
let waterPos = null;
let waterGeo = null;
function spray(x, z) {
  for (let n = 0; n < 12; n++) {
    const w = water.find((p) => p.life <= 0);
    if (!w) break;
    const a = Math.random() * Math.PI * 2;
    w.life = 0.65 + Math.random() * 0.35;
    w.x = x; w.y = 0.55; w.z = z;
    w.vx = Math.cos(a) * (2 + Math.random() * 3);
    w.vz = Math.sin(a) * (2 + Math.random() * 3);
    w.vy = 3.5 + Math.random() * 2.5;
  }
}
function spawnBreakables() {
  waterPos = new Float32Array(36 * 3);
  waterGeo = new THREE.BufferGeometry();
  waterGeo.setAttribute('position', new THREE.BufferAttribute(waterPos, 3));
  const pts = new THREE.Points(waterGeo, new THREE.PointsMaterial({ color: 0x7fd7ff, size: 0.22, transparent: true, depthWrite: false }));
  scene.add(pts);
  water = Array.from({ length: 36 }, () => ({ life: 0, x: 0, y: -20, z: 0, vx: 0, vy: 0, vz: 0 }));
  const lampMat = lambert(0x2a3148, 0x3df0ff, 0.55);
  const headMat = lambert(0x141824, 0xffc14d, 0.85);
  const hydrantMat = lambert(0xd64545, 0x000000, 0);
  const coneMat = lambert(0xff8a1e, 0x000000, 0);
  let n = 0;
  for (let i = 0; i < ROADS.length - 1; i++) {
    for (let j = 0; j < ROADS.length - 1; j++) {
      if ((i + j * 2) % 4 !== 0) continue;
      const z = (ROADS[j] + ROADS[j + 1]) / 2;
      const x = ROADS[i] + ROAD_HALF + 0.4;
      if (cleared(x, z) || blocked(x, z, 0.2)) continue;
      const kind = n % 3 === 0 ? 'lamp' : n % 3 === 1 ? 'hydrant' : 'cones';
      n++;
      const g = new THREE.Group();
      if (kind === 'lamp') {
        const pole = new THREE.Mesh(GEO.pole, lampMat);
        pole.position.y = 1.6;
        const head = new THREE.Mesh(GEO.lampHead, headMat);
        head.position.y = 3.22;
        g.add(pole, head);
      } else if (kind === 'hydrant') {
        const h = new THREE.Mesh(GEO.hydrant, hydrantMat);
        h.position.y = 0.34;
        g.add(h);
      } else {
        for (let k = 0; k < 3; k++) {
          const c = new THREE.Mesh(GEO.cone, coneMat);
          c.position.set((k - 1) * 0.5, 0.32, 0);
          g.add(c);
        }
      }
      g.position.set(x, 0, z);
      scene.add(g);
      breakables.push({ kind, mesh: g, x, z, alive: true, near: false });
    }
  }
  bootLog('street props ' + breakables.length);
}
function pingBonus(label, amt) {
  if (bonusToast > 0) return;
  bonusToast = 0.85;
  toast(label + ' +$' + amt);
}
function updateBreakables(dt) {
  const sp = hypot(player.vx, player.vz);
  for (const b of breakables) {
    if (!b.alive) continue;
    const d = hypot(player.x - b.x, player.z - b.z);
    if (d < 1.45 && player.y < 1.5 && sp > 5) {
      b.alive = false;
      const base = b.kind === 'lamp' ? 40 : b.kind === 'hydrant' ? 55 : 30;
      const amt = grantTrunk(base);
      pingBonus(b.kind === 'hydrant' ? 'Hydrant' : b.kind === 'lamp' ? 'Lamp' : 'Cones', amt);
      burst(b.x, 0.8, b.z, 6);
      noise(0.12, 0.2);
      if (b.kind === 'hydrant') spray(b.x, b.z);
      if (b.kind === 'lamp') {
        b.mesh.rotation.z = 1.2;
        b.mesh.position.y = -0.15;
      } else if (b.kind === 'cones') {
        for (const c of [...b.mesh.children]) {
          scene.attach(c);
          shards.push({ mesh: c, vx: (Math.random() - 0.5) * 8, vz: (Math.random() - 0.5) * 8, vy: 3 + Math.random() * 3, life: 1.05 });
        }
      } else b.mesh.visible = false;
    } else if (!b.near && d > 1.5 && d < 3.3 && sp > 16 && player.y < 0.8) {
      b.near = true;
      const amt = grantTrunk(15);
      pingBonus('Near miss', amt);
    }
  }
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i];
    s.life -= dt;
    s.vy -= 14 * dt;
    s.mesh.position.x += s.vx * dt;
    s.mesh.position.y += s.vy * dt;
    s.mesh.position.z += s.vz * dt;
    s.mesh.rotation.x += dt * 5;
    if (s.life <= 0 || s.mesh.position.y < 0) {
      scene.remove(s.mesh);
      shards.splice(i, 1);
    }
  }
  if (!waterGeo) return;
  for (let i = 0; i < water.length; i++) {
    const w = water[i];
    if (w.life <= 0) { waterPos[i * 3 + 1] = -20; continue; }
    w.life -= dt;
    w.vy -= 10 * dt;
    w.x += w.vx * dt; w.y += w.vy * dt; w.z += w.vz * dt;
    waterPos[i * 3] = w.x;
    waterPos[i * 3 + 1] = w.y;
    waterPos[i * 3 + 2] = w.z;
  }
  waterGeo.attributes.position.needsUpdate = true;
}
function spawnWorldLoot(x, z, base) {
  const mesh = lootMesh('gem');
  mesh.position.set(x, 0.02, z);
  scene.add(mesh);
  worldLoot.push({ mesh, x, z, base, phase: Math.random() * 6 });
}
function updateWorldLoot() {
  for (let i = worldLoot.length - 1; i >= 0; i--) {
    const it = worldLoot[i];
    const lift = templates && templates.pallet ? 0.02 : 0.75;
    it.mesh.position.set(it.x, lift + Math.sin(gameT * 3 + it.phase) * 0.1, it.z);
    it.mesh.rotation.y += 0.04;
    if (hypot(player.x - it.x, player.z - it.z) < 2.2 && player.y < 2) {
      const amt = grantTrunk(it.base);
      toast('Street loot +$' + amt);
      chime();
      scene.remove(it.mesh);
      worldLoot.splice(i, 1);
    }
  }
}
function roadPointAway() {
  for (let n = 0; n < 12; n++) {
    const x = ROADS[(Math.random() * ROADS.length) | 0];
    const z = ROADS[(Math.random() * ROADS.length) | 0];
    if (hypot(x - player.x, z - player.z) > 55 && hypot(x, z) > 30 && !blocked(x, z, 1.8)) return { x, z };
  }
  return null;
}
function spawnStreet() {
  const spot = roadPointAway();
  streetWait = 30 + Math.random() * 18;
  if (!spot || !templates) return;
  const roll = Math.random();
  if (roll < 0.34 && templates.van) {
    const mesh = templates.van.clone(true);
    scene.add(mesh);
    street = { kind: 'truck', mesh, x: spot.x, z: spot.z, axis: Math.random() < 0.5 ? 'x' : 'z', dir: Math.random() < 0.5 ? 1 : -1, hp: 150, life: 48, radius: 1.75 };
    toast('Armored cash truck on the grid.');
  } else if (roll < 0.67 && templates.car) {
    const mesh = templates.car.clone(true);
    tintClone(mesh, 0xff3ec8, 0.55);
    scene.add(mesh);
    street = { kind: 'racer', mesh, x: spot.x, z: spot.z, axis: Math.random() < 0.5 ? 'x' : 'z', dir: 1, hp: 80, life: 40, radius: 1.25, passed: false };
    toast('A rival crew is running the avenue.');
  } else {
    let x = spot.x;
    let z = spot.z + ROAD_HALF + 0.5;
    if (blocked(x, z, 0.5)) { x = spot.x + ROAD_HALF + 0.5; z = spot.z; }
    if (blocked(x, z, 0.5)) return;
    const mesh = new THREE.Group();
    const box = new THREE.Mesh(GEO.box, new THREE.MeshBasicMaterial({ color: 0x39ffb6 }));
    box.scale.set(1.15, 1.15, 1.15);
    box.position.y = 0.6;
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 6), new THREE.MeshBasicMaterial({ color: 0x39ffb6, transparent: true, opacity: 0.35, depthWrite: false }));
    glow.position.y = 0.7;
    mesh.add(box, glow);
    mesh.position.set(x, 0, z);
    scene.add(mesh);
    street = { kind: 'crate', mesh, x, z, life: 34 };
    toast('A mystery crate is glowing.');
  }
}
function updateStreet(dt) {
  if (!street) {
    streetWait -= dt;
    if (streetWait <= 0) spawnStreet();
    return;
  }
  street.life -= dt;
  if (street.kind === 'truck' || street.kind === 'racer') {
    const speed = street.kind === 'truck' ? 11 : 20;
    if (street.axis === 'x') {
      street.x += street.dir * speed * dt;
      if (street.x > 188) street.dir = -1;
      if (street.x < -188) street.dir = 1;
      street.yaw = yawToFace(street.dir, 0);
    } else {
      street.z += street.dir * speed * dt;
      if (street.z > 188) street.dir = -1;
      if (street.z < -188) street.dir = 1;
      street.yaw = yawToFace(0, street.dir);
    }
    street.mesh.position.set(street.x, 0, street.z);
    street.mesh.rotation.y = street.yaw;
    const d = hypot(player.x - street.x, player.z - street.z);
    const sp = hypot(player.vx, player.vz);
    if (d < street.radius + Math.max(0.8, player.width * 0.42) && player.y < 1.2 && sp > 6) {
      street.hp -= sp * dt * 16 * (nitroOn ? 1.7 : 1) * (save.vehicle === 'van' ? 1.3 : 1);
      if (crashCd <= 0) crash(Math.min(sp, 13));
    }
    if (street.kind === 'racer' && !street.passed) {
      const f = forwardXZ(street.yaw);
      const ahead = (player.x - street.x) * f.x + (player.z - street.z) * f.z;
      if (d < 8 && ahead > 2.5) {
        street.passed = true;
        const amt = grantTrunk(220);
        toast('Passed the rival +$' + amt);
        chime();
      }
    }
    if (street.hp <= 0) {
      const amt = grantTrunk(street.kind === 'truck' ? 420 : 260);
      toast((street.kind === 'truck' ? 'Cash truck down +$' : 'Rival wrecked +$') + amt);
      if (street.kind === 'truck') spawnWorldLoot(street.x, street.z, 160);
      burst(street.x, 1, street.z, 14);
      noise(0.25, 0.4);
      scene.remove(street.mesh);
      street = null;
      return;
    }
  } else {
    street.mesh.position.y = Math.sin(gameT * 3) * 0.12;
    street.mesh.rotation.y += dt * 1.4;
    if (hypot(player.x - street.x, player.z - street.z) < 2.25 && player.y < 2) {
      const pick = ['dmg', 'shield', 'nitro'][(Math.random() * 3) | 0];
      power[pick] = 20;
      toast(pick === 'dmg' ? '2x Damage for 20s' : pick === 'shield' ? 'Shield for 20s' : 'Infinite Nitro for 20s');
      chime();
      scene.remove(street.mesh);
      street = null;
      return;
    }
  }
  if (street && street.life <= 0) {
    scene.remove(street.mesh);
    street = null;
  }
}
function updatePower(dt) {
  if (power.dmg > 0) power.dmg = Math.max(0, power.dmg - dt);
  if (power.shield > 0) power.shield = Math.max(0, power.shield - dt);
  if (power.nitro > 0) power.nitro = Math.max(0, power.nitro - dt);
  if (bonusToast > 0) bonusToast = Math.max(0, bonusToast - dt);
}

let fpsAccum = 0;
let fpsFrames = 0;
let fpsDrop = false;
let mapTick = 0;
let titleAng = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - (frame.last || now)) / 1000);
  frame.last = now;
  gameT += dt;
  if (mode === 'title' || mode === 'help') {
    titleAng += dt * 0.25;
    camera.position.set(Math.sin(titleAng) * 30, 12, Math.cos(titleAng) * 30);
    camera.lookAt(0, 1.2, 0);
    if (player.mesh) player.mesh.rotation.y += dt * 0.35;
    updateBillboards();
    renderer.render(scene, camera);
    return;
  }
  if (mode === 'busted') {
    bust.t -= dt;
    updateCamera(dt);
    updateHUD();
    renderer.render(scene, camera);
    if (bust.t <= 0) mode = 'play';
    return;
  }
  if (mode === 'dialogue') {
    updateDialogue(dt);
    updateHUD();
    renderer.render(scene, camera);
    return;
  }
  if (mode === 'shop' || mode === 'pause') {
    if (mode === 'shop') setGarageDoor(true);
    updateHUD();
    renderer.render(scene, camera);
    return;
  }
  const edge = consumeEdges();
  if (SELFTEST && !testDone) {
    testT += dt;
    if (testT > 1.15) {
      testDone = true;
      const moved = player.z < 16 && Math.abs(player.x) < 4;
      let noseOk = false;
      player.mesh.updateWorldMatrix(true, true);
      player.model.traverse((o) => {
        if (o.name === 'nose-light') {
          const wp = o.getWorldPosition(new THREE.Vector3());
          if (wp.z < player.z - 0.4) noseOk = true;
        }
      });
      bootLog('drive ' + (moved ? 'OK' : 'FAIL') + ' ' + player.x.toFixed(2) + ',' + player.z.toFixed(2));
      bootLog('nose ' + (noseOk ? 'OK' : 'FAIL'));
    }
  }
  if (edge.interact) doInteract();
  if (mode !== 'play') {
    renderer.render(scene, camera);
    return;
  }
  if (slowLeft > 0) slowLeft = Math.max(0, slowLeft - dt);
  const sim = dt * (slowLeft > 0 ? 0.42 : 1);
  updatePlayer(sim, edge);
  checkRingEntry();
  updateCops(sim);
  updateHazards(sim);
  updateMission(sim);
  updateShots(sim);
  updateNPCs(sim);
  for (let i = oils.length - 1; i >= 0; i--) {
    oils[i].life -= sim;
    oils[i].mesh.material.opacity = clamp(oils[i].life / 8, 0, 0.85);
    if (oils[i].life <= 0) { scene.remove(oils[i].mesh); oils.splice(i, 1); }
  }
  if (empRing && empRing.visible) {
    empRing.userData.life -= sim;
    empRing.scale.setScalar(1 + (0.45 - empRing.userData.life) * 48);
    empRing.material.opacity = Math.max(0, empRing.userData.life * 2);
    if (empRing.userData.life <= 0) empRing.visible = false;
  }
  updateSparks(sim);
  updateMarks(sim);
  updateBreakables(sim);
  updateStreet(sim);
  updateWorldLoot();
  updatePower(sim);
  updateSmoke(sim);
  tryBank();
  updateHeat(sim);
  if (!mission && carried <= 0 && stars === 0) setObj('Drive into a glowing ring, or talk to someone with a marker.');
  else if (!mission && (carried > 0 || stars > 0)) setObj('Drive inside the garage. The door banks the loot and drops the heat.');
  updateCamera(sim);
  updateBillboards();
  updateBeacons();
  updateAudio();
  updateHUD();
  updateArrow();
  mapTick++;
  if (mapTick % 2 === 0) drawMap();
  saveT += dt;
  if (saveT > 5) { saveT = 0; save.cash = cash; saveGame(); }
  fpsAccum += dt;
  fpsFrames++;
  if (fpsAccum >= 0.5) {
    const fps = fpsFrames / fpsAccum;
    $('fps').textContent = 'FPS ' + Math.round(fps);
    if (!fpsDrop && fpsFrames > 20 && fps < 52 && pixelCap > 1) {
      fpsDrop = true;
      pixelCap = 1;
      renderer.setPixelRatio(1);
      bootLog('pixel ratio dropped to 1');
    }
    fpsAccum = 0;
    fpsFrames = 0;
  }
  renderer.render(scene, camera);
}

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function bootVehicles(car, police, van, extras) {
  templates = {
    car: prepareVehicle(car.scene, 4.7),
    police: prepareVehicle(police.scene, 4.85),
    van: prepareVehicle(heistVanScene(van.scene), 6.1),
  };
  const bankSrc = extras.bankNew || extras.bank;
  const safeSrc = extras.garage || extras.safe;
  if (bankSrc) templates.bank = prepareStatic(bankSrc.scene, { footprint: extras.bankNew ? 15 : 12.5, yaw: Math.PI });
  if (safeSrc) templates.safe = prepareStatic(safeSrc.scene, { footprint: extras.garage ? 15 : 14, yaw: Math.PI });
  if (extras.casino) templates.casino = prepareStatic(extras.casino.scene, { footprint: 11, yaw: Math.PI });
  // npc_animated faces +Z: headfront sits in front of Head along +Z. yaw PI maps that onto local -Z.
  if (extras.npcAnim) templates.npc = prepareActor(extras.npcAnim, { height: 1.85, yaw: Math.PI });
  else if (extras.npc) templates.npc = prepareStatic(extras.npc.scene, { height: 1.85, yaw: Math.PI });
  if (extras.pallet) templates.pallet = prepareStatic(extras.pallet.scene, { height: 0.95, yaw: 0 });
  if (extras.towerA) templates.towerA = prepareStatic(extras.towerA.scene, { footprint: 8, yaw: 0 });
  if (extras.towerB) templates.towerB = prepareStatic(extras.towerB.scene, { footprint: 8, yaw: 0 });
  if (extras.shop) templates.shop = prepareStatic(extras.shop.scene, { footprint: 10, yaw: Math.PI });
  if (extras.roadS) templates.roadStraight = extras.roadS.scene;
  if (extras.roadX) templates.roadCross = extras.roadX.scene;
  if (extras.props) templates.props = extras.props.scene;
  // player_animated faces +Z: headfront is +Z of Head, and both toe bones sit +Z of the feet. yaw PI maps that onto local -Z.
  if (extras.heroAnim) templates.hero = prepareActor(extras.heroAnim, { height: 1.75, yaw: Math.PI });
  else if (extras.hero) templates.hero = prepareStatic(extras.hero.scene, { height: 1.75, yaw: Math.PI });
  mountProps();
  bootLog('sizes car ' + templates.car.userData.length.toFixed(2) + 'x' + templates.car.userData.width.toFixed(2)
    + ' police ' + templates.police.userData.length.toFixed(2)
    + ' van ' + templates.van.userData.length.toFixed(2));
  player.mesh = new THREE.Group();
  scene.add(player.mesh);
  setVehicle(save.vehicle);
  shadow = new THREE.Mesh(new THREE.CircleGeometry(1.4, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  glow = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 6, 18), new THREE.MeshBasicMaterial({ color: 0x39ffb6 }));
  glow.rotation.x = Math.PI / 2;
  glow.visible = !!save.underglow;
  glow.scale.setScalar(player.width * 0.62);
  scene.add(glow);
  if (templates.hero) player.foot = cloneActor(templates.hero);
  else player.foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.85, 4, 8), lambert(0x203040, 0x3df0ff, 0.25));
  player.foot.visible = false;
  scene.add(player.foot);
  passenger = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), lambert(0xffd2b8, 0x000000, 0));
  passenger.visible = false;
  scene.add(passenger);
  empRing = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.55, 32), new THREE.MeshBasicMaterial({ color: 0x7cf6ff, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  empRing.rotation.x = -Math.PI / 2;
  empRing.visible = false;
  scene.add(empRing);
  for (let i = 0; i < 18; i++) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfff2a8 }));
    mesh.visible = false;
    scene.add(mesh);
    shots.push({ mesh, alive: false, x: 0, y: 0, z: 0, vx: 0, vz: 0, life: 0, dmg: 1 });
  }
  for (const def of NPC_DEFS) npcs.push(makeNPC(def));
  armor = stats().armorMax;
  nitro = stats().nitroMax * 0.7;
  if (SELFTEST) {
    window.__neon = {
      player, MISSIONS, npcs, startMission, cleanupMission, openDialogue, closeDialogue, toggleFoot,
      state: () => {
        const door = buildCity.vaultDoor;
        const g = buildCity.garageDoor;
        return {
          playerMode, onFoot, weapon, x: player.x, z: player.z, yaw: player.yaw,
          dispatch: Math.round(dispatchT * 10) / 10,
          cops: cops.filter((c) => c.alive).map((c) => ({ x: Math.round(c.x), z: Math.round(c.z), kind: c.kind })),
          footClip: player.foot ? player.foot.userData.clipName || '' : '',
          npcClip: npcs[2] && npcs[2].actor ? npcs[2].actor.userData.clipName || '' : '',
          stars, carried, cash, armor, mode, inside: inSafehouse(),
          shop: !$('shop').hidden,
          vault: door ? { x: door.x, z: door.z, hp: door.hp, opened: door.opened } : null,
          doorY: g ? Math.round(g.position.y * 10) / 10 : null,
          doorVisible: g ? g.visible : null,
          garage: buildCity.garageInside || null,
        };
      },
      snapCamera() {
        const f = forwardXZ(player.yaw);
        const vault = MISSIONS.find((m) => m.id === 'vault');
        const nearVault = onFoot && vault && hypot(player.x - vault.lot.x, player.z - vault.lot.z) < 14;
        const dist = nearVault ? 2.15 : (onFoot ? 5.6 : 11.2);
        const height = onFoot ? 2.5 : 5.4;
        cam.x = player.x - f.x * dist;
        cam.y = player.y + height;
        cam.z = player.z - f.z * dist;
      },
      cue(root) {
        if (!root) return null;
        const grab = (name) => {
          const o = root.getObjectByName(name);
          if (!o) return null;
          const p = new THREE.Vector3();
          o.getWorldPosition(p);
          return [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.z * 100) / 100];
        };
        return {
          clip: root.userData.clipName || '',
          time: root.userData.mixer ? Math.round(root.userData.mixer.time * 1000) / 1000 : 0,
          arm: grab('LeftForeArm'),
          leftFoot: grab('LeftFoot'),
          leftToe: grab('LeftToeBase'),
          rightFoot: grab('RightFoot'),
          rightToe: grab('RightToeBase'),
        };
      },
      shoveCop() {
        stars = Math.max(stars, 2);
        let c = cops.find((o) => o.alive && o.kind === 'police');
        if (!c) c = spawnCop('police');
        c.alive = true;
        c.mesh.visible = true;
        c.disableT = 0;
        c.spinT = 0;
        c.hp = 80;
        c.x = player.x;
        c.z = player.z - 1.05;
        c.vx = 0;
        c.vz = 24;
        c.yaw = yawToFace(0, 1);
        c.mesh.position.set(c.x, 0, c.z);
        c.mesh.rotation.y = c.yaw;
      },
    };
  }
}
function heistVanScene(sceneGraph) { return sceneGraph; }

$('start').addEventListener('click', () => {
  startAudio();
  $('title').hidden = true;
  started = true;
  mode = 'play';
  cam.x = player.x;
  cam.y = 8;
  cam.z = player.z + 12;
});
$('help-btn').addEventListener('click', () => {
  if (!started) return;
  if (mode === 'pause') closePause();
  else openPause();
});
$('pause-resume').addEventListener('click', closePause);

async function loadOptional(loader, url) {
  try { return await loader.loadAsync(url); }
  catch (err) { bootLog('missing ' + url); return null; }
}
async function main() {
  assertFrameMath();
  bootLog('frame ok');
  shownRank = rankName();
  $('rank').textContent = shownRank;
  buildCity();
  const loader = new GLTFLoader();
  const [car, police, van, bank, safe, casino, npc, pallet, bankNew, garage, roadS, roadX, towerA, towerB, shop, hero, props, heroAnim, npcAnim] = await Promise.all([
    loader.loadAsync('assets/player_car.glb'),
    loader.loadAsync('assets/police_car.glb'),
    loader.loadAsync('assets/heist_van.glb'),
    loadOptional(loader, 'assets/bank_building.glb'),
    loadOptional(loader, 'assets/safehouse.glb'),
    loadOptional(loader, 'assets/casino_museum.glb'),
    loadOptional(loader, 'assets/npc_fixer.glb'),
    loadOptional(loader, 'assets/cash_pallet.glb'),
    loadOptional(loader, 'assets/bank_exterior.glb'),
    loadOptional(loader, 'assets/safehouse_garage.glb'),
    loadOptional(loader, 'assets/road_straight.glb'),
    loadOptional(loader, 'assets/road_intersection.glb'),
    loadOptional(loader, 'assets/skyscraper_a.glb'),
    loadOptional(loader, 'assets/skyscraper_b.glb'),
    loadOptional(loader, 'assets/shop_block.glb'),
    loadOptional(loader, 'assets/player_character.glb'),
    loadOptional(loader, 'assets/street_props.glb'),
    loadOptional(loader, 'assets/player_animated.glb'),
    loadOptional(loader, 'assets/npc_animated.glb'),
  ]);
  bootVehicles(car, police, van, {
    bank, safe, casino, npc, pallet,
    bankNew, garage, roadS, roadX, towerA, towerB, shop, hero, props,
    heroAnim, npcAnim,
  });
  $('start').disabled = false;
  $('start').textContent = 'Start';
  if (SKIP_TITLE) {
    $('title').hidden = true;
    started = true;
    mode = 'play';
  }
  requestAnimationFrame(frame);
}
main().catch((err) => {
  console.error(err);
  bootLog(String(err && err.stack || err));
  $('start').textContent = 'Failed to load models';
});
