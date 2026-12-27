import './style.css';
import { BallisticsAdapter, DEFAULT_CONDITIONS, PLATES, atZ, sightAt, type Aim, type Conditions, type Sample } from './ballistics';
import { Flight, collide, soundDelay, type Impact } from './physics';
import { RangeScene, QUALITIES, SHADOWS, type Quality, type Shadows } from './scene';
import { RangeAudio } from './audio';
import {DEFAULT_LOADOUT,RIFLES,RETICLES,copyLoadout,loadEquipment,kineticEnergyJoules,rifleName,type Loadout} from './profiles';
import {EquipmentMenu} from './equipment';
import {drawReticle} from './reticles';
import {ACTIVE_MAP,MAPS,mapRange} from './maps';
import {DEFAULT_SITE,projectileFor,type Effects} from './effects';
import type {BallisticProfile} from './profiles';
import {YARD,eyepieceZoom,scopeFov} from './ballistics';
import {Head,ZERO_STOP,turret,type EyePosition} from './optics';
import {TouchControls} from './touch';
import {bindKnob,drawKnob} from './knob';
import {DEFAULT_SPREAD,NO_DRAW,STEADY,drawShot,wobble,type Spread} from './dispersion';
import {breakdown,flyShot,heldAim,type Breakdown,type ShotRecord} from './shots';
import {WindField,surpriseWind,windBearing,windSpeed,type WindVector,windConditions} from './wind';
import {sessionBusy,showAppUpdates} from './app-update';

const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const signed=(v:number)=>`${v>=0?'+':''}${v.toFixed(1)}`;
type Physics={spinDrift:boolean;aerodynamicJump:boolean;coriolis:boolean;steppedBc:boolean;latitudeDeg:number;bearingDeg:number;powderFpsPerC:number};
const PHYSICS_SWITCHES=['spinDrift','aerodynamicJump','coriolis','steppedBc'] as const;
const PHYSICS_NUMBERS=[['latitudeDeg',-90,90],['bearingDeg',0,359],['powderFpsPerC',0,10]] as const;
type Prefs={sway:boolean;guidance:boolean;muted:boolean;zoom:number;conditions:Conditions;tracer:boolean;vapor:boolean;physics:Physics;/** Velocity spread and rifle precision on or off. */spread:boolean;spreadSize:Spread;windMode:WindMode;/** Per cent. */windVariation:number;/** Head movement, scope shadow and parallax on or off. */eyebox:boolean;/** Where the parallax knob is set, yards. */focus:number;showSpeed:boolean;/** Per cent. */volume:number;quality:Quality;shadows:Shadows};
/** steady: even, known wind and an exact card. set: the player's average wind, but it changes. unknown: also hidden. */
type WindMode='steady'|'set'|'unknown';
const WIND_MODES:readonly WindMode[]=['unknown','set','steady'];
const SPREAD_NUMBERS=[['velocitySdFps',0,60],['groupMoa',0,5],['wobbleMil',0,.5]] as const;
/** The parallax knob's ends, yards. The far end is as good as infinity. */
const FOCUS_LIMITS=[45,3000] as const;
let prefs:Prefs={sway:true,guidance:true,muted:false,zoom:12,conditions:{...DEFAULT_CONDITIONS},tracer:true,vapor:true,physics:{spinDrift:true,aerodynamicJump:true,coriolis:true,steppedBc:true,...DEFAULT_SITE,powderFpsPerC:0},spread:true,spreadSize:{...DEFAULT_SPREAD},windMode:'unknown',windVariation:25,eyebox:true,focus:PLATES[0].yards,showSpeed:false,volume:100,quality:'auto',shadows:'auto'};
try {
  const p=JSON.parse(localStorage.getItem('long-range-steel-v1')||'null');
  if(p){for(const k of ['sway','guidance','muted','tracer','vapor','spread','eyebox','showSpeed'] as const)if(typeof p[k]==='boolean')prefs[k]=p[k];if(Number.isFinite(p.zoom))prefs.zoom=Math.round(clamp(p.zoom,5,25));if(Number.isFinite(p.focus))prefs.focus=clamp(p.focus,...FOCUS_LIMITS);
    if(Number.isFinite(p.volume))prefs.volume=clamp(p.volume,0,100);if(QUALITIES.includes(p.quality))prefs.quality=p.quality;if(SHADOWS.includes(p.shadows))prefs.shadows=p.shadows;
    if(WIND_MODES.includes(p.windMode))prefs.windMode=p.windMode;if(Number.isFinite(p.windVariation))prefs.windVariation=clamp(p.windVariation,0,50);
    if(p.spreadSize&&typeof p.spreadSize==='object')for(const [k,min,max] of SPREAD_NUMBERS)if(Number.isFinite(p.spreadSize[k]))prefs.spreadSize[k]=clamp(p.spreadSize[k],min,max);
    if(p.physics&&typeof p.physics==='object'){
      for(const k of PHYSICS_SWITCHES)if(typeof p.physics[k]==='boolean')prefs.physics[k]=p.physics[k];
      for(const [k,min,max] of PHYSICS_NUMBERS)if(Number.isFinite(p.physics[k]))prefs.physics[k]=clamp(p.physics[k],min,max);
    }
    if(p.conditions&&Object.values(p.conditions).every(Number.isFinite))prefs.conditions={windMph:clamp(p.conditions.windMph??5,0,20),windDeg:[0,45,90,180,225,270].includes(p.conditions.windDeg)?p.conditions.windDeg:90,tempC:clamp(p.conditions.tempC??15,-10,40),pressureHpa:clamp(p.conditions.pressureHpa??1013.25,800,1050),humidity:clamp(p.conditions.humidity??.3,0,1)};
  }
}catch{/* Private browsing or damaged storage: use defaults. */}
const save=()=>{try{localStorage.setItem('long-range-steel-v1',JSON.stringify(prefs));}catch{/* Saving is optional. */}};
let loadout=copyLoadout(DEFAULT_LOADOUT);
try{loadout=loadEquipment(localStorage).active;}catch{/* Browser storage is optional. */}
const rifle=()=>RIFLES.find(r=>r.id===loadout.rifleId)!;
const cycleTime=()=>rifle().cycleSeconds;

