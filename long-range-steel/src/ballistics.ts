import { Ammo, Angular, Atmo, BCPoint, Calculator, DEFAULT_CONFIG, Distance, DragModel, DragModelMultiBC, DragTables, IntegrationMethod, Shot, UNew, Velocity, Weapon, Wind, TrajFlag, RangeError as SolverRangeError } from 'js-ballistics';
import {DEFAULT_PROFILE,copyProfile,effectiveBc,validateProfile,type BallisticProfile} from './profiles';
import {dragTable} from './drag';
import {ACTIVE_MAP} from './maps';
import {DEFAULT_OPTIONS,aerodynamicJumpMoa,millerStability,muzzleVelocityFps,type BallisticOptions} from './effects';
import {windBearing,windSpeed,windVector,type WindAlong,type WindVector} from './wind';
import {groupSigma,hitChance,type Spread} from './dispersion';

export const YARD = 0.9144, INCH = 0.0254, EYE = 1.6;
export const PRESET = DEFAULT_PROFILE;
export interface Conditions { windMph: number; windDeg: number; tempC: number; pressureHpa: number; humidity: number }
// Wind bearing describes AIR TRAVEL: 0 downrange, 90 right, 180 uprange, 270 left.
export const DEFAULT_CONDITIONS: Conditions = { windMph: 5, windDeg: 90, tempC: 15, pressureHpa: 1013.25, humidity: 0.3 };
export interface Vec { x: number; y: number; z: number }
export interface Sample extends Vec { t: number; velocity: number }
export interface Aim { yaw: number; pitch: number; elevation: number; windage: number; /** Rifle roll, clockwise positive. */ cantDeg?: number }
export interface Plate extends Vec { id: number; yards: number; width: number; height: number; shape: 'round' | 'square' }
export const PLATES: Plate[] = ACTIVE_MAP.plates;
export const sightAt = (p: Vec): Aim => ({ yaw: Math.atan2(p.x,-p.z), pitch: Math.atan2(p.y-EYE,Math.hypot(p.x,p.z)), elevation: 0, windage: 0 });
export function solverToWorld(distance: number, height: number, windage: number, yaw: number): Vec {
  return {x: distance*Math.sin(yaw)+windage*Math.cos(yaw), y:EYE+height, z:-distance*Math.cos(yaw)+windage*Math.sin(yaw)};
}
export function scopeFov(zoom: number) { return 2*Math.atan(Math.tan(58*Math.PI/360)/zoom); }
/**
 * True field of a real scope, radians: 18.7 ft at 5x and 4.92 ft at 25x at 100 yd
 * (Nightforce ATACR 5-25x56 F1), joined by a power law.
 */
export function trueField(zoom: number) { return 2*Math.atan(18.7/600*Math.pow(zoom/5,Math.log(4.92/18.7)/Math.log(5))); }
/** Zoom for scopeFov at which an eyepiece filling `fill` of the screen height shows the true field. */
export function eyepieceZoom(zoom: number, fill: number) { return Math.tan(58*Math.PI/360)*fill/Math.tan(trueField(zoom)/2); }
export function milPixels(height: number, fov: number, mil = 1) { return height*0.5*Math.tan(mil/1000)/Math.tan(fov/2); }
export function mix(a: Sample,b: Sample,f:number): Sample { return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,z:a.z+(b.z-a.z)*f,t:a.t+(b.t-a.t)*f,velocity:a.velocity+(b.velocity-a.velocity)*f}; }
export function atZ(path: Sample[], z: number): Sample | undefined {
  for(let i=1;i<path.length;i++) if(path[i-1].z>=z && path[i].z<=z) return mix(path[i-1],path[i],(z-path[i-1].z)/(path[i].z-path[i-1].z));
}
export function atTime(path: Sample[],t:number): Sample {
  let lo=0,hi=path.length-1;
  while(lo+1<hi) { const mid=(lo+hi)>>1; if(path[mid].t<t)lo=mid;else hi=mid; }
  return mix(path[lo],path[hi],Math.max(0,Math.min(1,(t-path[lo].t)/(path[hi].t-path[lo].t))));
}
/** Metres of path that share one wind. */
const LAYER = 25;
export class BallisticsAdapter {
  readonly profile: Readonly<BallisticProfile>;
  readonly options: Readonly<BallisticOptions>;
  private calc = new Calculator({method: IntegrationMethod.RK4, config:{...DEFAULT_CONFIG,stepMultiplier:0.25}});
  private zero = 0;
  /** Lateral zero in radians: a real rifle is sighted in for its own drift at the zero range. */
  private zeroAzimuth = 0;
  ready = false;

  constructor(profile: BallisticProfile = DEFAULT_PROFILE, options: Partial<BallisticOptions> = {}) {
    const errors = validateProfile(profile);
    if (errors.length) throw new Error(errors.join(' '));
    this.profile = Object.freeze(copyProfile(profile));
    this.options = structuredClone({ ...DEFAULT_OPTIONS, ...options });
  }

