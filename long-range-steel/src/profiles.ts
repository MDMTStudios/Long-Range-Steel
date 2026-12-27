import {dragErrors,sectionalDensity,type DragPoint} from './drag';
/** 'custom' means the bullet's own drag curve; its BC is then its sectional density. */
export type DragModelName = 'G1' | 'G7' | 'custom';
export interface BallisticProfile {
  name:string; fps:number; diameterInches:number; weightGrains:number;
  bc:number; dragModel:DragModelName; sightInches:number; zeroYards:number;
  /** The bullet's own drag curve, used when dragModel is 'custom'. */
  drag?:DragPoint[];
  /** For spin drift and aerodynamic jump. Twist in inches per turn, left-hand negative. */
  lengthInches?:number; twistInches?:number;
}
export interface Rifle {
  id:string; name:string; description:string; capacity:number; cycleSeconds:number;
  recoil:number; color:number; barrelScale:number; style:'sport'|'chassis'|'heavy';
}
// Fictional rifle configurations: handling and appearance are game design values.
// Chambering is configurable independently; this is not a physical compatibility catalogue.
export const RIFLES:readonly Rifle[] = [
  {id:'range-bolt',name:'LR-01 Range Bolt',description:'Olive sporter · 5 rounds · balanced handling',capacity:5,cycleSeconds:1.3,recoil:1,color:0x4e5845,barrelScale:1,style:'sport'},
  {id:'precision-chassis',name:'LR-02 Precision Chassis',description:'Graphite chassis · 10 rounds · light recoil',capacity:10,cycleSeconds:1.1,recoil:.72,color:0x4a5357,barrelScale:1.08,style:'chassis'},
  {id:'heavy-magnum',name:'LR-03 Heavy Magnum',description:'Sand finish · 5 rounds · heavy barrel',capacity:5,cycleSeconds:1.6,recoil:1.25,color:0xa48c64,barrelScale:1.15,style:'heavy'},
  {id:'own',name:'My own rifle',description:'Your name and your ballistics below · 5 rounds · looks and handles like the LR-01',capacity:5,cycleSeconds:1.3,recoil:1,color:0x5b4a3a,barrelScale:1,style:'sport'}
];
export const CARTRIDGES:readonly {id:string;profile:BallisticProfile;source:string}[] = [
  {id:'308-168',profile:{name:'.308 Win · 168 gr ELD Match',fps:2700,diameterInches:.308,weightGrains:168,bc:.263,dragModel:'G7',sightInches:1.5,zeroYards:100},source:'https://www.hornady.com/ammunition/rifle/308-win-168-gr-eld-match'},
  {id:'65-140',profile:{name:'6.5 Creedmoor · 140 gr ELD Match',fps:2710,diameterInches:.264,weightGrains:140,bc:.326,dragModel:'G7',sightInches:1.5,zeroYards:100},source:'https://static.hornady.media/presscenter/docs/1410998060-2022-Standard-Ballistics-Chart.pdf#page=3'},
  {id:'300-195',profile:{name:'.300 Win Mag · 195 gr ELD Match',fps:2930,diameterInches:.308,weightGrains:195,bc:.294,dragModel:'G7',sightInches:1.5,zeroYards:100},source:'https://www.hornady.com/ammunition/rifle/300-win-mag-195-gr-eld-match'}
];
export const DEFAULT_PROFILE:BallisticProfile={...CARTRIDGES[0].profile};
export type ReticleId='mil-xt'|'mil-dot'|'fine-cross'|'vortex-ebr-7c'|'leupold-pr2'|'athlon-aprs6'|'nightforce-mil-r';
export interface ReticleSpec {id:ReticleId;name:string;description:string;variant?:string;source?:string;dimensions?:readonly [string,string][]}
export const RETICLES:readonly ReticleSpec[]=[
  {id:'mil-xt',name:'Nightforce MIL-XT',description:'0.2 mil hashes · 0.05 mil floating center · dotted hold tree',variant:'ATACR 5–25× F1 · REV 0923',source:'https://www.nightforceoptics.com/content/files/products/0923_NF_MILXT_Reticle-Sheet.pdf',dimensions:[['Center dot','0.05 mil'],['Fine line','0.030 mil'],['Hash spacing','0.2 mil'],['Tree dots','0.05 / 0.10 mil']]},
  {id:'vortex-ebr-7c',name:'Vortex EBR-7C MRAD',description:'Floating center · fine outer rulers · dotted wind tree',variant:'FFP · reticle manual M-00286-1 (2022)',source:'https://vortex-russia.ru/wp-content/uploads/2023/09/VTX_M-00286-1_WEB.pdf',dimensions:[['Center dot','0.04 mil'],['Ruler intervals','0.2 / 0.1 mil'],['Tick lengths','0.5 / 0.3 / 0.2 mil'],['Tree dots','0.06 / 0.09 mil'],['Outer post width','0.5 mil']]},
  {id:'leupold-pr2',name:'Leupold PR2-MIL',description:'Quarter-mil broken stadia · alternating dot and hash rows',variant:'Mark 5HD · FFP PR2-MIL sheet',source:'https://www.leupold.com/media/binaryanvil/reticle/FFP_PR2-MIL.pdf',dimensions:[['Center dot','0.05 mil'],['Fine line / breaks','0.03 / 0.07 mil'],['Windage intervals','0.25 mil'],['Fine rulers','0.10 mil'],['Tree dots','0.03 / 0.05 mil']]},
  {id:'athlon-aprs6',name:'Athlon APRS6 MIL',description:'0.2 mil crosshair hashes · ten-row dotted wind tree',variant:'Cronus BTR GEN2 UHD · APRS6 FFP IR MIL',source:'https://athlonoptics.com/storage/2022/02/Athlon-APRS6-FFP-IR-MIL-Reticle-Manual-Cronus-BTR-GEN2.pdf',dimensions:[['Center dot','0.04 mil'],['Fine line','0.025 mil'],['Hash spacing','0.2 mil'],['Tick lengths','0.18 / 0.35 / 0.55 mil'],['Tree dots','0.05 / 0.10 mil'],['Outer posts','0.3 mil inner / 0.4 mil outer']]},
  {id:'nightforce-mil-r',name:'Nightforce MIL-R',description:'Floating 1 mil cross · 15 mil elevation scale · inverted-T ruler',variant:'ATACR 25× F1 · 2016 sheet (15 mil version)',source:'https://www.nightforceoptics.com/content/files/downloads/NFO_MILRsheet_20160114.pdf',dimensions:[['Center cross span','1.0 mil'],['Main line','0.036 mil'],['Whole / half marks','0.8 / 0.4 mil'],['Main intervals','1.0 / 0.5 mil'],['Ruler intervals','0.2 / 0.1 mil'],['Ruler line','0.029 mil']]},
  {id:'mil-dot',name:'Classic Mil-Dot',description:'1 mil dot spacing · simple four-quadrant reference'},
  {id:'fine-cross',name:'Fine Mil Cross',description:'Open center · 0.5 mil hashes · uncluttered sight picture'}
];
export interface Loadout {/** The player's name for the rifle 'own'. */rifleName?:string;rifleId:string;reticle:ReticleId;profile:BallisticProfile}
export const DEFAULT_LOADOUT:Loadout={rifleId:RIFLES[0].id,reticle:'mil-xt',profile:{...DEFAULT_PROFILE}};
export const LIMITS = {
  fps:{label:'Muzzle velocity',min:500,max:4500},
  diameterInches:{label:'Bullet diameter',min:.1,max:.6},
  weightGrains:{label:'Bullet weight',min:10,max:1000},
  bc:{label:'Ballistic coefficient',min:.02,max:1.5},
  sightInches:{label:'Sight height',min:.1,max:6},
  zeroYards:{label:'Zero distance',min:25,max:1000}
} as const;
/** Fields that may be left out. Left-hand twist is negative. */
export const OPTIONAL_LIMITS = {
  lengthInches:{label:'Bullet length',min:.2,max:3},
  twistInches:{label:'Barrel twist',min:4,max:40}
} as const;
/** The BC the solver uses: for a bullet's own drag curve, its sectional density. */
export const effectiveBc=(p:BallisticProfile)=>p.dragModel==='custom'?sectionalDensity(p.weightGrains,p.diameterInches):p.bc;
export function validateProfile(value:unknown):string[] {
  if(!value||typeof value!=='object')return ['Enter a cartridge profile.'];
  const p=value as Record<string,unknown>,errors:string[]=[];
  if(typeof p.name!=='string'||!p.name.trim()||p.name.length>64)errors.push('Profile name must contain 1–64 characters.');
  for(const [key,rule] of Object.entries(LIMITS)){const n=p[key];if(typeof n!=='number'||!Number.isFinite(n)||n<rule.min||n>rule.max)errors.push(`${rule.label} must be ${rule.min}–${rule.max}.`);}
  for(const [key,rule] of Object.entries(OPTIONAL_LIMITS)){const n=p[key];if(n===undefined)continue;const size=key==='twistInches'&&typeof n==='number'?Math.abs(n):n;if(typeof size!=='number'||!Number.isFinite(size)||size<rule.min||size>rule.max)errors.push(`${rule.label} must be ${rule.min}–${rule.max} in, or empty.`);}
  if(p.dragModel==='custom'){
    errors.push(...dragErrors(p.drag,Number(p.fps)));
    const density=sectionalDensity(Number(p.weightGrains),Number(p.diameterInches));if(!errors.length&&(density<LIMITS.bc.min||density>LIMITS.bc.max))errors.push('This weight and diameter do not belong to one bullet.');
  }else if(p.dragModel!=='G1'&&p.dragModel!=='G7')errors.push('Select a G1 or G7 drag model matching the BC, or your own drag curve.');
  return errors;
}
export function validLoadout(value:unknown):value is Loadout {
  if(!value||typeof value!=='object')return false;const p=value as Loadout;
  return RIFLES.some(r=>r.id===p.rifleId)&&RETICLES.some(r=>r.id===p.reticle)&&(p.rifleName===undefined||typeof p.rifleName==='string'&&p.rifleName.length<=40)&&validateProfile(p.profile).length===0;
}
export function copyProfile(p:Readonly<BallisticProfile>):BallisticProfile{return {...p,...p.drag&&{drag:p.drag.map(({mach,cd})=>({mach,cd}))}};}
export function copyLoadout(p:Loadout):Loadout{return {...p.rifleName&&{rifleName:p.rifleName},rifleId:p.rifleId,reticle:p.reticle,profile:copyProfile(p.profile)};}
export const rifleName=(p:Loadout)=>p.rifleId==='own'&&p.rifleName||RIFLES.find(r=>r.id===p.rifleId)!.name;
export function loadEquipment(storage:Pick<Storage,'getItem'>):{active:Loadout;saved:Loadout[]} {
  try {const raw=JSON.parse(storage.getItem('long-range-steel-equipment-v1')||'null');return {active:validLoadout(raw?.active)?copyLoadout(raw.active):copyLoadout(DEFAULT_LOADOUT),saved:Array.isArray(raw?.saved)?raw.saved.filter(validLoadout).slice(0,20).map(copyLoadout):[]};}
  catch{return {active:copyLoadout(DEFAULT_LOADOUT),saved:[]};}
}
export function kineticEnergyJoules(p:BallisticProfile,velocityMps:number){return .5*p.weightGrains*0.00006479891*velocityMps**2;}