const TABS=['rifles','graphics','sound','realism','controls','dlc'] as const;
$('app').innerHTML=`
  <canvas id="world" tabindex="0" aria-label="Three dimensional shooting range"></canvas>
  <canvas id="optic" aria-hidden="true"></canvas>
  <div class="grain"></div>
  <header><div class="brand"><span class="brand-icon">⊕</span><div>LONG RANGE<span>STEEL / FIELD SERIES 01</span></div></div><div class="location">${ACTIVE_MAP.name.toUpperCase()} <i></i> ${ACTIVE_MAP.subtitle}</div><button id="menu-button" class="ghost">ESC <span>PAUSE</span></button></header>
  <div id="landmarks"></div>
  <div id="play-hud" class="hidden">
    <aside class="range-card panel"><div class="eyebrow">RANGE CARD <span>01—${String(PLATES.length).padStart(2,'0')}</span></div><div class="target-heading"><strong id="range-distance">100</strong><span>YARDS<br><small id="plate-size">8 IN · ROUND</small></span></div><div id="target-buttons" class="target-buttons"></div><div class="condition-line"><button id="wind-text" title="Use the meter reading as your wind call">5.0 mph →</button><span id="atmo-text">15°C · 1013 hPa</span></div><div id="wind-call" class="wind-call"><button id="call-left" aria-label="Call more wind to the left">−</button><span><i class="desk">YOUR </i>WIND CALL<b id="call-text"></b><i id="call-along" class="desk"></i></span><button id="call-right" aria-label="Call more wind to the right">+</button></div><div id="guidance" class="guidance"><div><small>ELEVATION</small><b id="guide-e">—</b></div><div><small>WINDAGE</small><b id="guide-w">—</b></div><p id="guide-time">Calculating solution…</p><p id="guide-mph"></p><p id="guide-odds" title="Chance of a hit with this solution, aimed at the centre and holding steady, if the wind on the card is the wind that blows."></p></div><p class="card-note">Dial the solution or hold with the reticle.<br>Selection does not move your aim.</p></aside>
    <aside class="scope-settings panel"><div class="eyebrow">OPTIC <span>0.1 MIL / CLICK</span></div><div id="reticle-label" class="optic-name"></div><div class="turret"><span>ELEVATION · UP + / DOWN −<em id="turn"></em></span><b id="elevation">0.0 <small>MIL</small></b><div><button data-dial="e-" aria-label="Elevation down">↓</button><button data-dial="e+" aria-label="Elevation up">↑</button></div></div><div class="turret"><span>WINDAGE · RIGHT + / LEFT −</span><b id="windage">0.0 <small>MIL</small></b><div><button data-dial="w-" aria-label="Windage left">L</button><button data-dial="w+" aria-label="Windage right">R</button></div></div><button id="reset-turrets" class="text-button"><span class="key">Z &nbsp; </span>RESET TURRETS</button><div class="focus"><span>PARALLAX</span><button data-dial="f-" aria-label="Focus closer">−</button><b id="focus-label">300</b><button data-dial="f+" aria-label="Focus farther">+</button></div><div class="zoom"><span>MAGNIFICATION</span><b id="zoom-label">12×</b></div><div class="zoom-track"><i id="zoom-fill"></i></div><div class="small muted">SCROLL TO ZOOM · 0.1 MIL / CLICK</div></aside>
    <div class="center-status"><div id="shot-status">READY</div><small id="steady-label">SUPPORTED POSITION</small></div>
    <section id="review" class="panel hidden"><div class="eyebrow"><span id="review-title">LAST SHOT</span> <span class="key">V / REVIEW</span></div><strong id="review-result">No shot recorded</strong><div id="review-data">Fire a round to inspect its flight.</div><svg id="review-chart" viewBox="0 0 300 72" aria-label="Previous trajectory side profile"></svg><small>PROFILE: HEIGHT EXAGGERATED · WORLD PATH: TRUE SCALE</small><div class="review-buttons"><button id="review-prev" aria-label="Previous shot">‹<span class="key"> ,</span></button><button id="review-replay">REPLAY<span class="key"> P</span></button><button id="review-next" aria-label="Next shot">›<span class="key"> .</span></button></div></section>
    <footer><div class="score"><span class="eyebrow" id="mode-label">FREE PRACTICE</span><strong><span id="hits">0</span><small>HITS</small><span id="shots">0</span><small>SHOTS</small><span id="misses">0</span><small>MISSES</small></strong><span id="challenge-progress">0 / ${PLATES.length} PLATES</span></div><button id="hud-equipment" class="hud-button">C · EQUIPMENT</button><div class="controls-strip"><span><kbd>F</kbd> FIRE</span><span><kbd>SPACE</kbd> SCOPE</span><span><kbd>SHIFT</kbd> STEADY</span><span><kbd>↑ ↓ ← →</kbd> TURRETS</span><span><kbd>R</kbd> RELOAD</span><span><kbd>V</kbd> REVIEW</span></div><div class="ammo"><div id="rounds">● ● ● ● ●</div><b id="ammo-count">05</b><span id="ammo-meta">/ 05<br>.308 WIN</span></div></footer>
  </div>
  <div id="touch-controls" class="hidden"><canvas id="knob-e" class="knob" role="slider" tabindex="0" aria-label="Elevation turret. Drag right to dial up, left to dial down."></canvas><canvas id="knob-w" class="knob" role="slider" tabindex="0" aria-label="Windage turret. Drag up to dial right, down to dial left."></canvas><div class="touch-left"><button id="touch-steady">STEADY<small>HOLD</small></button><button id="touch-scope">SCOPE</button></div><div class="touch-targets"><button id="touch-prev" aria-label="Previous plate">‹</button><button id="touch-next" aria-label="Next plate">›</button></div><div class="touch-right"><button id="touch-zoom-out" aria-label="Zoom out">−</button><button id="touch-zoom-in" aria-label="Zoom in">+</button><b id="touch-zoom-label"></b><button id="touch-review">REVIEW</button><button id="touch-reload">RELOAD<small id="touch-ammo"></small></button></div></div>
  <button id="fire-button" class="fire-action hidden">FIRE <small>CLICK / F</small></button><div id="toast" role="status"></div><div id="speed" class="hidden"></div>
  <div id="menu" class="menu" data-screen="home">
    <section class="intro screen-home"><div class="eyebrow"><span class="live-dot"></span> THE LONG GAME</div><h1>Read the wind. <br>Find your mark.</h1><nav class="main-menu" aria-label="Main menu"><button id="open-campaign"><b>CAMPAIGN</b><span id="campaign-note">Ferry Nine · Mission 1</span></button><button id="open-training"><b>TRAINING</b><span id="training-note">Any range, any wind, your own pace</span></button><button id="open-settings"><b>SETTINGS</b><span>Rifles, graphics, sound, realism, DLC</span></button></nav></section>
    <section class="page panel screen-campaign"><div class="page-head"><button class="back" data-back>‹ MAIN MENU</button><h2>Campaign</h2></div><div class="eyebrow">FERRY NINE</div><h3>01 · Dead Air</h3><p>The gondola from the harbor to the upper station: three minutes, seven patrols, and Captain Sorn at the top with the radio case that can trace your brother's voice.</p><p id="campaign-status" class="note"></p><button id="campaign-start" class="primary">START MISSION <span>↗</span></button><p class="note">The other nine missions are not built yet. You are issued a 14.5-inch AR-15 with 77 gr Sierra MatchKing at 2,550 fps and a Trijicon Credo 1-8×.</p></section>
    <section class="intro screen-training"><div class="page-head"><button class="back" data-back>‹ MAIN MENU</button><h1 id="training-title">${ACTIVE_MAP.name}</h1></div><p class="intro-text">${ACTIVE_MAP.description}</p><div class="range-facts"><div><strong>${mapRange(ACTIVE_MAP)}</strong><span>YARDS OF OPEN COUNTRY</span></div><div><strong id="loadout-summary">.308 / 168 gr</strong><span id="rifle-label">LR-01 RANGE BOLT</span></div></div><label class="map-picker">CHOOSE YOUR RANGE<select id="map-select" aria-label="Choose range">${MAPS.map(m=>`<option value="${m.id}" ${m.id===ACTIVE_MAP.id?'selected':''}>${m.name} · ${m.plates.length} targets · ${m.plates.at(-1)!.yards.toLocaleString()} yd</option>`).join('')}</select><small>Changing ranges starts a fresh session.</small></label><div class="mode-choice"><button id="practice" class="selected">FREE PRACTICE</button><button id="challenge">PLATE CHALLENGE</button></div><button id="equipment-button" class="equipment-launch">RIFLE / CARTRIDGE / RETICLE <span>CONFIGURE ↗</span></button><button id="begin" class="primary" disabled>INITIALIZING BALLISTICS <span>↗</span></button><button id="restart" class="text-button hidden">RESTART SESSION</button><p id="engine-state" class="engine-state">Loading the WebAssembly solver…</p></section>
    <section class="menu-settings panel screen-training"><div class="eyebrow">RANGE CONDITIONS <span>EDIT BETWEEN SHOTS</span></div><fieldset id="conditions"><label>Wind<select id="wind-mode"><option value="unknown">Unknown · read the flags</option><option value="set">Your average · changes and gusts</option><option value="steady">Steady and known · practice</option></select></label><div id="wind-known"><label>Wind speed <span>mph</span><input id="wind-speed" type="range" min="0" max="20" step=".5"><output id="wind-output"></output></label><label>Wind travels<select id="wind-direction"><option value="90">Left → right</option><option value="270">Right → left</option><option value="180">Toward shooter (headwind)</option><option value="0">Downrange (tailwind)</option><option value="45">Downrange + right</option><option value="225">Uprange + left</option></select></label></div><label id="wind-variation-row">Changes and gusts <span>%</span><input id="wind-variation" type="range" min="0" max="50" step="5"><output id="variation-output"></output></label><div class="condition-grid"><label>Temperature °C<input id="temperature" type="number" min="-10" max="40" step="1"></label><label>Station hPa<input id="pressure" type="number" min="800" max="1050" step=".25"></label><label>Humidity %<input id="humidity" type="number" min="0" max="100" step="5"></label></div></fieldset><button id="training-settings" class="text-button">REALISM, GRAPHICS AND SOUND ›</button><p id="solver-credit" class="solver-credit">G7 POINT-MASS SOLVER · JS-BALLISTICS<br>100 YD ZERO · 1.5 IN SIGHT HEIGHT</p></section>
    <section class="page panel screen-settings"><div class="page-head"><button class="back" data-back>‹ BACK</button><h2>Settings</h2></div>
      <div class="tabs" role="tablist" aria-label="Settings">${TABS.map(t=>`<button role="tab" id="tab-${t}" data-tab="${t}" aria-controls="settings-${t}">${t.toUpperCase()}</button>`).join('')}</div>
      <div id="settings-rifles" role="tabpanel" aria-labelledby="tab-rifles"><p class="now"><strong id="settings-rifle"></strong><span id="settings-load"></span></p><button id="settings-equipment" class="equipment-launch">RIFLE / CARTRIDGE / RETICLE <span>CONFIGURE ↗</span></button><p class="note">Add your own rifle there: choose “My own rifle”, enter your load, and use a BC or the bullet's own drag curve. Setups are saved on this device.</p></div>
      <div id="settings-graphics" role="tabpanel" aria-labelledby="tab-graphics"><label>Picture quality<select id="quality"><option value="auto">Automatic · keeps the picture smooth</option><option value="low">Low · fastest</option><option value="medium">Medium</option><option value="high">High · sharpest</option></select></label><label>Shadows<select id="shadows"><option value="auto">Automatic</option><option value="off">Off · fastest</option><option value="low">Low</option><option value="high">High</option></select></label><div class="toggles"><label><input id="showSpeed" type="checkbox"> Show speed</label></div><p class="note">Low, Medium and High stay as you set them, also when the game slows down. Show speed puts pictures per second on screen while you play.</p></div>
      <div id="settings-sound" role="tabpanel" aria-labelledby="tab-sound"><label>Volume<input id="volume" type="range" min="0" max="100" step="5"><output id="volume-output"></output></label><div class="toggles"><label><input id="mute" type="checkbox"> Mute audio</label></div></div>
      <div id="settings-realism" role="tabpanel" aria-labelledby="tab-realism"><div class="toggles"><label><input id="sway" type="checkbox"> Breathing sway</label><label><input id="spread" type="checkbox"> Shot spread</label><label><input id="eyebox" type="checkbox"> Eye position</label><label><input id="guidance-toggle" type="checkbox"> Calculated guidance</label><label><input id="tracer" type="checkbox"> Visual tracer</label><label><input id="vapor" type="checkbox"> Vapor trail</label></div>
        <h3>BALLISTIC EFFECTS</h3><fieldset id="physics"><div class="toggles physics-toggles"><label><input id="spinDrift" type="checkbox"> Spin drift</label><label><input id="aerodynamicJump" type="checkbox"> Aerodynamic jump</label><label><input id="coriolis" type="checkbox"> Earth rotation</label><label><input id="steppedBc" type="checkbox"> BC by speed</label></div><div class="condition-grid"><label>Latitude °N<input id="latitudeDeg" type="number" min="-90" max="90" step="1"></label><label>Range bearing °<input id="bearingDeg" type="number" min="0" max="359" step="1"></label><label>Powder fps / °C<input id="powderFpsPerC" type="number" min="0" max="10" step=".1"></label></div><p id="physics-note" class="physics-note"></p></fieldset><h3>SHOT SPREAD</h3><div id="spread-settings"><div class="condition-grid"><label>Velocity SD fps<input id="velocitySdFps" type="number" min="0" max="60" step="1"></label><label>5-shot group MOA<input id="groupMoa" type="number" min="0" max="5" step=".05"></label><label>Wobble mil<input id="wobbleMil" type="number" min="0" max=".5" step=".01"></label></div><p class="physics-note">Shot spread covers velocity and rifle precision. Wobble follows the sway switch and is five times smaller while you hold steady.</p></div></div>
      <div id="settings-controls" role="tabpanel" aria-labelledby="tab-controls"><div class="touch-help"><p>Drag on the range: aim · Pinch or + / −: zoom<br>Hold STEADY with one thumb, tap FIRE with the other<br>Elevation turret: drag right to dial up, left to dial down · Windage turret: drag up for right, down for left · 0.1 mil a click<br>PARALLAX − / +: sharpen the picture at your distance<br>‹ › choose the plate shown on the card<br>− / + on the card: your wind call · Tap METER to use its reading</p></div><div class="key-help"><p>Mouse / drag to aim · Click or F to fire<br>Space / right click: scope · Wheel: 5–25×<br>Q / E: parallax closer / farther<br>Shift: steady · Arrow keys: 0.1 mil turrets<br>1–9: select plate · [ / ]: previous / next<br>Z: zero turrets<br>N / M: wind call left / right · B: call the meter<br>R: reload · V: shot review · , / . : other shots · P: replay<br>H: hide cards<br>C: rifle / cartridge / reticle<br>Escape: pause & release mouse<br>In scope, fine aim with I / J / K / L.</p></div></div>
      <div id="settings-dlc" role="tabpanel" aria-labelledby="tab-dlc"><h3>CAMPAIGNS</h3><p id="dlc-list">No campaigns to download yet.</p><p class="note">Campaigns you can download will be listed here, with their size. You will be able to delete their files from this device here too.</p></div>
    </section>
  </div><div id="mission" class="hidden"></div><div id="error" class="hidden" role="alert"></div>`;