  private dragModel(): DragModel {
    const { effects, projectile } = this.options, own = this.profile.dragModel === 'custom';
    const common = {
      // A copy: the multi-BC builder writes into the table it is given.
      dragTable: this.profile.dragModel === 'custom' ? dragTable(this.profile.drag!) : DragTables[this.profile.dragModel].map(point => ({ ...point })),
      weight: UNew.Grain(this.profile.weightGrains),
      diameter: UNew.Inch(this.profile.diameterInches),
      length: UNew.Inch(projectile?.lengthInches ?? 0)
    };
    if (!own && effects.steppedBc && projectile?.bcByMach?.length) {
      return DragModelMultiBC({ ...common, bcPoints: projectile.bcByMach.map(p => new BCPoint({ BC: p.bc, Mach: p.mach })) });
    }
    return new DragModel({ ...common, bc: effectiveBc(this.profile) });
  }

  /** Crosswind jump at the muzzle, radians, up positive. */
  private jump(c: Conditions, wind: WindVector, yaw: number, fps: number): number {
    const { effects, projectile } = this.options;
    if (!effects.aerodynamicJump || !projectile) return 0;
    const stability = millerStability({ ...this.profile, ...projectile }, fps, c.tempC, c.pressureHpa);
    const crosswindRight = wind.right * Math.cos(yaw) - wind.down * Math.sin(yaw);
    const moa = aerodynamicJumpMoa(stability, projectile.lengthInches / this.profile.diameterInches, crosswindRight, projectile.twistInches > 0);
    return moa * Math.PI / 10800;
  }

  /** Calm-air flight times every LAYER metres, used to pick the wind each layer has when the bullet gets there. */
  private async arrivals(c: Conditions, aim: Aim, range: number, fpsOffset: number): Promise<number[]> {
    const { shot } = this.shot({ ...c, windMph: 0 }, aim, fpsOffset);
    const result = await this.calc.fire({ shot, trajectoryRange: UNew.Meter(range), trajectoryStep: UNew.Meter(LAYER), filterFlags: TrajFlag.RANGE, raiseRangeError: false });
    return result.samples.map(p => p.time);
  }

  /** @param along wind by layer, nearest first; without it the wind in `c` blows everywhere. */
  private shot(c: Conditions, aim: Aim, fpsOffset = 0, along?: WindVector[]): { shot: Shot; yaw: number } {
    const { effects, site, projectile, powderFpsPerC } = this.options;
    // The solver rolls the elevation axis with cant. The windage axis is rolled here:
    // on a rifle leaning right, right windage also points the barrel down.
    const cant = (aim.cantDeg ?? 0) * Math.PI / 180;
    const windage = aim.windage / 1000 + this.zeroAzimuth;
    const yaw = aim.yaw + windage * Math.cos(cant);
    const fps = fpsOffset + (effects.powderTemperature ? muzzleVelocityFps(this.profile.fps, c.tempC, powderFpsPerC) : this.profile.fps);
    const bearing = site.bearingDeg + yaw * 180 / Math.PI;
    const layers = along ?? [windVector(c.windMph, c.windDeg)];
    const shot = new Shot({
      ammo: new Ammo({ dm: this.dragModel(), mv: UNew.FPS(fps) }),
      weapon: new Weapon({
        sightHeight: UNew.Inch(this.profile.sightInches),
        twist: UNew.Inch(effects.spinDrift ? projectile?.twistInches ?? 0 : 0),
        zeroElevation: UNew.Radian(this.zero)
      }),
      atmo: new Atmo({ altitude: UNew.Meter(0), temperature: UNew.Celsius(c.tempC), pressure: UNew.hPa(c.pressureHpa), humidity: c.humidity }),
      winds: layers.map((w, i) => new Wind({
        velocity: UNew.MPH(windSpeed(w)), directionFrom: UNew.Degree(windBearing(w) - yaw * 180 / Math.PI),
        ...(i < layers.length - 1 ? { untilDistance: UNew.Meter((i + 1) * LAYER) } : {})
      })),
      lookAngle: UNew.Radian(aim.pitch - windage * Math.sin(cant) + this.jump(c, layers[0], yaw, fps)),
      relativeAngle: UNew.Radian(aim.elevation / 1000),
      cantAngle: UNew.Radian(cant),
      ...(effects.coriolis ? { coriolis: { latitudeDeg: site.latitudeDeg, azimuthDeg: ((bearing % 360) + 360) % 360 } } : {})
    });
    return { shot, yaw };
  }

  /** Sights the rifle in at its zero distance in calm, dry, standard air, without Earth rotation. */
  async init() {
    this.zero = this.zeroAzimuth = 0;
    const calm = { ...DEFAULT_CONDITIONS, windMph: 0, humidity: 0 };
    const straight = { yaw: 0, pitch: 0, elevation: 0, windage: 0 };
    const { shot } = this.shot(calm, straight);
    shot.latitudeDeg = undefined;
    shot.azimuthDeg = undefined;
    const distance = UNew.Yard(this.profile.zeroYards);
    this.zero = (await this.calc.setWeaponZero(shot, distance)).In(Angular.Radian);
    if (this.options.effects.spinDrift && this.options.projectile) {
      const result = await this.calc.fire({ shot, trajectoryRange: distance, trajectoryStep: distance });
      this.zeroAzimuth = -result.samples.at(-1)!.windage.In(Distance.Meter) / distance.In(Distance.Meter);
    }
    this.ready = true;
  }

