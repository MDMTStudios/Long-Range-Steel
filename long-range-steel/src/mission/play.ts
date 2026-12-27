// A campaign ride, playable: the scene, the rifle, the people and the screens around them.
// The rules are in ride.ts and the bullet in shot.ts; this file draws them and takes the player's input.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { scopeFov, type Aim, type BallisticsAdapter, type Conditions, type Sample, type Vec } from '../ballistics';
import { NO_DRAW, drawShot, wobble, type Spread } from '../dispersion';
import { POWER as ZOOM, drawMissionReticle, scopeZoom } from './rifle';
import type { RangeAudio } from '../audio';
import { makeRide, type Level, type RideEvent, type RideState } from './ride';
import { bodyHit, cabinEye, flight, leadAim, motionAt, positionAt, type Track, type World } from './shot';

export interface MissionHost {
  adapter: BallisticsAdapter; conditions: Conditions; audio: RangeAudio;
  /** Seconds until the next shot can go. */
  cycleTime: number;
  /** The player's unsteadiness, mil; 0 for none. */
  wobbleMil: number;
  /** Shot-to-shot spread of the rifle and its ammunition, if switched on. */
  spread?: Spread;
  pixelRatio: number; shadowSize: number; touch: boolean;
  /** A ride has ended. */
  onResult(result: { won: boolean; firstShot: number }): void;
  /** The mission's screens have been left. */
  onLeave(): void;
}
interface Story { intro: string; won: string[]; failed: string }
const SUN = new THREE.Vector3(-.78, .87, .48).normalize();
/** Falls by where the bullet came from, seen from the man: front, behind, his left, his right. */
const FALLS = { front: ['Fall02_Backward', 'Fall07_SeatedDrop', 'Fall09_ProtectiveCurl'], behind: ['Fall01_Forward', 'Fall05_KneesFirst', 'Fall11_HandsFirst', 'Fall08_Stumble'], left: ['Fall04_RightSide', 'Fall10_Spiral', 'Fall12_SideFold'], right: ['Fall03_LeftSide', 'Fall06_TurnAway'] };
const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const el = <T extends HTMLElement = HTMLElement>(root: HTMLElement, id: string) => root.querySelector<T>('#' + id)!;