function createAdapter(profile:BallisticProfile){
  const {spinDrift,aerodynamicJump,coriolis,steppedBc,latitudeDeg,bearingDeg,powderFpsPerC}=prefs.physics;
  const effects:Effects={spinDrift,aerodynamicJump,coriolis,steppedBc,powderTemperature:powderFpsPerC>0};
  return new BallisticsAdapter(profile,{effects,site:{latitudeDeg,bearingDeg},projectile:projectileFor(profile),powderFpsPerC});
}
let adapter=createAdapter(loadout.profile),physicsVersion=0;
const audio=new RangeAudio();audio.mute(prefs.muted);audio.setVolume(prefs.volume/100);
let scene:RangeScene;
let started=false,paused=true,mode:'practice'|'challenge'='practice',scoped=false,selected=0;
let aim:Aim=sightAt(PLATES[0]),ammo=rifle().capacity,shots=0,hits=0,misses=0,hitPlates=new Set<number>();
let clock=0,lastFrame=performance.now(),lastFire=-99,reloadStart=-99,boltPlayed=true,solving=false,review=false,cards=true;
let flights:{flight:Flight;record:ShotRecord;selected:number;conditions:Conditions;path:Sample[];/** This hit completed the challenge. */cleared?:boolean}[]=[];
type Flown={record:ShotRecord;path:Sample[];impact:Impact;parts?:Breakdown};
/** Every shot of the session, as inputs; `reviewed` is the one in the review panel, flown again when needed. */
let records:ShotRecord[]=[],reviewed:Flown|undefined,lastShot:Flown|undefined;
let replay:{flight:Flight;record:ShotRecord;wasScoped:boolean}|undefined;
const seedParameter=Number(new URLSearchParams(location.search).get('seed')||NaN);
const newSeed=()=>Number.isInteger(seedParameter)?seedParameter:crypto.getRandomValues(new Uint32Array(1))[0];
let seed=newSeed(),wobbleScale=1,odds:number|undefined;
let perMph:number|undefined;
/** The shooter's wind call: mph across the range, right positive. */
let call=0,/** The part along the range, tail positive, as last read from the meter. */callAlong=0,callTimer=0,meterDrawn=0;
let field=createWind();
/** The average wind that really blows. */
function trueWind(){
  if(prefs.windMode!=='unknown')return {mph:prefs.conditions.windMph,deg:prefs.conditions.windDeg};
  return surpriseWind(seed);
}
function createWind(){const {mph,deg}=trueWind();return new WindField(seed,mph,deg,prefs.windMode==='steady'?0:prefs.windVariation/100);}
const meter=()=>field.reading(0,clock);
function callMeter(){const w=meter();callAlong=Math.round(w.down*2)/2;return Math.round(w.right*2)/2;}
call=callMeter();
/** Starts a new wind, called at first as the meter shows it. */
function renewWind(){field=createWind();call=callMeter();}
const actualConditions=():Conditions=>{const {mph,deg}=trueWind();return {...prefs.conditions,windMph:mph,windDeg:deg};};
const calledWind=()=>windConditions({right:call,down:callAlong});
/** What the range card works with: the truth in steady wind, otherwise the shooter's call. */
const cardConditions=():Conditions=>prefs.windMode==='steady'?{...prefs.conditions}:{...prefs.conditions,...calledWind()};
const across=(mph:number)=>`${Math.abs(mph).toFixed(1)} mph ${mph<0?'←':mph>0?'→':''}`;
function setCall(value:number){
  if(prefs.windMode==='steady')return;
  call=clamp(Math.round(value*2)/2,-30,30);odds=undefined;updateHUD();
  // Holding the button changes the call many times; the card follows when it settles.
  clearTimeout(callTimer);callTimer=window.setTimeout(()=>void recalculate(),120);
}
function drawMeter(){
  if(prefs.windMode==='steady'||clock-meterDrawn<.25&&clock>=meterDrawn)return;
  meterDrawn=clock;const w=meter();
  $('wind-text').innerHTML=`METER ${windSpeed(w).toFixed(1)} mph <i style="transform:rotate(${windBearing(w).toFixed(0)}deg)">↑</i>`;
}
let solution:{elevation:number;windage:number;time:number;velocity:number}|undefined;
let guidanceVersion=0,toastTimeout=0;
const keys=new Set<string>();
function toast(message:string){$('toast').textContent=message;$('toast').classList.add('visible');clearTimeout(toastTimeout);toastTimeout=window.setTimeout(()=>$('toast').classList.remove('visible'),3000);}
function fatal(error:unknown){console.error(error);$('error').classList.remove('hidden');$('error').textContent=`Unable to run Long Range: Steel. ${error instanceof Error?error.message:String(error)} No substitute physics is used. Reload this page to retry. If this persists, use a browser with WebGL2 and WebAssembly enabled.`;$('begin').setAttribute('disabled','');paused=true;document.exitPointerLock?.();}
// Building the range takes seconds on a phone: show the menu first.
await new Promise<void>(done=>{const go=()=>setTimeout(done);requestAnimationFrame(go);setTimeout(go,200);});
try{scene=new RangeScene($<HTMLCanvasElement>('world'),matchMedia('(pointer: coarse)').matches);scene.setDetail(prefs.quality,prefs.shadows);}catch(e){fatal(e);throw e;}
scene.setRifle(loadout.rifleId);
const equipment=new EquipmentMenu({getActive:()=>loadout,canApply:()=>adapter.ready&&!solving&&!flights.length&&clock-reloadStart>=2.2&&clock-lastFire>=cycleTime(),apply:async(next)=>{
  physicsVersion++;const nextAdapter=createAdapter(next.profile);await nextAdapter.init();
  session++;adapter=nextAdapter;loadout=copyLoadout(next);scene.setRifle(next.rifleId);ammo=rifle().capacity;aim.elevation=aim.windage=0;lastFire=reloadStart=-99;boltPlayed=true;guidanceVersion++;updateHUD();syncSettings();await recalculate();toast('Setup applied · Turrets reset · Fresh magazine');
}});
function openEquipment(){if(started&&!paused)setPause(true);equipment.open();}
function select(id:number){
  const next=clamp(id,0,PLATES.length-1);
  // In the scope the next plate cannot be found by hand at high power: the rifle is laid on it. The turrets stay as they are.
  if(scoped&&next!==selected&&!replay){const s=sightAt(PLATES[next]);aim.yaw=s.yaw;aim.pitch=s.pitch;}
  selected=next;updateHUD();void recalculate();}