  /**
   * @param fpsOffset this shot's muzzle velocity above or below the profile's.
   * @param wind replaces the even wind in `c` with one that changes along the path and during the flight.
   */
  async trajectory(c:Conditions,aim:Aim,range=Math.max(1250,ACTIVE_MAP.depth),fpsOffset=0,wind?:WindAlong):Promise<Sample[]> {
    if(!this.ready)throw new Error('Ballistics engine is not initialized. Reload to retry WebAssembly initialization.');
    if(!Object.values(c).every(Number.isFinite)||!Object.values(aim).every(Number.isFinite)||!Number.isFinite(fpsOffset))throw new Error('Invalid ballistic inputs.');
    let along:WindVector[]|undefined;
    if(wind){
      const times=await this.arrivals(c,aim,range,fpsOffset);
      // The middle of each layer. A bullet that falls short keeps its last time.
      along=Array.from({length:Math.ceil(range/LAYER)},(_,i)=>wind((i+.5)*LAYER,((times[i]??times.at(-1)!)+(times[i+1]??times.at(-1)!))/2));
    }
    const {shot,yaw}=this.shot(c,aim,fpsOffset,along);
    const result=await this.calc.fire({shot,trajectoryRange:UNew.Meter(range),trajectoryStep:UNew.Meter(.25),filterFlags:TrajFlag.RANGE,raiseRangeError:false});
    // A slow custom cartridge can terminate before the range ends. Keep its genuine partial path;
    // collision still finds the earlier ground impact. Unexpected solver failures remain errors.
    if(result.error && !(result.error instanceof SolverRangeError))throw result.error;
    const path=result.samples.map(p=>({...solverToWorld(p.distance.In(Distance.Meter),p.height.In(Distance.Meter),p.windage.In(Distance.Meter),yaw),t:p.time,velocity:p.velocity.In(Velocity.MPS)}));
    if(path.length<2 || !path.every(p=>Object.values(p).every(Number.isFinite)))throw new Error('Ballistics engine returned an invalid trajectory.');
    return path;
  }
  /**
   * Chance of a hit with the given turrets, aimed at the plate's centre, from the spread of
   * velocity, rifle and hold. Wind and range are taken as known exactly.
   * @param wobbleMil standard deviation of the hold on each axis.
   */
  async odds(c:Conditions,p:Plate,turrets:{elevation:number;windage:number},spread:Spread,wobbleMil:number):Promise<number> {
    const aim={...sightAt(p),elevation:turrets.elevation,windage:turrets.windage},range=Math.hypot(p.x,p.z);
    const at=async(z:number)=>{const q=atZ(await this.trajectory(c,aim,range*1.1+2,z*spread.velocitySdFps),p.z);return q&&{x:q.x-p.x,y:q.y-p.y};};
    const centre=await at(0);
    if(!centre)throw new Error('Unable to reach the selected target plane.');
    let slow=centre,fast=centre;
    if(spread.velocitySdFps>0){
      const [a,b]=[await at(-2),await at(2)];
      // Too slow to arrive: treat that side as far below the plate.
      slow=a??{x:centre.x,y:-1e3};fast=b??centre;
    }
    // A parabola through the impacts 2 standard deviations slow, average and fast.
    const curve=(lo:number,mid:number,hi:number,z:number)=>mid+(hi-lo)/4*z+(hi+lo-2*mid)/8*z*z;
    const sigma=Math.hypot(groupSigma(spread.groupMoa),wobbleMil/1000)*range;
    return hitChance(p,sigma/Math.cos(aim.yaw),sigma,z=>({x:curve(slow.x,centre.x,fast.x,z),y:curve(slow.y,centre.y,fast.y,z)}));
  }
  async guidance(c:Conditions,p:Plate) {
    const aim=sightAt(p),range=Math.hypot(p.x,p.z)+2;
    // On an angled lane a drifting bullet crosses the plate's plane well past the plate's own range.
    const reach=range*1.1;
    let point:Sample|undefined;
    // Iterative corrections evaluated by the SAME solver and coordinate mapping used when firing.
    for(let i=0;i<10;i++) {
      point=atZ(await this.trajectory(c,aim,reach),p.z);
      if(!point)throw new Error('Unable to reach the selected target plane.');
      aim.elevation+=(p.y-point.y)/range*1000;
      aim.windage+=(p.x-point.x)/(-p.z)*1000;
      if(Math.hypot(p.x-point.x,p.y-point.y)<.0005)break;
    }
    point=atZ(await this.trajectory(c,aim,reach),p.z);
    if(!point||Math.hypot(p.x-point.x,p.y-point.y)>.02)throw new Error('No converged solution at this distance.');
    return { elevation:aim.elevation,windage:aim.windage,time:point.t,velocity:point.velocity };
  }
}