export async function playMission(root: HTMLElement, base: string, host: MissionHost) {
  root.innerHTML = `<canvas id="mission-view"></canvas><canvas id="mission-optic"></canvas><div id="mission-dot"></div>
    <div id="mission-hud" class="hidden"><div id="mission-time"></div><div id="mission-tally"></div><button id="mission-pause" aria-label="Pause">II</button></div>
    <div id="mission-cue" role="status"></div>
    <div id="mission-touch" class="hidden"><button id="mission-scope">SCOPE</button><button id="mission-out">−</button><button id="mission-in">+</button><button id="mission-fire">FIRE</button></div>
    <div id="mission-panel" class="panel"><div class="eyebrow">MISSION 01</div><h2 id="mission-title">Dead Air</h2><div id="mission-text"><p>Loading the harbor…</p></div><div id="mission-buttons"></div></div>`;
  root.classList.remove('hidden');
  const canvas = el<HTMLCanvasElement>(root, 'mission-view'), optic = el<HTMLCanvasElement>(root, 'mission-optic'), ctx = optic.getContext('2d')!;
  const panel = el(root, 'mission-panel'), text = el(root, 'mission-text'), buttons = el(root, 'mission-buttons');
  const paragraphs = (lines: string[]) => { text.replaceChildren(...lines.map(line => Object.assign(document.createElement('p'), { textContent: line }))); };
  const offer = (...list: [string, () => void][]) => { buttons.replaceChildren(...list.map(([label, act], i) => { const b = Object.assign(document.createElement('button'), { textContent: label, onclick: act }); if (!i) b.className = 'primary'; return b; })); (buttons.firstElementChild as HTMLElement | null)?.focus(); };

  const get = async <T>(name: string): Promise<T> => { const r = await fetch(base + name); if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.json(); };
  const loader = new GLTFLoader(), model = (name: string) => loader.loadAsync(base + name + '.glb');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  let alive = true;
  const frees: (() => void)[] = [];
  const listen = <K extends keyof DocumentEventMap>(target: EventTarget, type: K | string, handler: (e: any) => void, options?: AddEventListenerOptions) => { target.addEventListener(type, handler, options); frees.push(() => target.removeEventListener(type, handler, options)); };
  function leave() {
    alive = false; for (const free of frees) free();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); for (const mat of [m.material].flat() as THREE.MeshStandardMaterial[]) { mat.map?.dispose(); mat.dispose(); } } });
    renderer.dispose(); renderer.forceContextLoss(); root.classList.add('hidden'); root.replaceChildren(); delete (window as any).__mission; host.onLeave();
  }
  const scene = new THREE.Scene();
  let level: Level, world: World, story: Story, city: THREE.Object3D, cabin: THREE.Object3D;
  const people: Record<string, { root: THREE.Object3D; mixer: THREE.AnimationMixer; clips: Map<string, THREE.AnimationClip>; playing?: THREE.AnimationAction }> = {}, props: Record<string, THREE.Object3D> = {};
  try {
    const [l, w, s, cityFile, cabinFile, patrol, sorn, launch, car, sky] = await Promise.all([get<Level>('m01.json'), get<World>('m01_world.json'), get<Story>('story.json'), model('m01_gondola'), model('cabin'), model('patrol'), model('sorn'), model('launch'), model('service_car'), new THREE.TextureLoader().loadAsync(base + 'coast.jpg')]);
    level = l; world = w; story = s; city = cityFile.scene; cabin = cabinFile.scene;
    // Every man is in the world for the whole ride, so each has his own figure.
    for (const t of w.tracks) {
      const file = l.events.find(e => e.id === t.id)?.primary ? sorn : patrol, root = cloneSkinned(file.scene);
      root.traverse(o => { o.frustumCulled = false; });
      people[t.id] = { root, mixer: new THREE.AnimationMixer(root), clips: new Map(file.animations.map(c => [c.name, c])) };
    }
    props['launch.glb'] = launch.scene; props['service_car.glb'] = car.scene;
    sky.colorSpace = THREE.SRGBColorSpace;
    // The painted coast, far behind everything, turning with nothing: it stays centred on the player.
    const radius = 3200, backdrop = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 2 * Math.PI * radius * sky.image.height / sky.image.width, 64, 1, true), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false, depthWrite: false }));
    backdrop.name = 'backdrop'; backdrop.renderOrder = -1; backdrop.scale.x = -1; scene.add(backdrop);
  } catch (error) {
    paragraphs(['The campaign\'s files are not on this device.', String(error)]); offer(['MAIN MENU', () => leave()]);
    return;
  }
  if (!alive) return;
  renderer.setPixelRatio(host.pixelRatio); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = host.shadowSize > 0;
  scene.background = new THREE.Color(0xb9cdd6); scene.fog = new THREE.FogExp2(0xb7c6c8, .00215);
  scene.add(new THREE.HemisphereLight(0xdbe9f2, 0x6a5d4a, 1.15));
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.6); sun.castShadow = host.shadowSize > 0; sun.shadow.mapSize.setScalar(Math.max(256, host.shadowSize));
  Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 1, far: 700 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .05;
  scene.add(sun, sun.target);
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const object of [city, cabin, ...Object.values(props), ...Object.values(people).map(p => p.root)]) {
    object.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; const map = (m.material as THREE.MeshStandardMaterial).map; if (map) map.anisotropy = anisotropy; });
    scene.add(object);
  }
  city.traverse(o => { if (o.name.includes('water')) o.castShadow = false; });
  const camera = new THREE.PerspectiveCamera(world.defaultVerticalFov ?? 48, 1, .04, 9000);
  const puffs: { sprite: THREE.Sprite; born: number }[] = [], puffTexture = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, fill = g.createRadialGradient(32, 32, 2, 32, 32, 30); fill.addColorStop(0, '#fff'); fill.addColorStop(1, '#fff0'); g.fillStyle = fill; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();

  // ---- State of one ride ----
  let ride = makeRide(level), state: RideState = ride.state(), ms = 0, seconds = 0, paused = true, riding = false, scoped = false, power = ZOOM[0];
  let yaw = 0, pitch = -.37, lastFire = -99, shots = 0, busy = false, recoil = 0, seed = (Math.random() * 2 ** 31) | 0, steady = false, frozen = false, cueShown = '', noteUntil = 0;
  /** Bullets on their way to a man, and the men who are down. */
  let arriving: { atMs: number; track: Track; from: Vec }[] = [], down = new Map<string, { atMs: number; feet: Vec; clip: string }>(), lastShot: { hit: string | null; wall: boolean; t?: number } | undefined;
  const hold = () => { if (steady || !host.wobbleMil) return { yaw: 0, pitch: 0 }; const w = wobble(seed, seconds), size = host.wobbleMil / 1000; return { yaw: w.yaw * size, pitch: w.pitch * size }; };
  const calm = { ...host.conditions, windMph: 0 };
  const event = (id: string) => level.events.find(e => e.id === id)!, track = (id: string) => world.tracks.find(t => t.id === id)!;
  const carried = world.tracks.filter(t => t.prop).map(t => ({ object: props[t.prop!], track: t, offset: t.propOffset! }));

  function size() { const w = root.clientWidth || innerWidth, h = root.clientHeight || innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; opticKey = ''; }
  const eyepieceRadius = () => { const w = innerWidth, h = innerHeight; return Math.max(40, !host.touch ? Math.min(h * .405, w * .34) : w > h ? Math.min(h * .47, w / 2 - 130) : Math.min(h * .3, w * .47)); };
  const viewZoom = () => scopeZoom(power, 2 * eyepieceRadius() / innerHeight);
  const fov = () => scoped ? scopeFov(viewZoom()) : camera.aspect < 1 ? 62 * Math.PI / 180 : (world.defaultVerticalFov ?? 48) * Math.PI / 180;
  let opticKey = '';
  function drawOptic() {
    const w = innerWidth, h = innerHeight, ratio = Math.min(devicePixelRatio, 3), key = [scoped, w, h, ratio, power].join();
    if (key === opticKey) return; opticKey = key;
    optic.width = Math.round(w * ratio); optic.height = Math.round(h * ratio); ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, w, h);
    if (!scoped) return;
    const cx = w / 2, cy = h / 2, r = eyepieceRadius();
    ctx.fillStyle = '#080d0d'; ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.arc(cx, cy, r, 0, Math.PI * 2, true); ctx.fill('evenodd');
    ctx.strokeStyle = '#313d38'; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(cx, cy, r + 7, 0, Math.PI * 2); ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r - 1, 0, Math.PI * 2); ctx.clip(); drawMissionReticle(ctx, cx, cy, h, viewZoom());
    const edge = ctx.createRadialGradient(cx, cy, r * .72, cx, cy, r); edge.addColorStop(0, 'transparent'); edge.addColorStop(1, '#08130b66'); ctx.fillStyle = edge; ctx.fillRect(0, 0, w, h); ctx.restore();
    ctx.fillStyle = '#b9c4b4'; ctx.font = '11px monospace'; ctx.textAlign = 'center'; ctx.fillText(`${power.toFixed(power % 1 ? 1 : 0)}×`, cx, cy + r + 30);
  }
  const setScope = (on: boolean) => { scoped = on; root.classList.toggle('scoped', on); };
  const setPower = (value: number) => { power = Math.max(ZOOM[0], Math.min(ZOOM[1], value)); };
  function turn(dx: number, dy: number) {
    const perPixel = fov() / innerHeight;
    yaw = Math.max(-2.2, Math.min(2.2, yaw + dx * perPixel)); pitch = Math.max(-1.3, Math.min(.6, pitch - dy * perPixel));
  }
  function note(message: string, secs = 3.5) { el(root, 'mission-cue').textContent = message; noteUntil = seconds + secs; }

  /** The first thing of the town, the water or a vehicle that the bullet meets. Chords of about 5 m: the path bends 0.05 mm over that. */
  const caster = new THREE.Raycaster();
  function obstruction(path: Sample[], fireMs: number): { t: number; point: THREE.Vector3 } | undefined {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), solid = [city, ...carried.map(c => c.object)], STEP = 20;
    for (let i = 0; i < path.length - 1; i += STEP) {
      const p = path[i], q = path[Math.min(path.length - 1, i + STEP)];
      a.set(p.x, p.y, p.z); b.set(q.x, q.y, q.z); const length = a.distanceTo(b);
      for (const c of carried) { const f = positionAt(c.track, fireMs + (p.t + q.t) * 500); c.object.position.set(f.x + c.offset[0], f.y + c.offset[1], f.z + c.offset[2]); c.object.updateMatrixWorld(true); }
      caster.set(a, b.sub(a).normalize()); caster.far = length;
      const hit = caster.intersectObjects(solid, true)[0];
      if (hit) return { t: p.t + (q.t - p.t) * hit.distance / length, point: hit.point };
    }
  }
  async function fire() {
    if (paused || busy || !riding || state.status !== 'riding' || (seconds - lastFire < host.cycleTime && !frozen)) return;
    busy = true; lastFire = seconds; shots++; recoil = 1; host.audio.fire();
    const fireMs = ms, h = hold(), draw = host.spread && !steady ? drawShot(seed, shots, host.spread) : NO_DRAW;
    const aim: Aim = { yaw: yaw + h.yaw + draw.yaw, pitch: pitch + h.pitch + draw.pitch, elevation: 0, windage: 0 };
    try {
      const path = await flight(host.adapter, calm, aim, world, fireMs, 320, draw.fps);
      if (!alive) return;
      const wall = obstruction(path, fireMs);
      // Whoever the bullet reaches first, wherever he is on his way.
      let target: Track | undefined, hit: Sample | undefined;
      for (const t of world.tracks) { if (down.has(t.id) || arriving.some(a => a.track === t)) continue; const h = bodyHit(path, t, fireMs, wall?.t ?? Infinity); if (h && (!hit || h.t < hit.t)) { hit = h; target = t; } }
      lastShot = { hit: target?.id ?? null, wall: !!wall && !hit, t: hit?.t ?? wall?.t };
      const before = ride.state(), now = Math.max(fireMs, before.elapsed);
      state = target ? ride.strike(now, target.id) : ride.fire(now, null);
      if (target) {
        arriving.push({ atMs: fireMs + hit!.t * 1000, track: target, from: cabinEye(world, fireMs) }); arriving.sort((a, b) => a.atMs - b.atMs);
        const e = event(target.id), counts = state.results[target.id] === 'hit';
        note(e.primary ? (counts ? 'Sorn is down. The trace is broken.' : 'Sorn is down, too late.') : `${e.name}: down${counts ? '' : ', but not with the first shot'}`);
      } else {
        if (wall) { const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture, color: 0xd8d2c4, transparent: true, depthWrite: false })); sprite.position.copy(wall.point); scene.add(sprite); puffs.push({ sprite, born: seconds + wall.t }); }
        if (before.active && state.results[before.active] === 'miss') { const e = event(before.active); note(e.primary ? 'Missed.' : `${e.name}: missed with the first shot`); }
      }
    } finally { busy = false; }
  }

  // ---- People and vehicles ----
  function pose(name: string, clip: string, time: number, once: boolean) {
    const p = people[name], c = p.clips.get(clip) ?? p.clips.get('Walk')!;
    if (p.playing?.getClip() !== c) { p.mixer.stopAllAction(); p.playing = p.mixer.clipAction(c); p.playing.play(); }
    p.playing!.time = once ? Math.min(c.duration - 1e-3, time) : time % c.duration; p.mixer.update(0);
  }
  function fallFor(t: Track, from: Vec, feet: Vec, count: number) {
    // The man faces yawRad about the vertical from +z. The bullet's direction, seen in his own frame:
    const dx = feet.x - from.x, dz = feet.z - from.z, c = Math.cos(t.yawRad), s = Math.sin(t.yawRad), forward = dx * s + dz * c, side = dx * c - dz * s;
    const group = Math.abs(forward) > Math.abs(side) ? (forward < 0 ? FALLS.front : FALLS.behind) : side > 0 ? FALLS.left : FALLS.right;
    return group[count % group.length];
  }
  function place() {
    while (arriving.length && arriving[0].atMs <= ms) { const a = arriving.shift()!, feet = positionAt(a.track, a.atMs); down.set(a.track.id, { atMs: a.atMs, feet, clip: fallFor(a.track, a.from, feet, down.size) }); }
    const eye = cabinEye(world, ms);
    for (const t of world.tracks) {
      const p = people[t.id], prop = t.prop ? props[t.prop] : undefined, fallen = down.get(t.id);
      // On a boat or in a cable car he is carried on; on foot he lies where he fell.
      const feet = fallen && !prop ? fallen.feet : positionAt(t, ms), motion = motionAt(t, ms);
      // The service car comes out of the upper station and goes into the lower one.
      const there = !prop || t.prop !== 'service_car.glb' || feet.x < 548 && feet.x > -8;
      p.root.visible = there && Math.hypot(feet.x - eye.x, feet.z - eye.z) < 600; p.root.position.set(feet.x, feet.y, feet.z); p.root.rotation.y = fallen ? p.root.rotation.y : motion.yawRad;
      if (prop) { prop.visible = there; prop.position.set(feet.x + t.propOffset![0], feet.y + t.propOffset![1], feet.z + t.propOffset![2]); }
      if (!p.root.visible) continue;
      if (fallen) { pose(t.id, fallen.clip, (ms - fallen.atMs) / 1000, true); continue; }
      const inWindow = ms >= t.startMs && ms < t.endMs, clip = prop || inWindow ? t.clip : motion.speed < .05 ? 'Idle' : motion.speed > 3 ? 'Run' : 'Walk';
      pose(t.id, clip, ms / 1000 * (clip === t.clip ? (p.clips.get(clip)?.duration ?? 1) / t.cycleSec : 1), false);
    }
  }

  // ---- Screens ----
  const tally = () => level.events.filter(e => !e.primary).map(e => ({ hit: '●', miss: '×', expired: '–' } as Record<string, string>)[state.results[e.id]] ?? '○').join(' ');
  function showPanel(title: string, lines: string[], ...list: [string, () => void][]) { el(root, 'mission-title').textContent = title; paragraphs(lines); offer(...list); panel.classList.remove('hidden'); paused = true; if (document.pointerLockElement === canvas) document.exitPointerLock(); }
  function resume() { panel.classList.add('hidden'); paused = false; if (!host.touch) canvas.requestPointerLock()?.catch?.(() => {}); }
  function begin() {
    ride = makeRide(level); state = ride.state(); ms = 0; shots = 0; lastFire = -99; arriving = []; down = new Map(); lastShot = undefined; cueShown = ''; yaw = 0; pitch = -.37; setScope(false); setPower(ZOOM[0]); seed = (Math.random() * 2 ** 31) | 0;
    for (const p of puffs.splice(0)) scene.remove(p.sprite);
    riding = true; el(root, 'mission-hud').classList.remove('hidden'); el(root, 'mission-touch').classList.toggle('hidden', !host.touch); note('The doors close. Three minutes to the upper station.', 5); resume();
  }
  const controls = host.touch ? 'Drag to aim. SCOPE raises the rifle, − and + change its power, FIRE shoots.' : 'Mouse to aim, left button to fire, right button or Q for the scope, wheel for its power (1 to 8), Esc to pause.';
  const briefing = () => showPanel('Dead Air', [story.intro, 'Seven patrolmen are posted along the ride. Each steps out of cover for a few seconds; some are in the open longer. They are optional, and only the first shot at each counts. Captain Sorn appears at the upper station five seconds before the doors open: he carries the radio case. Miss him, or let him pass, and the mission fails.', 'You carry a 14.5-inch AR-15 loaded with 77 grain Sierra MatchKing at 2,550 feet a second, under a Trijicon Credo 1-8×, zeroed at 100 yards. The cabin moves at 3 metres a second, and the bullet carries that speed with it. Lead accordingly.', controls], ['BOARD THE GONDOLA', begin], ['MAIN MENU', () => leave()]);
  function pause() { if (!riding || paused) return; showPanel('Paused', [`${clock(level.durationMs - ms)} to the upper station.`], ['RESUME', resume], ['START AGAIN', begin], ['LEAVE THE MISSION', () => leave()]); }
  function finish() {
    riding = false; const won = state.status === 'won', first = state.optionalHits, result = { won, firstShot: first };
    host.onResult(result);
    const sorn = state.results[level.rules.primaryId], count = `Patrolmen with the first shot: ${first} of ${level.events.length - 1}.`;
    if (won) showPanel('Two short whistles', [...story.won, count], ['MAIN MENU', () => leave()], ['RIDE AGAIN', begin]);
    else showPanel('Mission failed', [sorn === 'miss' ? 'The shot at Sorn missed. He is behind the arch before the bolt closes.' : 'Sorn crossed the arch untouched.', story.failed, count], ['TRY AGAIN', begin], ['MAIN MENU', () => leave()]);
  }

  // ---- Input ----
  listen(window, 'resize', size);
  listen(document, 'pointerlockchange', () => { if (document.pointerLockElement !== canvas && riding && !paused && !host.touch) pause(); });
  listen(document, 'mousemove', (e: MouseEvent) => { if (document.pointerLockElement === canvas && !paused) turn(e.movementX, e.movementY); });
  listen(canvas, 'mousedown', (e: MouseEvent) => { if (host.touch || paused) return; if (document.pointerLockElement !== canvas) { canvas.requestPointerLock()?.catch?.(() => {}); return; } if (e.button === 0) void fire(); else if (e.button === 2) setScope(!scoped); });
  listen(canvas, 'contextmenu', (e: Event) => e.preventDefault());
  listen(canvas, 'wheel', (e: WheelEvent) => { e.preventDefault(); if (!paused) setPower(power * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); }, { passive: false });
  listen(document, 'keydown', (e: KeyboardEvent) => {
    if (e.code === 'Escape') { e.stopImmediatePropagation(); if (riding && !paused) pause(); else if (riding && state.status === 'riding') resume(); else leave(); return; }
    if (paused) return;
    if (e.code === 'KeyQ') setScope(!scoped); else if (e.code === 'Space') { e.preventDefault(); void fire(); } else if (e.code === 'Equal' || e.code === 'NumpadAdd') setPower(power * 1.15); else if (e.code === 'Minus' || e.code === 'NumpadSubtract') setPower(power / 1.15);
  }, { capture: true });
  const fingers = new Map<number, { x: number; y: number }>();
  listen(canvas, 'pointerdown', (e: PointerEvent) => { if (e.pointerType !== 'touch') return; e.preventDefault(); canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
  listen(canvas, 'pointermove', (e: PointerEvent) => { const last = fingers.get(e.pointerId); if (!last) return; if (!paused && fingers.size === 1) turn(e.clientX - last.x, e.clientY - last.y); last.x = e.clientX; last.y = e.clientY; });
  for (const type of ['pointerup', 'pointercancel']) listen(canvas, type, (e: PointerEvent) => fingers.delete(e.pointerId));
  el(root, 'mission-fire').onpointerdown = e => { e.preventDefault(); void fire(); };
  // On the press, not the click: a thumb already resting on the picture must not hold these back.
  el(root, 'mission-scope').onpointerdown = () => setScope(!scoped);
  el(root, 'mission-in').onpointerdown = () => setPower(power * 1.25); el(root, 'mission-out').onpointerdown = () => setPower(power / 1.25);
  el(root, 'mission-pause').onpointerdown = el(root, 'mission-pause').onclick = () => pause();
  listen(document, 'visibilitychange', () => { if (document.hidden) pause(); });

  // ---- Every frame ----
  let last = performance.now();
  function frame(now: number) {
    if (!alive) return; requestAnimationFrame(frame);
    const dt = Math.min(.1, Math.max(0, (now - last) / 1000)); last = now;
    if (!paused && riding) {
      const step = frozen ? 0 : dt; seconds += step; ms = Math.min(level.durationMs, ms + step * 1000); state = ride.advance(Math.max(ms, state.elapsed));
      if (state.cue && state.cue !== cueShown) { cueShown = state.cue; const e: RideEvent = event(state.cue); note(`${e.name}. ${e.view}`, 6); host.audio.click(true); }
      if (state.status !== 'riding' && (state.status === 'failed' ? !arriving.length && seconds - lastFire > 1.2 || state.results[level.rules.primaryId] === 'expired' : true)) finish();
    }
    recoil *= Math.exp(-dt * 9);
    const eye = cabinEye(world, ms), h = hold();
    cabin.position.set(eye.x, eye.y, eye.z); camera.position.set(eye.x, eye.y, eye.z);
    camera.rotation.set(pitch + h.pitch + recoil * (scoped ? .002 : .006), -(yaw + h.yaw), 0, 'YXZ'); camera.fov = fov() * 180 / Math.PI; camera.updateProjectionMatrix();
    scene.getObjectByName('backdrop')!.position.set(eye.x, 160, eye.z);
    sun.target.position.set(eye.x + 25, eye.y - 25, eye.z - 45); sun.position.copy(sun.target.position).addScaledVector(SUN, 300);
    place();
    for (let i = puffs.length - 1; i >= 0; i--) { const age = seconds - puffs[i].born, p = puffs[i].sprite; p.visible = age >= 0; p.scale.setScalar(.25 + Math.max(0, age) * 2.2); p.material.opacity = Math.max(0, .8 - age * .9); if (age > 1) { scene.remove(p); puffs.splice(i, 1); } }
    el(root, 'mission-time').textContent = clock(level.durationMs - ms); el(root, 'mission-tally').textContent = tally();
    if (noteUntil && seconds > noteUntil) { el(root, 'mission-cue').textContent = ''; noteUntil = 0; }
    drawOptic(); renderer.render(scene, camera);
  }
  size(); requestAnimationFrame(frame); briefing();

  // For the browser tests.
  (window as any).__mission = {
    state: () => ({ ...state, ms, paused, riding, scoped, power, yaw, pitch, shots, lastShot, down: [...down.keys()], triangles: renderer.info.render.triangles, panel: panel.classList.contains('hidden') ? null : el(root, 'mission-title').textContent }),
    /** Forward only. */
    seek(to: number) { if (to < ms) throw new Error('The ride only runs forward.'); ms = to; state = ride.advance(Math.max(ms, state.elapsed)); },
    steady(on = true) { steady = on; },
    /** Stops the ride's clock, so that a test can aim and fire at one instant. */
    freeze(on = true) { frozen = on; },
    async aimAt(id: string) { const t = track(id), eye = cabinEye(world, ms), aim = await leadAim(a => flight(host.adapter, calm, a, world, ms), t, ms, eye); yaw = aim.yaw; pitch = aim.pitch; },
    look(y: number, p: number) { yaw = y; pitch = p; },
    fire, scope: setScope, zoom: setPower,
    /** Nothing of the town stands between two points 1 m above the ground: a man can walk it. */
    clear(a: number[], b: number[]) { const from = new THREE.Vector3(a[0], a[1] + 1, a[2]), d = new THREE.Vector3(b[0], b[1] + 1, b[2]).sub(from), len = d.length(); if (len < .01) return true; caster.set(from, d.normalize()); caster.far = len; return !caster.intersectObject(city, true).length; },
    /** For working out cover: can the cabin at `atMs` see a man standing at `feet`, and how high is the ground there? */
    probe(atMs: number, feet: number[]) {
      const eye = cabinEye(world, atMs), from = new THREE.Vector3(eye.x, eye.y, eye.z), seen = [.5, 1.1, 1.65].filter(h => { const to = new THREE.Vector3(feet[0], feet[1] + h, feet[2]), d = to.clone().sub(from), len = d.length(); caster.set(from, d.normalize()); caster.far = len - .05; return !caster.intersectObject(city, true).length; }).length;
      caster.set(new THREE.Vector3(feet[0], feet[1] + 1.2, feet[2]), new THREE.Vector3(0, -1, 0)); caster.far = 60; const g = caster.intersectObject(city, true)[0];
      return { seen, ground: g ? +(g.point.y).toFixed(2) : null, on: g?.object.name };
    },
  };
}