function updateHUD(){
  sessionBusy(shots>0);
  const p=PLATES[selected];$('range-distance').textContent=p.yards.toLocaleString();$('plate-size').textContent=`${Math.round(p.width/.0254)} IN · ${p.shape.toUpperCase()}`;
  $('target-buttons').innerHTML=PLATES.map(t=>`<button data-target="${t.id}" class="${t.id===selected?'active':''} ${hitPlates.has(t.id)?'hit':''}" title="${t.yards} yards, ${Math.round(t.width/.0254)} inch ${t.shape}">${t.yards}<i>${hitPlates.has(t.id)?'✓':'·'}</i></button>`).join('');
  $('elevation').innerHTML=`${signed(aim.elevation)} <small>MIL</small>`;{const t=turret(aim.elevation);$('turn').textContent=t.turn>0?`TURN ${t.turn+1} · ${t.reading.toFixed(1)}`:aim.elevation<=ZERO_STOP?'ZERO STOP':'TURN 1';}$('focus-label').textContent=focusText();placeKnobs();
  $('windage').innerHTML=`${signed(aim.windage)} <small>MIL</small>`;
  $('zoom-label').textContent=$('touch-zoom-label').textContent=`${prefs.zoom}×`;$('zoom-fill').style.width=`${(prefs.zoom-5)/20*100}%`;
  $('shots').textContent=String(shots);$('hits').textContent=String(hits);$('misses').textContent=String(misses);
  $('challenge-progress').textContent=`${hitPlates.size} / ${PLATES.length} PLATES${hitPlates.size===PLATES.length?' · RANGE CLEARED':''}`;
  $('mode-label').textContent=mode==='challenge'?'PLATE CHALLENGE':'FREE PRACTICE';
  $('ammo-count').textContent=String(ammo).padStart(2,'0');$('touch-ammo').textContent=`${ammo} / ${rifle().capacity}`;$('rounds').textContent='● '.repeat(ammo)+'○ '.repeat(rifle().capacity-ammo);
  $('ammo-meta').textContent=`/ ${String(rifle().capacity).padStart(2,'0')}\n${loadout.profile.name.split(' · ')[0]}`;
  $('loadout-summary').textContent=loadout.profile.name;$('rifle-label').textContent=$('settings-rifle').textContent=rifleName(loadout);$('settings-load').textContent=loadout.profile.name;
  $('reticle-label').textContent=RETICLES.find(r=>r.id===loadout.reticle)!.name;
  $('solver-credit').textContent=`${loadout.profile.dragModel==='custom'?'OWN DRAG CURVE':`${loadout.profile.dragModel} · BC ${loadout.profile.bc}`} · ${loadout.profile.fps.toFixed(0)} FT/S\n${loadout.profile.zeroYards} YD ZERO · ${loadout.profile.sightInches} IN SIGHT HEIGHT`;
  const c=prefs.conditions,steady=prefs.windMode==='steady';$('wind-call').classList.toggle('hidden',steady);$('guide-mph').classList.toggle('hidden',steady);document.body.classList.toggle('reading-wind',!steady);$('call-text').textContent=touch.enabled?across(call).replace(' mph',''):across(call);$('call-along').textContent=callAlong?`${Math.abs(callAlong)} ${callAlong<0?'HEAD':'TAIL'}`:'';$('wind-text').toggleAttribute('disabled',steady);
  if(!steady){meterDrawn=-9;drawMeter();}else $('wind-text').textContent=`${c.windMph.toFixed(1)} mph ${c.windDeg===90?'→':c.windDeg===270?'←':c.windDeg===180?'HEAD':c.windDeg===0?'TAIL':c.windDeg===45?'↗':'↙'}`;
  $('atmo-text').textContent=`${c.tempC}°C · ${Math.round(c.pressureHpa)} hPa`;
  $('guidance').classList.toggle('hidden',!prefs.guidance);
}
async function recalculate(){
  if(!adapter.ready)return;const version=++guidanceVersion;solution=undefined;odds=perMph=undefined;$('guide-odds').textContent=$('guide-mph').textContent=$('guide-time').textContent='';$('guide-e').textContent='…';$('guide-w').textContent='…';
  try{const result=await adapter.guidance(cardConditions(),PLATES[selected]);if(version!==guidanceVersion)return;solution=result;
    $('guide-e').textContent=`${Math.abs(result.elevation).toFixed(2)} ${result.elevation<0?'D':'U'}`;$('guide-w').textContent=`${Math.abs(result.windage).toFixed(2)} ${result.windage<0?'L':'R'}`;
    $('guide-time').textContent=`${result.elevation<ZERO_STOP?'BELOW ZERO STOP: HOLD LOW':'MIL'} · ${result.time.toFixed(2)} s TOF · ${Math.round(result.velocity)} m/s`;
    await updateOdds(version);
  }catch(e){if(version===guidanceVersion){solution=undefined;$('guide-e').textContent='—';$('guide-w').textContent='—';$('guide-time').textContent='No solution at this distance for this profile.';toast(`Guidance unavailable: ${(e as Error).message}`);}}
}
async function updateOdds(version=guidanceVersion){
  try{await workOutOdds(version);}catch(e){console.error(e);if(version===guidanceVersion)$('guide-odds').textContent='';}
}
async function workOutOdds(version:number){
  if(!solution)return;
  const card=cardConditions(),plate=PLATES[selected],chance=await adapter.odds(card,plate,solution,shotSpread(),prefs.sway?prefs.spreadSize.wobbleMil*STEADY:0);
  if(version!==guidanceVersion)return;
  if(prefs.windMode!=='steady'){
    // What misjudging the wind by 1 mph does at this plate.
    const aimed={...sightAt(plate),elevation:solution.elevation,windage:solution.windage},reach=Math.hypot(plate.x,plate.z)*1.1+2;
    const wind=(right:number)=>({...card,...windConditions({right,down:callAlong})});
    const [a,b]=[atZ(await adapter.trajectory(wind(call-.5),aimed,reach),plate.z),atZ(await adapter.trajectory(wind(call+.5),aimed,reach),plate.z)];
    if(version!==guidanceVersion)return;
    if(a&&b){const mil=Math.abs(b.x-a.x)*Math.cos(sightAt(plate).yaw)/Math.hypot(plate.x,plate.z)*1000;perMph=mil;$('guide-mph').textContent=`${touch.enabled?'1 MPH':'1 MPH WRONG'} = ${mil.toFixed(2)} MIL · ${(mil*Math.hypot(plate.x,plate.z)/25.4).toFixed(0)} IN`;}
  }
  odds=chance;const percent=`${chance>.995?'>99':chance<.01?'<1':Math.round(chance*100)}%`;
  $('guide-odds').textContent=prefs.windMode==='steady'?`HIT CHANCE ${percent} · STEADY`:touch.enabled?`${percent} HIT IF CALL RIGHT`:`HIT CHANCE ${percent} IF CALL IS RIGHT`;
}
const shotSpread=():Spread=>prefs.spread?prefs.spreadSize:{...prefs.spreadSize,velocitySdFps:0,groupMoa:0};
/** The turrets a phone shows, seen from behind the rifle. Elevation stands on the scope picture, windage to its right. */
function drawKnobs(){drawKnob($<HTMLCanvasElement>('knob-e'),aim.elevation,false);drawKnob($<HTMLCanvasElement>('knob-w'),aim.windage,true);}
function placeKnobs(){
  const w=innerWidth,h=innerHeight,r=eyepieceRadius(),top=h/2-r,e=$('knob-e'),side=$('knob-w'),tall=h>w;
  const kw=tall?Math.min(128,w*.31):118,kh=tall?62:58;
  // Elevation: always centred over the reticle's upright line, standing on the top of the picture. Where a card comes
  // lower than that it stands up to 40 px into the picture's rim instead; on a short phone, where even that is not
  // enough, it gets narrower and covers only the card's empty right edge.
  let ey=top+12-kh,ew=kw;
  if(tall){const b=document.querySelector<HTMLElement>('.range-card')!.getBoundingClientRect();if(b.height&&b.bottom+4>ey&&b.right>w/2-kw/2){ey=Math.min(b.bottom+4,top+40-kh);if(b.bottom+4>ey)ew=clamp(2*(w/2-b.right+28),84,kw);}}
  // Windage: on its side at the right of the scope, level with the reticle's cross line; where the picture reaches the screen's edge, on the picture's edge.
  const put=(el:HTMLElement,x:number,y:number,wide:number,high:number)=>{el.style.width=wide+'px';el.style.height=high+'px';el.style.left=Math.round(clamp(x,2,w-wide-2))+'px';el.style.top=Math.round(Math.max(2,y))+'px';};
  put(e,w/2-ew/2,ey,ew,kh);put(side,w/2+r+6,h/2-kw/2,kh,kw);
  drawKnobs();
}
// The cards change size with what they show, and the turrets appear with the session: place them again each time.
{const watch=new ResizeObserver(()=>placeKnobs());for(const q of ['.range-card','.scope-settings','#knob-e'])watch.observe(document.querySelector(q)!);}
bindKnob($('knob-e'),d=>dial(d*.1,0));bindKnob($('knob-w'),d=>dial(0,d*.1),true);
function dial(e:number,w:number){
  if(paused)return;
  const before=aim.elevation,side=aim.windage;
  aim.elevation=Math.round(clamp(before+e,ZERO_STOP,100)*10)/10;aim.windage=Math.round(clamp(side+w,-30,30)*10)/10;
  if(e<0&&aim.elevation===before)toast('Zero stop · the elevation turret goes no lower');
  else if(aim.elevation!==before||aim.windage!==side)audio.click(Math.max(0,turret(before).turn)!==Math.max(0,turret(aim.elevation).turn));
  updateHUD();
}
const focusText=()=>prefs.focus>=FOCUS_LIMITS[1]?'∞':String(Math.round(prefs.focus/(prefs.focus<200?5:10))*(prefs.focus<200?5:10));
/** The parallax knob. Its scale is crowded at long distance, as on a real scope. */
function setFocus(yards:number){prefs.focus=clamp(yards,...FOCUS_LIMITS);$('focus-label').textContent=focusText();save();}
/** One step of the knob is 100 yards, from 100 up to infinity. */
const turnFocus=(steps:number)=>setFocus(clamp((steps>0?Math.floor(prefs.focus/100+1e-9):Math.ceil(prefs.focus/100-1e-9))*100+steps*100,100,FOCUS_LIMITS[1]));
const steadying=()=>keys.has('ShiftLeft')||keys.has('ShiftRight');
function currentHold(){
  if(!prefs.sway)return {yaw:0,pitch:0};
  const w=wobble(seed,clock),size=prefs.spreadSize.wobbleMil/1000*wobbleScale;return {yaw:w.yaw*size,pitch:w.pitch*size};
}
function viewAim():Aim {
  if(replay)return heldAim(replay.record);
  const hold=currentHold();return {...aim,yaw:aim.yaw+hold.yaw,pitch:aim.pitch+hold.pitch};
}
/** Only steel answers; a miss is over when it lands. */
const returnDelay=(impact:Impact,tempC:number)=>impact.kind==='steel'?soundDelay(impact.point,tempC):0;
/** Counts restarts and new setups. Anything still being worked out for an earlier one is dropped. */
let session=0;
/** Until this time the last result stays on the screen. */
let statusUntil=0;
async function fire(){
  if(replay){endReplay();return;}
  if(paused||solving||!adapter.ready||clock-lastFire<cycleTime()||clock-reloadStart<2.2)return;
  if(!ammo){toast(touch.enabled?'Magazine empty · Tap RELOAD':'Magazine empty · Press R to reload');return;}
  solving=true;statusUntil=0;const mine=session,conditions=actualConditions(),number=shots+1,judged=prefs.windMode!=='steady';
  const record:ShotRecord={number,adapter,conditions,...(judged?{wind:{field,at:clock},called:calledWind()}:{}),aim:{...aim},hold:currentHold(),draw:prefs.spread?drawShot(seed,number,prefs.spreadSize):NO_DRAW,selected,loadout:copyLoadout(loadout)};
  try {
    const path=await flyShot(record);if(paused||mine!==session)return;
    const impact=collide(path);lastFire=clock;boltPlayed=false;ammo--;shots++;audio.fire();if(prefs.eyebox)head.recoil(rifle().recoil);
    flights.push({record,flight:new Flight(path,impact,returnDelay(impact,conditions.tempC)),selected:record.selected,conditions,path});
    records.push(record);if(records.length>500)records.shift();
    lastShot=reviewed={record,path,impact};lockConditions(true);updateHUD();
    $('shot-status').textContent='IN FLIGHT';if(review)showReview();
  }catch(e){console.error(e);toast(`That shot could not be computed: ${(e as Error).message}`);}finally{if(mine===session)solving=false;}
}
function reload(){if(paused||replay||clock-reloadStart<2.2||clock-lastFire<cycleTime()||ammo===rifle().capacity)return;reloadStart=clock;audio.reload();toast(`Reloading · ${rifle().capacity} round magazine`);}
function setPause(value:boolean){
  endReplay();paused=value;keys.clear();dragging=false;touch.release();$('touch-controls').classList.toggle('hidden',value||!started);$('menu').classList.toggle('hidden',!value);$('play-hud').classList.toggle('hidden',!started);$('play-hud').inert=value;document.body.classList.toggle('paused',value);$('fire-button').classList.toggle('hidden',value||!started);placeKnobs();
  if(value){document.exitPointerLock?.();void audio.pause(true);$('begin').innerHTML='RETURN TO RANGE <span>↗</span>';$('restart').classList.remove('hidden');$('training-title').innerHTML='Take a breath.<br>Make it count.';$('training-note').textContent='Your session is waiting';show('training');$('begin').focus({preventScroll:true});}
  else {void audio.start();$('world').focus();}
}
async function capture(){
  if(document.pointerLockElement)return;
  if(touch.enabled){
    // iPhones have no page full screen; the game then plays inside the browser.
    try{await document.documentElement.requestFullscreen?.({navigationUI:'hide'});}catch{/* Optional. */}
    return;
  }
  try{await $('world').requestPointerLock();}catch{toast('Drag to aim · Click or F to fire · Escape pauses');}
}
async function begin(){if(!adapter.ready)return;started=true;setPause(false);await capture();toast(touch.enabled?'Drag to aim · Hold STEADY · Tap FIRE':'Space to scope · Click or F to fire · C for equipment');}
function restart(){
  session++;  ammo=rifle().capacity;shots=hits=misses=0;hitPlates.clear();flights=[];records=[];lastShot=reviewed=undefined;seed=newSeed();wobbleScale=1;endReplay();clock=statusUntil=0;renewWind();lastFire=reloadStart=-99;boltPlayed=true;solving=false;review=false;scoped=false;document.body.classList.remove('scoped');selected=0;aim=sightAt(PLATES[0]);scene.reset();$('review').classList.add('hidden');lockConditions(false);updateHUD();void recalculate();
  if(started){setPause(false);void capture();}toast('Fresh magazine. Fresh range.');
}
function showReview(){
  $('review').classList.toggle('hidden',!review);if(!review){scene.showReview(undefined);return;}
  const flying=!!reviewed&&flights.some(f=>f.record===reviewed!.record&&!f.flight.impacted);
  if(!reviewed||flying){
    scene.showReview(undefined);$('review-title').textContent='LAST SHOT';$('review-chart').innerHTML='';
    $('review-result').textContent=flying?'IN FLIGHT':'No shot recorded';$('review-data').textContent=flying?'The result appears when the bullet lands.':'Fire a round to inspect its flight.';return;
  }
  const {impact,path,record,parts}=reviewed,p=PLATES[record.selected],plane=atZ(path,p.z);
  $('review-title').textContent=record.number===shots?'LAST SHOT':`SHOT ${record.number} OF ${shots}`;
  if(!parts)void explain(reviewed);
  const end=path.filter(q=>q.t<=impact.point.t);end.push(impact.point);scene.showReview(end);
  $('review-result').textContent=impact.kind==='steel'?`STEEL · ${impact.plate!.yards} YD`:impact.kind==='terrain'?'MISS · TERRAIN':'MISS · BEYOND RANGE';
  $('review-data').innerHTML=`<div><span>Flight to impact</span><b>${impact.point.t.toFixed(3)} s</b></div><div><span>Ring reaches position</span><b>${impact.kind==='steel'?(impact.point.t+soundDelay(impact.point,record.conditions.tempC)).toFixed(3)+' s':'—'}</b></div><div><span>At selected plate plane</span><b>${plane?`${signed((plane.x-p.x)*100)} cm R / ${signed((plane.y-p.y)*100)} cm U`:'No crossing'}</b></div><div><span>Impact distance</span><b>${(Math.hypot(impact.point.x,impact.point.z)/.9144).toFixed(1)} yd</b></div>`;
  const min=Math.min(...end.map(q=>q.y)),max=Math.max(...end.map(q=>q.y));const pts=end.filter((_,i)=>i%20===0).concat([impact.point]).map(q=>`${(q.t/impact.point.t*290+5).toFixed(1)},${(65-(q.y-min)/Math.max(.1,max-min)*56).toFixed(1)}`).join(' ');
  $('review-data').insertAdjacentHTML('beforeend',partRows(reviewed));
  $('review-chart').innerHTML=`<line x1="0" y1="66" x2="300" y2="66" stroke="#ffffff25"/><polyline points="${pts}" fill="none" stroke="#d6b481" stroke-width="1.5"/>`;
  const row=document.createElement('div'),name=document.createElement('span'),energy=document.createElement('b');name.textContent=record.loadout.profile.name;energy.textContent=`${kineticEnergyJoules(record.loadout.profile,impact.point.velocity).toFixed(0)} J`;row.append(name,energy);$('review-data').append(row);
}
const cm=(v:number,plus:string,minus:string)=>`${Math.abs(v*100).toFixed(1)} ${v<0?minus:plus}`;
/** Adds what caused the distance from the plate's centre. */
async function explain(shot:Flown){
  const parts=await breakdown(shot.record).catch(()=>undefined);
  if(!parts||shot!==reviewed||!review)return;
  shot.parts=parts;showReview();
}
function partRows(shot:Flown){
  const {parts,record}=shot;
  // Far from the chosen plate the shot was meant for something else.
  if(!parts||Math.hypot(parts.aim.x,parts.aim.y)>5)return '';
  const fps=`${record.draw.fps>=0?'+':'−'}${Math.abs(record.draw.fps).toFixed(0)} fps`;
  return ([['Your aim and dial',parts.aim],...(record.called?[['Wind misjudged',parts.wind] as const]:[]),['Unsteady hold',parts.hold],['Rifle and ammunition',parts.rifle],[`Velocity ${fps}`,parts.velocity]] as const)
    .map(([name,o])=>`<div><span>${name}</span><b>${cm(o.x,'R','L')} / ${cm(o.y,'U','D')} cm</b></div>`).join('');
}
async function browse(step:number){
  if(!reviewed||replay)return;
  const next=records[clamp(records.indexOf(reviewed.record)+step,0,records.length-1)];
  if(next===reviewed.record)return;
  const before=reviewed,path=await flyShot(next).catch(()=>undefined);if(!path||reviewed!==before)return;
  reviewed={record:next,path,impact:collide(path)};if(review)showReview();
}
/** Plays the reviewed shot again at half speed, through the scope as it was held. It is not scored. */
function startReplay(){
  if(!reviewed||replay||paused||solving||flights.length||clock-reloadStart<2.2)return;
  const {record,path,impact}=reviewed;
  replay={record,flight:new Flight(path,impact,returnDelay(impact,record.conditions.tempC)),wasScoped:scoped};
  setScoped(true);document.body.classList.add('replaying');audio.fire();toast(`Replay · shot ${record.number} · half speed`);
}
function endReplay(){
  if(!replay)return;
  const {wasScoped}=replay;replay=undefined;setScoped(wasScoped);document.body.classList.remove('replaying');
}
/** Conditions and effects stay fixed while a bullet flies. */
function lockConditions(on:boolean){for(const id of ['conditions','physics'])$(id).toggleAttribute('disabled',on);}
function setScoped(value:boolean){scoped=value;document.body.classList.toggle('scoped',scoped);}
function scope(){if(replay){endReplay();return;}scoped=!scoped;document.body.classList.toggle('scoped',scoped);}
function applyConditions(){
  if(flights.length){toast('Conditions stay fixed until every shot has finished.');syncSettings();return;}
  const fields=[['temperature',-10,40],['pressure',800,1050],['humidity',0,100]] as const;
  for(const [id,min,max] of fields){const el=$<HTMLInputElement>(id);if(el.value===''||!Number.isFinite(el.valueAsNumber)){syncSettings();return;}el.value=String(clamp(el.valueAsNumber,min,max));}
  const windWas=[prefs.windMode,prefs.windVariation,prefs.conditions.windMph,prefs.conditions.windDeg].join();
  prefs.conditions={windMph:+$<HTMLInputElement>('wind-speed').value,windDeg:+$<HTMLSelectElement>('wind-direction').value,tempC:+$<HTMLInputElement>('temperature').value,pressureHpa:+$<HTMLInputElement>('pressure').value,humidity:+$<HTMLInputElement>('humidity').value/100};prefs.windMode=$<HTMLSelectElement>('wind-mode').value as WindMode;prefs.windVariation=+$<HTMLInputElement>('wind-variation').value;if([prefs.windMode,prefs.windVariation,prefs.conditions.windMph,prefs.conditions.windDeg].join()!==windWas)renewWind();save();syncSettings();updateHUD();void recalculate();
}
async function applyPhysics(){
  if(flights.length||solving||!adapter.ready){toast('Conditions stay fixed until every shot has finished.');syncSettings();return;}
  for(const k of PHYSICS_SWITCHES)prefs.physics[k]=$<HTMLInputElement>(k).checked;
  for(const [k,min,max] of PHYSICS_NUMBERS){const n=$<HTMLInputElement>(k).valueAsNumber;if(Number.isFinite(n))prefs.physics[k]=clamp(n,min,max);}
  save();syncSettings();
  const version=++physicsVersion,next=createAdapter(loadout.profile);
  // The rifle is sighted in again: its lateral zero depends on spin drift.
  try{await next.init();}catch(e){fatal(e);return;}
  if(version!==physicsVersion)return;
  adapter=next;await recalculate();
}
function physicsNote(){
  const data=projectileFor(loadout.profile);
  if(!data)return 'No length or twist data for this bullet: spin drift, jump and BC by speed have no effect.';
  return `${data.lengthInches.toFixed(2)} in bullet (estimated) · 1:${data.twistInches} right-hand twist`+(data.bcByMach?'':' · your own BC is used at every speed');
}
function syncSettings(){$<HTMLSelectElement>('wind-mode').value=prefs.windMode;$('wind-known').classList.toggle('hidden',prefs.windMode==='unknown');$('wind-variation-row').classList.toggle('hidden',prefs.windMode==='steady');$<HTMLInputElement>('wind-variation').value=String(prefs.windVariation);$('variation-output').textContent=`${prefs.windVariation}%`;$<HTMLInputElement>('spread').checked=prefs.spread;for(const [k] of SPREAD_NUMBERS)$<HTMLInputElement>(k).value=String(prefs.spreadSize[k]);for(const k of PHYSICS_SWITCHES)$<HTMLInputElement>(k).checked=prefs.physics[k];for(const [k] of PHYSICS_NUMBERS)$<HTMLInputElement>(k).value=String(prefs.physics[k]);$('physics-note').textContent=physicsNote();const c=prefs.conditions;$<HTMLInputElement>('wind-speed').value=String(c.windMph);$('wind-output').textContent=`${c.windMph.toFixed(1)} mph`;$<HTMLSelectElement>('wind-direction').value=String(c.windDeg);$<HTMLInputElement>('temperature').value=String(c.tempC);$<HTMLInputElement>('pressure').value=String(c.pressureHpa);$<HTMLInputElement>('humidity').value=String(Math.round(c.humidity*100));$<HTMLInputElement>('sway').checked=prefs.sway;$<HTMLInputElement>('guidance-toggle').checked=prefs.guidance;$<HTMLInputElement>('mute').checked=prefs.muted;$<HTMLInputElement>('tracer').checked=prefs.tracer;$<HTMLInputElement>('vapor').checked=prefs.vapor;$<HTMLInputElement>('eyebox').checked=prefs.eyebox;$<HTMLInputElement>('showSpeed').checked=prefs.showSpeed;$<HTMLInputElement>('volume').value=String(prefs.volume);$('volume-output').textContent=`${prefs.volume}%`;$<HTMLSelectElement>('quality').value=prefs.quality;$<HTMLSelectElement>('shadows').value=prefs.shadows;}

type Screen='home'|'campaign'|'training'|'settings';
/** Changing the range reloads the page; the screen comes back through the tab's own storage. */
const SCREEN_KEY='long-range-steel-screen';
let screenName:Screen='home',settingsFrom:Screen='home';
/** Escape and Android's Back go one screen back, except from the main menu and from a paused session. */
const canGoBack=()=>screenName!=='home'&&!(screenName==='training'&&started);
function show(name:Screen){
  if(name==='settings'&&screenName!=='settings')settingsFrom=screenName;
  screenName=name;$('menu').dataset.screen=name;$('menu').toggleAttribute('data-back',canGoBack());$('menu').scrollTop=0;
  if(name==='home')dispatchEvent(new Event('appupdate')); // A waiting update may install now.
}
/** For screens the player opens, so that the keyboard follows. */
function open(name:Screen,focus:string){show(name);document.querySelector<HTMLElement>(focus)?.focus({preventScroll:true});}
function goBack(){
  if(screenName==='settings'&&settingsFrom!=='home')open('training','#training-settings');
  else open('home',`#open-${screenName}`);
}
function showTab(name:string){
  for(const t of TABS){const on=t===name;$('settings-'+t).classList.toggle('hidden',!on);$('tab-'+t).setAttribute('aria-selected',String(on));$('tab-'+t).tabIndex=on?0:-1;}
}
$('open-campaign').onclick=()=>{campaignStatus();open('campaign','#campaign-start');};
$('open-training').onclick=()=>open('training','#begin');
/** A campaign mission has the screen; the range behind it stands still. */
let inMission=false;
const CAMPAIGN_KEY='long-range-steel-campaign';
type Progress=Record<string,{won:boolean;firstShot:number}>;
function progress():Progress{try{return JSON.parse(localStorage.getItem(CAMPAIGN_KEY)??'{}')??{};}catch{return {};}}
function campaignStatus(){const done=progress().M01;$('campaign-status').textContent=done?.won?`Completed. Best: ${done.firstShot} of 7 patrolmen with the first shot.`:'Not completed yet.';}
$('campaign-start').onclick=async()=>{
  if(inMission||!adapter.ready)return;
  inMission=true;$('menu').classList.add('hidden');document.body.classList.add('in-mission');
  const [{playMission},{MISSION_PROFILE,MISSION_CYCLE_SECONDS}]=await Promise.all([import('./mission/play'),import('./mission/rifle')]);
  // The mission issues its own rifle; the realism switches from Settings still apply to it.
  const issued=createAdapter(MISSION_PROFILE);await issued.init();
  await playMission($('mission'),`${import.meta.env.BASE_URL}campaign/dead-air/`,{
    adapter:issued,conditions:{...DEFAULT_CONDITIONS},audio,cycleTime:MISSION_CYCLE_SECONDS,wobbleMil:prefs.sway?prefs.spreadSize.wobbleMil:0,spread:prefs.spread?prefs.spreadSize:undefined,
    pixelRatio:scene.pixelRatio,shadowSize:scene.shadowSize,touch:touch.enabled,
    onResult(result){const all=progress(),old=all.M01;all.M01={won:result.won||!!old?.won,firstShot:Math.max(result.won?result.firstShot:0,old?.firstShot??0)};try{localStorage.setItem(CAMPAIGN_KEY,JSON.stringify(all));}catch{}},
    onLeave(){
      inMission=false;document.body.classList.remove('in-mission');$('menu').classList.remove('hidden');campaignStatus();open('campaign','#campaign-start');
    }
  });
};
for(const id of ['open-settings','training-settings'])$(id).onclick=()=>open('settings','[role=tab][aria-selected=true]');
document.querySelectorAll<HTMLButtonElement>('button[data-back]').forEach(b=>b.onclick=goBack);
document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b,i,all)=>{
  b.onclick=()=>showTab(b.dataset.tab!);
  b.onkeydown=e=>{const step=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(step){const next=all[(i+step+all.length)%all.length];showTab(next.dataset.tab!);next.focus();}};
});
showTab('rifles');
try{if(sessionStorage.getItem(SCREEN_KEY)==='training')show('training');sessionStorage.removeItem(SCREEN_KEY);}catch{/* Optional. */}
$('settings-equipment').onclick=openEquipment;
$('volume').oninput=()=>{prefs.volume=+$<HTMLInputElement>('volume').value;$('volume-output').textContent=`${prefs.volume}%`;audio.setVolume(prefs.volume/100);save();};
for(const id of ['quality','shadows'] as const)$(id).onchange=()=>{Object.assign(prefs,{[id]:$<HTMLSelectElement>(id).value});scene.setDetail(prefs.quality,prefs.shadows);save();};
$('begin').onclick=()=>void begin();$('restart').onclick=restart;$('menu-button').onclick=()=>{if(started)setPause(true);};
$('equipment-button').onclick=openEquipment;$('hud-equipment').onclick=openEquipment;$('fire-button').onclick=()=>void fire();
$('practice').onclick=()=>{mode='practice';$('practice').classList.add('selected');$('challenge').classList.remove('selected');updateHUD();};
$('challenge').onclick=()=>{mode='challenge';$('challenge').classList.add('selected');$('practice').classList.remove('selected');updateHUD();};
$('target-buttons').onclick=e=>{const b=(e.target as HTMLElement).closest<HTMLButtonElement>('[data-target]');if(b)select(+b.dataset.target!);};
document.querySelectorAll<HTMLButtonElement>('[data-dial]').forEach(b=>b.onclick=()=>{const d=b.dataset.dial;if(d==='f+'||d==='f-'){turnFocus(d==='f+'?1:-1);return;}dial(d==='e+'?.1:d==='e-'?-.1:0,d==='w+'?.1:d==='w-'?-.1:0);});
$('map-select').onchange=()=>{const id=$<HTMLSelectElement>('map-select').value;try{localStorage.setItem('long-range-steel-map',id);sessionStorage.setItem(SCREEN_KEY,'training');}catch{}const url=new URL(location.href);url.searchParams.set('map',id);location.assign(url.href);};
$('reset-turrets').onclick=()=>{aim.elevation=aim.windage=0;updateHUD();};
$('wind-variation').oninput=()=>$('variation-output').textContent=`${$<HTMLInputElement>('wind-variation').value}%`;
$('wind-text').onclick=()=>setCall(callMeter());$('call-left').onclick=()=>setCall(call-.5);$('call-right').onclick=()=>setCall(call+.5);
for(const id of ['wind-mode','wind-variation','wind-speed','wind-direction','temperature','pressure','humidity'])$(id).onchange=applyConditions;
for(const id of [...PHYSICS_SWITCHES,...PHYSICS_NUMBERS.map(n=>n[0])])$(id).onchange=()=>void applyPhysics();
$('wind-speed').oninput=()=>$('wind-output').textContent=`${+$<HTMLInputElement>('wind-speed').value} mph`;
for(const id of ['sway','spread'] as const)$(id).onchange=()=>{prefs[id]=$<HTMLInputElement>(id).checked;save();void updateOdds();};
for(const [k,min,max] of SPREAD_NUMBERS)$(k).onchange=()=>{const n=$<HTMLInputElement>(k).valueAsNumber;if(Number.isFinite(n))prefs.spreadSize[k]=clamp(n,min,max);save();syncSettings();void updateOdds();};
$('review-prev').onclick=()=>void browse(-1);$('review-next').onclick=()=>void browse(1);$('review-replay').onclick=startReplay;
$('guidance-toggle').onchange=()=>{prefs.guidance=$<HTMLInputElement>('guidance-toggle').checked;save();updateHUD();};$('mute').onchange=()=>{prefs.muted=$<HTMLInputElement>('mute').checked;audio.mute(prefs.muted);save();};
for(const key of ['tracer','vapor','eyebox','showSpeed'] as const)$(key).onchange=()=>{prefs[key]=$<HTMLInputElement>(key).checked;save();};
document.addEventListener('keydown',e=>{
  if(inMission)return;
  if(document.querySelector('dialog[open]'))return;
  if(e.code==='Escape'){if(started&&!paused)setPause(true);else if(canGoBack())goBack();return;}
  if((e.target as HTMLElement).matches('input,select'))return;
  if(paused)return;
  if(replay){if(!e.repeat)endReplay();e.preventDefault();return;}
  keys.add(e.code);
  if(['Space','Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
  if(e.code==='KeyN')setCall(call-.5);if(e.code==='KeyM')setCall(call+.5);
  if(e.code==='ArrowUp')dial(.1,0);if(e.code==='ArrowDown')dial(-.1,0);if(e.code==='ArrowLeft')dial(0,-.1);if(e.code==='ArrowRight')dial(0,.1);
  if(e.code==='KeyQ')turnFocus(-1);if(e.code==='KeyE')turnFocus(1);
  if(e.repeat)return;
  if(e.code==='Space')scope();if(e.code==='KeyF')void fire();if(e.code==='KeyR')reload();if(e.code==='KeyZ'){aim.elevation=aim.windage=0;updateHUD();}
  if(e.code==='KeyC')openEquipment();
  if(e.code==='BracketLeft')select(selected-1);if(e.code==='BracketRight')select(selected+1);
  if(e.code==='KeyB')setCall(callMeter());
  if(e.code==='Comma')void browse(-1);if(e.code==='Period')void browse(1);if(e.code==='KeyP')startReplay();
  if(e.code==='KeyV'){review=!review;showReview();}if(e.code==='KeyH'){cards=!cards;document.body.classList.toggle('hide-cards',!cards);}
  if(/^Digit[1-9]$/.test(e.code))select(Number(e.code.slice(-1))-1);
});
document.addEventListener('keyup',e=>keys.delete(e.code));
let hadCapture=false;
document.addEventListener('pointerlockchange',()=>{const captured=!!document.pointerLockElement;document.body.classList.toggle('captured',captured);if(hadCapture&&!captured&&started&&!paused&&!inMission)setPause(true);hadCapture=captured;});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!inMission&&started&&!paused)setPause(true);});
window.addEventListener('blur',()=>{if(started&&!paused)setPause(true);});
let dragging=false,dragDistance=0;
$('world').addEventListener('pointerdown',e=>{if(replay&&e.pointerType==='touch')endReplay();});
$('world').addEventListener('mousedown',e=>{if(paused)return;if(replay){endReplay();return;}$('world').focus();if(e.button===2){scope();return;}if(e.button===0){if(document.pointerLockElement)void fire();else{dragging=true;dragDistance=0;}}});
document.addEventListener('mouseup',e=>{if(e.button===0&&dragging&&dragDistance<4&&!paused)void fire();dragging=false;});document.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('mousemove',e=>{if(paused||replay||(!document.pointerLockElement&&!dragging))return;if(dragging)dragDistance+=Math.hypot(e.movementX,e.movementY);const sensitivity=.0011/(scoped?viewZoom():1);aim.yaw=clamp(aim.yaw+e.movementX*sensitivity,-.6,.6);aim.pitch=clamp(aim.pitch-e.movementY*sensitivity,-.15,.23);});
function setZoom(value:number){prefs.zoom=clamp(value,5,25);save();updateHUD();}
window.addEventListener('wheel',e=>{if(paused)return;e.preventDefault();setZoom(prefs.zoom+(e.deltaY<0?1:-1));},{passive:false});
window.addEventListener('resize',()=>scene.resize());
let pinchZoom=0;
const touch:TouchControls=new TouchControls($('world'),$('app'),{
  aim(dx,dy){
    if(paused||replay)return;
    // Scoped, the aim moves half as far as the finger, so a fingertip can hold a fine aim.
    const radiansPerPixel=2*Math.tan((scoped?scopeFov(viewZoom()):58*Math.PI/180)/2)/innerHeight*(scoped?.5:1);
    aim.yaw=clamp(aim.yaw+dx*radiansPerPixel,-.6,.6);aim.pitch=clamp(aim.pitch-dy*radiansPerPixel,-.15,.23);
  },
  pinch(factor){if(paused)return;if(Math.round(pinchZoom)!==prefs.zoom)pinchZoom=prefs.zoom;pinchZoom=clamp(pinchZoom*factor,5,25);if(Math.round(pinchZoom)!==prefs.zoom)setZoom(Math.round(pinchZoom));},
  fire(){void fire();},scope(){if(!paused)scope();},reload,
  steady(held){if(held&&!paused)keys.add('ShiftLeft');else keys.delete('ShiftLeft');},
  review(){if(!paused){review=!review;showReview();}},
  pause(){if(started&&!paused)setPause(true);},
  zoom(step){if(!paused)setZoom(prefs.zoom+step);},target(step){if(!paused)select(selected+step);},dial(e,w){if(!paused)dial(e,w);},call(step){if(!paused)setCall(call+step);},focus(steps){if(!paused)turnFocus(steps);}
},()=>scene.setMobile());
const optic=$<HTMLCanvasElement>('optic'),ctx=optic.getContext('2d')!;
/** Eyepiece radius in CSS pixels. Phones: as large as fits, leaving the sides free for thumbs in landscape. */
function eyepieceRadius(){
  const w=innerWidth,h=innerHeight;
  return Math.max(40,!touch.enabled?Math.min(h*.405,w*.34,w/2-215):w>h?Math.min(h*.47,w/2-175):Math.min(h*.3,w*.47));
}
/** Zoom for the camera and the reticle together, so they always agree. The field is that of a real 5-25x56 scope. */
function viewZoom(){return eyepieceZoom(prefs.zoom,2*eyepieceRadius()/innerHeight);}
let opticKey='';
function drawOptic(){
  const w=innerWidth,h=innerHeight,ratio=Math.min(devicePixelRatio,3);
  const key=[scoped,w,h,ratio,prefs.zoom,loadout.reticle,touch.enabled].join();
  if(key===opticKey)return;
  opticKey=key;placeKnobs();
  optic.width=Math.round(w*ratio);optic.height=Math.round(h*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);
  const cx=w/2,cy=h/2;
  const r=eyepieceRadius();
  ctx.clearRect(0,0,w,h);if(!scoped)return;
  ctx.fillStyle=touch.enabled?'#080d0d':'#080d0df8';ctx.beginPath();ctx.rect(0,0,w,h);ctx.arc(cx,cy,r,0,Math.PI*2,true);ctx.fill('evenodd');
  ctx.strokeStyle='#313d38';ctx.lineWidth=12;ctx.beginPath();ctx.arc(cx,cy,r+7,0,Math.PI*2);ctx.stroke();ctx.strokeStyle='#758176';ctx.lineWidth=1;ctx.beginPath();ctx.arc(cx,cy,r+14,0,Math.PI*2);ctx.stroke();
  ctx.save();ctx.beginPath();ctx.arc(cx,cy,r-1,0,Math.PI*2);ctx.clip();
  drawReticle(ctx,loadout.reticle,cx,cy,h,viewZoom());
  const vignette=ctx.createRadialGradient(cx,cy,r*.72,cx,cy,r);vignette.addColorStop(0,'transparent');vignette.addColorStop(1,'#08130b66');ctx.fillStyle=vignette;ctx.fillRect(0,0,w,h);ctx.restore();
  if(touch.enabled)return; // The turret panel already shows the magnification.
  ctx.fillStyle='#bfc6b8';ctx.font='10px monospace';ctx.textAlign='center';ctx.fillText(`${RETICLES.find(r=>r.id===loadout.reticle)!.name.toUpperCase()}  /  ${prefs.zoom}×  /  MIL FFP`,cx,cy+r+35);
}
/** The page is only touched when something changed, not at every picture. */
const shown=new Map<string,string>();
function put(id:string,html:string){if(shown.get(id)===html)return;shown.set(id,html);$(id).innerHTML=html;}
function landmarks(){
  if(scoped||paused){put('landmarks','');return;}
  scene.camera.updateMatrixWorld();
  put('landmarks',PLATES.filter(p=>!touch.enabled||p.id===selected).map(p=>{const v=scene.plates[p.id].getWorldPosition(scene.camera.position.clone());v.y+=p.height/2+1;v.project(scene.camera);if(v.z>1||Math.abs(v.x)>1||Math.abs(v.y)>1)return '';return `<div class="landmark ${p.id===selected?'selected':''}" style="--lift:${(p.id%3)*34}px;left:${((v.x*.5+.5)*100).toFixed(1)}%;top:calc(${((-v.y*.5+.5)*100).toFixed(1)}% - ${(p.id%3)*34}px)"><span>${p.id+1}</span>${p.yards} YD</div>`;}).join(''));
}
const head=new Head();let testEye:EyePosition|undefined;let lastView={yaw:0,pitch:0},speedFrames=0,speedSince=0;
let drawnAt=0;window.addEventListener('resize',()=>{drawnAt=0;});
function frame(now:number){
  requestAnimationFrame(frame);if(inMission){lastFrame=now;return;}const rawDt=(now-lastFrame)/1000;lastFrame=now;const dt=paused?0:Math.max(0,rawDt);clock+=dt;
  if(!paused){
    wobbleScale+=((steadying()?STEADY:1)-wobbleScale)*(1-Math.exp(-dt/.25));
    const nudge=dt*(scoped?.0008:.06);aim.yaw+=((keys.has('KeyL')?1:0)-(keys.has('KeyJ')?1:0))*nudge;aim.pitch+=((keys.has('KeyI')?1:0)-(keys.has('KeyK')?1:0))*nudge;aim.yaw=clamp(aim.yaw,-.6,.6);aim.pitch=clamp(aim.pitch,-.15,.23);
    if(!boltPlayed&&clock-lastFire>.55){audio.bolt();boltPlayed=true;}
    if(reloadStart>-90&&clock-reloadStart>=2.2){ammo=rifle().capacity;reloadStart=-99;updateHUD();}
    for(const s of flights){const event=s.flight.advance(dt);if(event.impact){scene.impact(s.flight.impact,clock);if(s.flight.impact.kind==='steel'){hits++;s.cleared=hitPlates.size===PLATES.length-1&&!hitPlates.has(s.flight.impact.plate!.id);hitPlates.add(s.flight.impact.plate!.id);$('shot-status').textContent='IMPACT';}else{misses++;$('shot-status').textContent='MISS';}statusUntil=clock+1.5;updateHUD();if(review)showReview();}
      if(event.sound&&s.flight.impact.kind==='steel'){audio.steel(Math.hypot(s.flight.impact.point.x,s.flight.impact.point.z));toast(`STEEL · ${s.flight.impact.plate!.yards} yards${mode==='challenge'&&s.cleared?' · ALL PLATES CLEARED':''}`);}
    }
    if(replay){
      const event=replay.flight.advance(dt/2),{impact}=replay.flight;
      if(event.impact)scene.impact(impact,clock,false);
      if(event.sound&&impact.kind==='steel')audio.steel(Math.hypot(impact.point.x,impact.point.z));
      // Hold the view a moment after the impact.
      if(replay.flight.heard&&replay.flight.elapsed>impact.point.t+.6)endReplay();
    }
    flights=flights.filter(s=>!s.flight.heard);if(!flights.length)lockConditions(false);
  }
  const age=clock-lastFire,recoil=age<.65?Math.exp(-age*7)*rifle().recoil*clamp(loadout.profile.weightGrains*loadout.profile.fps/(168*2700),.25,2):0,cycle=age>.55&&age<cycleTime()?(age-.55)/(cycleTime()-.55):0,reloading=clock-reloadStart<2.2?Math.sin((clock-reloadStart)/2.2*Math.PI):0;
  if(replay)$('shot-status').textContent=touch.enabled?'REPLAY · TAP TO STOP':'REPLAY · ANY KEY STOPS';
  else if(!flights.length&&(reloading||clock>statusUntil))$('shot-status').textContent=reloading?'RELOADING':age<cycleTime()?'CYCLING BOLT':ammo?'READY':touch.enabled?'EMPTY · RELOAD':'EMPTY · R TO RELOAD';
  put('steady-label',steadying()?'STEADY AIM':prefs.sway?'SUPPORTED · BREATHING':'SWAY DISABLED');
  // A replay happens in the wind of its own shot.
  const shown=replay?.record.wind,when=shown&&replay?shown.at+replay.flight.elapsed:clock;
  scene.updateFlags(metres=>(shown?.field??field).reading(metres,when,1.5),when);drawMeter();
  scene.updateFlights([...flights.map(s=>s.flight),...(replay?[replay.flight]:[])],prefs.tracer||!!replay,prefs.vapor);
  scene.setEyepiece(scoped?eyepieceRadius():0);
  if(!paused)scene.adaptQuality(rawDt);
  const view=viewAim();
  if(!prefs.eyebox||replay||!scoped)head.centre();
  else if(!paused){const a=wobble(seed^0x51ed,clock*.7),b=wobble(seed^0x2f1b,clock*.5);head.move(Math.min(dt,.1),{yaw:view.yaw-lastView.yaw,pitch:view.pitch-lastView.pitch},{x:a.yaw,y:a.pitch,back:b.yaw},Math.max(.25,wobbleScale));}
  lastView={yaw:view.yaw,pitch:view.pitch};
  if(prefs.showSpeed&&!paused){speedFrames++;if(now-speedSince>1000){const s=scene.stats();$('speed').textContent=`${Math.round(speedFrames*1000/(now-speedSince))} FPS · ${s.width}×${s.height} · ${Math.round(s.triangles/1000)}K TRIANGLES`;speedFrames=0;speedSince=now;}}
  $('speed').classList.toggle('hidden',!prefs.showSpeed||paused);
  // Behind the menu a few pictures a second are enough.
  if(paused&&now-drawnAt<120)return;drawnAt=now;
  scene.render(view,scoped,viewZoom(),{radius:eyepieceRadius(),zoom:prefs.zoom,eye:testEye??head.position,focus:prefs.focus*YARD},replay?0:recoil,cycle,reloading,clock,dt);drawOptic();landmarks();
}
syncSettings();updateHUD();requestAnimationFrame(frame);
adapter.init().then(async()=>{await recalculate();$('begin').removeAttribute('disabled');$('begin').innerHTML='ENTER THE RANGE <span>↗</span>';$('engine-state').textContent='SOLVER READY · PUT ON HEADPHONES FOR THE DISTANT RING';}).catch(fatal);

// Opt-in local integration-test bridge. No aiming helper is exposed in normal play.
if(new URLSearchParams(location.search).has('test'))Object.assign(window,{__steel:{
  state:()=>({map:ACTIVE_MAP.id,targetCount:PLATES.length,maxYards:PLATES.at(-1)!.yards,ready:adapter.ready,paused,scoped,zoom:prefs.zoom,aim:{...aim},ammo,shots,hits,misses,selected,hitPlates:[...hitPlates],conditions:{...prefs.conditions},physics:{...prefs.physics},loadout:copyLoadout(loadout),solution,flightCount:flights.length,review,clock,engineError:$('error').textContent,impact:lastShot?.impact,shotLoadout:lastShot?.record.loadout,draw:lastShot?.record.draw,hold:lastShot?.record.hold,seed,odds,spread:prefs.spread,spreadSize:{...prefs.spreadSize},replaying:!!replay,windMode:prefs.windMode,windVariation:prefs.windVariation,trueWind:trueWind(),call,perMph,meter:meter(),flags:scene.flagAngles,reviewed:reviewed&&{number:reviewed.record.number,impact:reviewed.impact,parts:reviewed.parts},tracer:prefs.tracer,vapor:prefs.vapor,effectCount:scene.flightEffectCount,touch:touch.enabled,steady:keys.has('ShiftLeft'),viewZoom:viewZoom(),eyepiece:eyepieceRadius(),focus:prefs.focus,eye:{...head.position},stats:scene.stats(),pixelRatio:scene.renderer.getPixelRatio(),screen:screenName,volume:audio.volume,shadowMap:scene.shadowSize}),
  fov:()=>scene.camera.fov,plate:(id:number)=>PLATES[id],setFocus,setEye:(eye?:EyePosition)=>{testEye=eye;},setAim:(v:Partial<Aim>)=>{Object.assign(aim,v);updateHUD();},sightAt:(id:number)=>sightAt(PLATES[id]),fire,
}});
showAppUpdates(document.querySelector('.main-menu')!,()=>!started&&screenName==='home');
