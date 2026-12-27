import * as THREE from 'three';
import {flagAngle,hasFlag,windSpeed,type WindVector} from './wind';
import { PLATES, EYE, scopeFov, atTime, type Vec, type Aim, type Plate } from './ballistics';
import { terrainHeight, type Impact, type Flight } from './physics';
import {RIFLES,type Rifle} from './profiles';
import {ACTIVE_MAP as map} from './maps';
import {Alpine,SUN} from './alpine';
import {Eyepiece} from './eyepiece';
import {CENTRED,lensOffset,type EyePosition} from './optics';

export const QUALITIES=['auto','low','medium','high'] as const,SHADOWS=['auto','off','low','high'] as const;
export type Quality=typeof QUALITIES[number];
export type Shadows=typeof SHADOWS[number];
/** Share of the full resolution. */
const FIXED={low:.6,medium:.8,high:1};

const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const color=(v:number)=>new THREE.Color(v);
function mat(c:number,roughness=.85,metalness=0){return new THREE.MeshStandardMaterial({color:c,roughness,metalness});}
const signTexture=(c:HTMLCanvasElement)=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;};
const SHADOW_AXES=[new THREE.Vector3(0,1,0).cross(SUN).normalize()];SHADOW_AXES.push(SUN.clone().cross(SHADOW_AXES[0]).normalize());
export class RangeScene {
  renderer:THREE.WebGLRenderer;
  scene=new THREE.Scene();
  camera=new THREE.PerspectiveCamera(58,1,.12,6500);
  rifle=new THREE.Group(); bolt=new THREE.Group(); magazine=new THREE.Group();
  plates:THREE.Group[]=[]; marks:THREE.Object3D[]=[];
  review:THREE.Line|undefined;
  particles:{mesh:THREE.Mesh;age:number;v:THREE.Vector3}[]=[];
  vibrations=new Map<number,number>();
  private flash:THREE.Mesh;
  private rifleProfile:Rifle=RIFLES[0];
  private flightEffects=new Map<Flight,{group:THREE.Group;head:THREE.Sprite;trace:THREE.Line;vapor:THREE.Sprite[]}>();
  private glowTexture?:THREE.CanvasTexture;
  private alpine?:Alpine;private eyepieceView:Eyepiece;private sun:THREE.DirectionalLight;private rifleFill:THREE.PointLight;
  get flightEffectCount(){return this.flightEffects.size;}
  /** @param low fewer plants and lighter effects, for phones. */
  constructor(public canvas:HTMLCanvasElement,low=false) {
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
    this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFShadowMap;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.18;
    this.scene.fog=new THREE.FogExp2(map.fog,map.haze);
    const alpine=map.id==='mountain';if(!alpine)this.scene.add(new THREE.HemisphereLight(0xe3eff3,0x73604a,2.1));
    this.eyepieceView=new Eyepiece(low);
    const sun=this.sun=new THREE.DirectionalLight(alpine?0xfff0d8:0xffe2ae,alpine?3.9:3.2);sun.position.set(-100,210,120);sun.castShadow=true;
    Object.assign(sun.shadow.camera,{left:-45,right:45,top:55,bottom:-55,near:1,far:500});sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0003;this.scene.add(sun,sun.target);
    this.camera.position.set(0,EYE,0);this.scene.add(this.camera);
    const rifleFill=this.rifleFill=new THREE.PointLight(0xe5efd8,1.8,2,2);rifleFill.position.set(-.35,.4,.3);this.camera.add(rifleFill);
    
    if(alpine){this.camera.far=16000;this.renderer.toneMappingExposure=1.05;const t=performance.now();this.alpine=new Alpine(this.scene,this.renderer,terrainHeight,PLATES,low);this.buildMs=performance.now()-t;}else{this.backdrop();this.terrain();this.scenery();}
    this.bench();this.markers();this.targets();this.weapon();
    this.flash=new THREE.Mesh(new THREE.SphereGeometry(.055,8,8),new THREE.MeshBasicMaterial({color:0xffe7a1,transparent:true}));
    this.flash.scale.set(.6,.6,2.5);this.flash.position.set(.18,-.21,-1.55);this.camera.add(this.flash);this.flash.visible=false;
    this.resize();
    // Prepared now, or the first look through the scope would freeze the picture.
    this.rifle.visible=this.rifleFill.visible=false;this.eyepieceView.render(this.renderer,this.scene,this.camera,100,12,CENTRED,100,true);this.rifle.visible=this.rifleFill.visible=true;
    // Phones take the graphics card away from apps in the background.
    canvas.addEventListener('webglcontextrestored',()=>this.alpine?.repaint());
  }
  private box(w:number,h:number,d:number,m:THREE.Material,x:number,y:number,z:number,parent:THREE.Object3D=this.scene) {
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  /** Plain sky. A mesh, not a background colour, so that the open view and the scope treat it alike. */
  private backdrop() {
    const sky=new THREE.Mesh(new THREE.SphereGeometry(100,24,12),new THREE.MeshBasicMaterial({color:color(map.sky),side:THREE.BackSide,fog:false,depthTest:false,depthWrite:false}));
    sky.position.y=EYE;sky.renderOrder=-1;sky.frustumCulled=false;this.scene.add(sky);
  }
  private terrain() {
    const front=map.id==='desert'?50:80;
    const g=new THREE.PlaneGeometry(map.width,map.depth,map.width/map.step,map.depth/map.step);g.rotateX(-Math.PI/2);g.translate(0,0,front-map.depth/2);
    const p=g.attributes.position,cols=[];
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),z=p.getZ(i),h=terrainHeight(x,z);p.setY(i,h);
      const c=color(map.ground);const n=Math.sin(x*4.51+z*8.17)*Math.sin(x*1.72-z*2.7);
      if(map.id==='mountain'&&h>30)c.lerp(color(map.rock),Math.min(1,(h-30)/150));
      if(map.id==='mountain'&&h>500+45*Math.sin(z*.016))c.lerp(color(0xe6edf0),Math.min(1,(h-470)/180));
      c.multiplyScalar(.91+n*.09+Math.min(h,8)*.012);cols.push(c.r,c.g,c.b);
    }
    g.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));g.computeVertexNormals();
    const texCanvas=document.createElement('canvas');texCanvas.width=texCanvas.height=256;
    const tc=texCanvas.getContext('2d')!,data=tc.createImageData(256,256);let seed=1842;
    for(let i=0;i<data.data.length;i+=4){seed=(seed*1664525+1013904223)>>>0;const shade=190+(seed/4294967296)*65;data.data[i]=shade;data.data[i+1]=shade;data.data[i+2]=shade;data.data[i+3]=255;}tc.putImageData(data,0,0);
    const texture=new THREE.CanvasTexture(texCanvas);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(map.width/4,map.depth/4);texture.anisotropy=4;
    const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,map:texture}));mesh.receiveShadow=true;this.scene.add(mesh);
  }
  private bench() {
    this.box(5,.12,3,mat(0x615e4f),0,-.02,.3);
    this.box(1.6,.14,.8,mat(0x5e5845),0,.82,-.7);
    for(const x of [-.68,.68])this.box(.1,.8,.1,mat(0x363e3a),x,.38,-.65);
    this.box(.32,.16,.3,mat(0x73735a),.15,.98,-.77);
  }
  private scenery() {
    let seed=149;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
    // Layered silhouettes sit behind the playable, collidable terrain.
    for(let layer=0;layer<4;layer++) {
      const center=map.depth+900+layer*550;
      const geom=new THREE.PlaneGeometry(8000,1700,160,28);geom.rotateX(-Math.PI/2);geom.translate(0,0,-center);
      const p=geom.attributes.position,colors:number[]=[];
      for(let i=0;i<p.count;i++) {
        const x=p.getX(i),z=p.getZ(i),ridge=Math.sin((z+center)/1700*Math.PI+Math.PI/2)**2;
        const h=40+ridge*(260+130*Math.sin(x*.003+layer)+90*Math.sin(x*.008+1.7)+45*rand())*(map.id==='mountain'?2.8:map.id==='meadow'?.55:1.2);
        p.setY(i,h);
        const c=color(map.rock).lerp(color(map.fog),layer*.13);
        if(map.id==='mountain'&&h>600+50*Math.sin(x*.02))c.lerp(color(0xf0f3ef),Math.min(1,(h-570)/160));
        c.multiplyScalar(.88+.2*rand());colors.push(c.r,c.g,c.b);
      }
      geom.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geom.computeVertexNormals();const m=new THREE.Mesh(geom,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true}));this.scene.add(m);
    }
    for(const side of [-1,1]) {
      for(let i=0;i<17;i++) {
        const tall=map.id==='mountain'?3:map.id==='meadow'?.5:1;
        const g=map.id==='canyon'?new THREE.CylinderGeometry(90+rand()*40,150+rand()*100,180+rand()*200,7,8):new THREE.ConeGeometry(100+rand()*150,(140+rand()*170)*tall,14,9);g.translate(0,65*tall,0);
        const vertices=g.attributes.position;for(let v=0;v<vertices.count;v++){const x=vertices.getX(v),y=vertices.getY(v),z=vertices.getZ(v);const rough=1+.13*Math.sin(x*.067+z*.032+y*.04)+.09*Math.sin(z*.085-y*.08);vertices.setXYZ(v,x*rough,y+9*Math.sin(x*.045+z*.035),z*rough);}g.computeVertexNormals();
        const colors:number[]=[];for(let v=0;v<vertices.count;v++){const y=vertices.getY(v),c=color(map.rock);if(map.id==='mountain'&&y>360)c.lerp(color(0xe5eaf0),Math.min(1,(y-360)/120));if(map.id==='canyon')c.multiplyScalar(.83+.2*Math.sin(y*.09)**2);colors.push(c.r,c.g,c.b);}g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
        const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true}));m.position.set(side*(map.width/2+300+rand()*350),0,-150-i*map.depth/17);m.rotation.y=rand()*6;m.scale.set(1.7,1,1);this.scene.add(m);
      }
    }
    const rockGeo=new THREE.DodecahedronGeometry(1,0),rocks=new THREE.InstancedMesh(rockGeo,mat(map.rock),650);
    const bushGeo=new THREE.IcosahedronGeometry(1,0),bushes=new THREE.InstancedMesh(bushGeo,mat(map.vegetation),1200);
    const dummy=new THREE.Object3D();
    for(let i=0;i<1200;i++) {
      const x=(rand()-.5)*map.corridor*2,z=30-rand()*(map.depth-220),s=.13+rand()*.6;
      dummy.position.set(x,terrainHeight(x,z)+s*.25,z);dummy.scale.set(s,s*.65,s);dummy.rotation.set(rand(),rand()*6,0);dummy.updateMatrix();bushes.setMatrixAt(i,dummy.matrix);
      if(i<650){dummy.scale.multiplyScalar(1.6);dummy.updateMatrix();rocks.setMatrixAt(i,dummy.matrix);}
    }
    rocks.castShadow=true;bushes.castShadow=true;this.scene.add(rocks,bushes);
    if(map.id==='mountain'){
      const trees=new THREE.InstancedMesh(new THREE.ConeGeometry(1,4.5,7),mat(map.vegetation),900);
      const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.08,.13,2,5),mat(0x5e5448),900);
      for(let i=0;i<900;i++){
        const side=i%2?1:-1,x=side*(map.corridor+30+rand()*240),z=40-rand()*(map.depth-180),h=terrainHeight(x,z),s=1+rand()*2;
        dummy.position.set(x,h+s*2.8,z);dummy.scale.set(s,s,s);dummy.rotation.set(0,rand()*6,0);dummy.updateMatrix();trees.setMatrixAt(i,dummy.matrix);
        dummy.position.y=h+s;dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);
      }
      this.scene.add(trees,trunks);
    }
  }
  /** Range marker stakes and wind flags. */
  private markers() {
    for(const p of PLATES) {
      const m=mat(0x464b43);const base=this.alpine?terrainHeight(p.x+3,p.z+1):0;this.box(.05,3.2,.05,m,p.x+3,base+1.3,p.z+1);
      if(hasFlag(p.id,PLATES.length)){
        const cloth=new THREE.Mesh(new THREE.PlaneGeometry(1.6,.5,8,1).translate(.8,-.25,0),new THREE.MeshStandardMaterial({color:0xd9772f,side:THREE.DoubleSide,roughness:1}));
        const turn=new THREE.Group();turn.rotation.order='YXZ';turn.position.set(p.x+3,base+2.9,p.z+1);turn.add(cloth);this.scene.add(turn);
        this.flags.push({turn,cloth,metres:Math.hypot(p.x,p.z)});
      }
      const c=document.createElement('canvas');c.width=256;c.height=128;const ctx=c.getContext('2d')!;
      ctx.fillStyle='#282f2b';ctx.fillRect(0,0,256,128);ctx.fillStyle='#e8d7b7';ctx.font='bold 64px monospace';ctx.textAlign='center';ctx.fillText(String(p.yards),128,80);
      const sign=new THREE.Mesh(new THREE.PlaneGeometry(1.2,.6),new THREE.MeshStandardMaterial({map:signTexture(c)}));sign.position.set(p.x+2,base+1,p.z+.05);this.scene.add(sign);
    }
  }
  private targets() {
    const steel=mat(0xece9d5,.62,.35),stand=mat(0x353d35,.8,.35);
    for(const p of PLATES) {
      const group=new THREE.Group();group.position.set(p.x,p.y,p.z);this.scene.add(group);this.plates.push(group);
      const geom=p.shape==='round'?new THREE.CylinderGeometry(p.width/2,p.width/2,.012,64):new THREE.BoxGeometry(p.width,p.height,.012);
      if(p.shape==='round')geom.rotateX(Math.PI/2);
      const disk=new THREE.Mesh(geom,steel);disk.castShadow=true;disk.receiveShadow=true;group.add(disk);
      const dot=new THREE.Mesh(new THREE.CircleGeometry(p.width*.11,24),new THREE.MeshBasicMaterial({color:0xb56c3b,polygonOffset:true,polygonOffsetUnits:-4}));dot.position.z=.007;group.add(dot);
      const span=Math.max(.8,p.width+.4),top=p.y+p.height/2+.25,base=this.alpine?terrainHeight(p.x,p.z)-.4:0;
      this.box(span,.045,.045,stand,p.x,top,p.z-.08);
      for(const s of [-1,1]) {
        this.box(.045,top-base,.045,stand,p.x+s*span/2,(top+base)/2,p.z-.08);
        this.box(.018,.25,.018,stand,p.x+s*p.width*.28,top-.125,p.z-.02);
      }
    }
  }
  private weapon() {
    const config=this.rifleProfile;
    const metal=mat(0x222d2b,.32,.55),stock=mat(config.color),dark=mat(0x151b1b,.4,.4),rubber=mat(0x141a18);
    this.camera.add(this.rifle);this.rifle.position.set(.18,-.28,-.25);this.rifle.rotation.y=.025;
    this.box(.095,.11,.56,stock,0,-.015,-.3,this.rifle);this.box(.095,.08,.36,stock,0,-.04,.1,this.rifle);
    this.box(.1,.12,.065,rubber,0,-.035,.3,this.rifle);this.box(.07,.19,.1,stock,0,-.13,-.02,this.rifle).rotation.x=-.25;
    this.box(.065,.055,.32,metal,0,.065,-.27,this.rifle);
    const cylinder=(r:number,l:number,x:number,y:number,z:number,m:THREE.Material,parent=this.rifle)=>{
      const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r,r,l,24),m);mesh.rotation.x=Math.PI/2;mesh.position.set(x,y,z);parent.add(mesh);return mesh;
    };
    const barrelLength=.8*config.barrelScale,front=-.4-barrelLength;
    cylinder(config.style==='heavy'?.025:.018,barrelLength,0,.055,-.4-barrelLength/2,metal);cylinder(config.style==='heavy'?.038:.027,.09,0,.055,front-.02,dark);
    if(config.style==='chassis'){
      this.box(.085,.075,.65,stock,0,-.015,-.6,this.rifle);this.box(.075,.07,.2,stock,0,.06,.12,this.rifle);
      for(let i=0;i<9;i++)for(const x of [-.044,.044])this.box(.003,.027,.028,dark,x,0,-.85+i*.055,this.rifle);
      cylinder(.018,.18,0,-.04,.13,metal);
    }
    if(config.style==='heavy'){
      this.box(.12,.07,.42,stock,0,-.025,-.43,this.rifle);this.box(.1,.06,.22,stock,0,.055,.12,this.rifle);
      for(let i=0;i<3;i++)this.box(.08,.012,.015,metal,0,.055,front-.04+i*.025,this.rifle);
    }
    for(let i=0;i<9;i++)this.box(.08,.012,.013,metal,0,.102,-.4+i*.027,this.rifle);
    cylinder(.034,.32,0,.155,-.26,dark);cylinder(.051,.1,0,.155,-.46,dark);cylinder(.042,.07,0,.155,-.06,dark);
    cylinder(.045,.002,0,.155,-.512,new THREE.MeshStandardMaterial({color:0x286b65,metalness:.8,roughness:.12}));
    for(const z of [-.35,-.16])this.box(.08,.04,.035,metal,0,.12,z,this.rifle);
    this.box(.038,.04,.038,dark,0,.203,-.26,this.rifle);this.box(.04,.035,.035,dark,.05,.155,-.26,this.rifle);
    this.rifle.add(this.bolt);this.bolt.position.set(.06,.07,-.12);this.box(.075,.018,.018,metal,.025,0,0,this.bolt);cylinder(.022,.026,.065,-.02,0,dark,this.bolt);
    this.rifle.add(this.magazine);this.box(.058,config.capacity===10?.23:.16,.12,dark,0,config.capacity===10?-.18:-.145,-.25,this.magazine);
    for(const x of [-.08,.08]) {const leg=this.box(.016,.27,.016,metal,x,-.19,-.62,this.rifle);leg.rotation.z=x*5;}
  }
  setRifle(id:string){
    const profile=RIFLES.find(r=>r.id===id);if(!profile)throw new Error('Unknown rifle configuration.');
    const materials=new Set<THREE.Material>();this.rifle.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});for(const m of materials)m.dispose();
    this.rifle.clear();this.bolt=new THREE.Group();this.magazine=new THREE.Group();this.rifleProfile=profile;this.weapon();
    this.flash.position.z=-.25-.4-.8*profile.barrelScale-.05;
  }
  updateFlights(flights:Flight[],tracer:boolean,vapor:boolean){
    const visible=new Set(flights.filter(f=>(tracer||vapor)&&f.elapsed<=f.impact.point.t+.4));
    for(const [flight,e] of this.flightEffects)if(!visible.has(flight)){e.group.removeFromParent();e.trace.geometry.dispose();(e.trace.material as THREE.Material).dispose();e.head.material.dispose();for(const p of e.vapor)p.material.dispose();this.flightEffects.delete(flight);}
    for(const flight of visible){
      let e=this.flightEffects.get(flight);
      if(!e){
        if(!this.glowTexture){const c=document.createElement('canvas');c.width=c.height=32;const ctx=c.getContext('2d')!,g=ctx.createRadialGradient(16,16,0,16,16,16);g.addColorStop(0,'rgba(255,255,255,.8)');g.addColorStop(.2,'rgba(255,255,255,.35)');g.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=g;ctx.fillRect(0,0,32,32);this.glowTexture=new THREE.CanvasTexture(c);}
        const group=new THREE.Group(),head=new THREE.Sprite(new THREE.SpriteMaterial({map:this.glowTexture,color:0xffd68e,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));head.scale.setScalar(.12);group.add(head);
        const trace=new THREE.Line(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(new Float32Array(27),3)),new THREE.LineBasicMaterial({color:0xffc274,transparent:true,opacity:.65,depthWrite:false}));trace.frustumCulled=false;group.add(trace);
        const wisps=Array.from({length:22},()=>{const p=new THREE.Sprite(new THREE.SpriteMaterial({map:this.glowTexture,color:0xe5edf0,transparent:true,opacity:.2,depthWrite:false}));group.add(p);return p;});
        e={group,head,trace,vapor:wisps};this.flightEffects.set(flight,e);this.scene.add(group);
      }
      const end=Math.min(flight.elapsed,flight.impact.point.t),start=Math.max(0,end-.08),fade=Math.max(0,1-Math.max(0,flight.elapsed-flight.impact.point.t)/.4);
      const position=flight.elapsed>=flight.impact.point.t?flight.impact.point:atTime(flight.path,end);
      e.head.visible=tracer&&!flight.impacted;e.head.position.set(position.x,position.y,position.z);
      e.trace.visible=tracer&&!flight.impacted;const line=e.trace.geometry.attributes.position as THREE.BufferAttribute;
      for(let i=0;i<=8;i++){const t=Math.max(0,end-.006*(1-i/8)),p=atTime(flight.path,t);line.setXYZ(i,p.x,p.y,p.z);}line.needsUpdate=true;
      e.vapor.forEach((p,i)=>{const f=i/(e!.vapor.length-1),sample=atTime(flight.path,start+(end-start)*f);p.visible=vapor;p.position.set(sample.x,sample.y,sample.z);p.scale.setScalar(.14+(1-f)*.28+Math.max(0,flight.elapsed-end)*.35);p.material.opacity=(.035+f*.15)*fade;});
    }
  }
  private flags:{turn:THREE.Group;cloth:THREE.Mesh;metres:number}[]=[];
  /** Points each flag along its own wind and lifts it by speed. */
  updateFlags(windAt:(metres:number)=>WindVector,time:number){
    for(const {turn,cloth,metres} of this.flags){
      const wind=windAt(metres),speed=windSpeed(wind),lift=flagAngle(speed)*Math.PI/180;
      turn.rotation.set(0,Math.atan2(wind.down,wind.right),0);
      // Hung by its short edge at the pole: 0 is straight down, a right angle is level.
      cloth.rotation.z=lift-Math.PI/2;
      const p=cloth.geometry.attributes.position;
      for(let i=0;i<p.count;i++){const along=p.getX(i)/1.6;p.setZ(i,along*Math.min(.12,speed*.012)*Math.sin(time*(3+speed*.5)-along*6+metres));}
      p.needsUpdate=true;
    }
  }
  /** Degrees each flag stands out from its pole, nearest first. */
  get flagAngles(){return this.flags.map(f=>({metres:f.metres,degrees:90+f.cloth.rotation.z*180/Math.PI,turn:f.turn.rotation.y}));}
  private frames=0;private slow=0;private fast=0;private patience=600;
  /** The open view and the scope find their own resolution: one may be slow where the other is not. */
  private qualities={open:1,scope:1};private get view(){return this.eyepiece?'scope' as const:'open' as const;}private get quality(){return this.detail==='auto'?this.qualities[this.view]:FIXED[this.detail];}
  private detail:Quality='auto';private shadows:Shadows='auto';private mobile=false;private eyepiece=0;
  /** Phones start at a moderate resolution with a smaller shadow map. */
  setMobile(){
    this.mobile=true;
    this.setDetail(this.detail,this.shadows);
  }
  /** The player's choice. Automatic finds its own resolution; the others keep theirs. */
  setDetail(quality:Quality,shadows:Shadows){
    this.detail=quality;this.shadows=shadows;this.frames=this.slow=this.fast=0;
    const size=this.shadowSize,shadow=this.sun.shadow;this.sun.castShadow=size>0;
    if(size&&shadow.mapSize.x!==size){shadow.mapSize.set(size,size);shadow.map?.dispose();shadow.map=null;}
    this.applyQuality();
  }
  get pixelRatio(){return this.renderer.getPixelRatio();}
  /** Pixels along each side of the shadow picture; 0 without shadows. */
  get shadowSize(){return {off:0,low:1024,high:4096,auto:this.mobile?1024:2048}[this.shadows];}
  /** Through the scope only the eyepiece is drawn, which pays for a sharper picture. 0 = whole screen. */
  setEyepiece(radius:number){
    if(radius===this.eyepiece)return;
    this.eyepiece=radius;this.frames=this.slow=this.fast=0;this.applyQuality();
  }
  private applyQuality(){
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,this.eyepiece?2.3:this.detail==='high'?2:this.mobile?1.5:1.75)*this.quality);
    this.fit();
  }
  /** Lowers the resolution in steps while most pictures take longer than a thirtieth of a second. A few hitches do not count. */
  adaptQuality(seconds:number){
    if(seconds>.5||this.detail!=='auto')return;
    if(seconds>1/30)this.slow++;if(++this.frames<45)return;
    const slow=this.slow/this.frames;this.frames=this.slow=0;
    this.fast=slow<.05?this.fast+45:0;
    if(slow>.6&&this.quality>.6){this.qualities[this.view]*=.82;this.patience*=2;this.applyQuality();}
    // After a while without trouble, try one step up; every setback doubles the wait.
    else if(this.fast>=this.patience&&this.quality<1){this.fast=0;this.qualities[this.view]=Math.min(1,this.quality/.82);this.applyQuality();}
  }
  resize(){this.applyQuality();}
  private fit(){this.renderer.setSize(innerWidth,innerHeight);this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();}
  /** Bytes held on the graphics card, estimated from every buffer and texture, and the work of the last picture. */
  stats(){
    let bytes=this.eyepieceView.bytes;const seen=new Set<unknown>(),texture=(t:THREE.Texture|null|undefined)=>{if(!t||seen.has(t))return;seen.add(t);const i=t.image as {width?:number;height?:number}|undefined;bytes+=(i?.width??0)*(i?.height??0)*4*(t.generateMipmaps?1.33:1);};
    this.scene.traverse(o=>{const m=o as THREE.Mesh;if(!m.geometry)return;if(m instanceof THREE.InstancedMesh)bytes+=m.instanceMatrix.array.byteLength+(m.instanceColor?.array.byteLength??0);
      if(!seen.has(m.geometry)){seen.add(m.geometry);for(const a of Object.values(m.geometry.attributes))bytes+=(a as THREE.BufferAttribute).array.byteLength;bytes+=m.geometry.index?.array.byteLength??0;}
      for(const s of Array.isArray(m.material)?m.material:[m.material])texture((s as THREE.MeshStandardMaterial).map);});
    const size=this.renderer.getDrawingBufferSize(new THREE.Vector2());bytes+=size.x*size.y*8*5+this.shadowSize**2*4;
    return {megabytes:bytes/1e6,triangles:this.work.triangles,calls:this.work.calls,width:size.x,height:size.y,quality:this.quality,buildMs:this.buildMs};
  }
  private buildMs=0;
  private work={triangles:0,calls:0};
  /** @param glass the eyepiece: its radius in CSS pixels, the dialled magnification, the eye behind it and the focus distance. */
  render(aim:Aim,scoped:boolean,zoom:number,glass:{radius:number;zoom:number;eye:EyePosition;focus:number},recoil:number,cycle:number,reload:number,time:number,dt:number) {
    this.camera.fov=(scoped?scopeFov(zoom):58*Math.PI/180)*180/Math.PI;
    this.camera.rotation.order='YXZ';this.camera.rotation.set(aim.pitch+recoil*.006,-aim.yaw,0);this.camera.updateProjectionMatrix();
    this.rifle.visible=this.rifleFill.visible=!scoped;this.rifle.position.z=-.25+recoil*.12;this.rifle.rotation.x=recoil*.08+reload*.65;
    this.bolt.position.z=-.12+Math.sin(cycle*Math.PI)*.085;this.bolt.rotation.z=-Math.sin(cycle*Math.PI)*.65;
    this.magazine.position.y=-reload*.25;this.flash.visible=recoil>.8&&!scoped;
    for(const [id,t] of this.vibrations){const age=time-t;this.plates[id].rotation.x=Math.sin(age*38)*.13*Math.exp(-age*3);if(age>3)this.vibrations.delete(id);}
    for(let i=this.particles.length-1;i>=0;i--){const p=this.particles[i];p.age+=dt;p.mesh.position.addScaledVector(p.v,dt);p.mesh.scale.multiplyScalar(1+dt*.5);(p.mesh.material as THREE.MeshBasicMaterial).opacity=Math.max(0,.45*(1-p.age/2));if(p.age>2){this.scene.remove(p.mesh);p.mesh.geometry.dispose();(p.mesh.material as THREE.Material).dispose();this.particles.splice(i,1);}}
    const pixels=innerHeight*this.renderer.getPixelRatio()/2/Math.tan(this.camera.fov*Math.PI/360);
    this.camera.position.set(0,EYE,0);
    if(scoped){
      // The eye looks through one spot of the front lens; the reticle stays on the point at the focus distance.
      const o=lensOffset(glass.zoom,glass.eye);
      this.camera.rotation.x-=o.y/glass.focus;this.camera.rotation.y+=o.x/glass.focus;
      this.camera.position.set(o.x*Math.cos(aim.yaw),EYE+o.y,o.x*Math.sin(aim.yaw));
    }
    // Nothing is close through a scope, and a far near-plane separates things at 2,000 m.
    this.camera.near=scoped?8:.12;this.camera.updateProjectionMatrix();
    if(this.alpine){
      this.alpine.update(this.camera.position,{scoped,pixelsPerRadian:pixels});
      // Sharp shadows where the player looks: around the bench, or around the target.
      const off=(p:Plate)=>Math.abs(Math.atan2(p.x,-p.z)-aim.yaw)+Math.abs(Math.atan2(p.y-EYE,Math.hypot(p.x,p.z))-aim.pitch);
      const target=PLATES.reduce((a,b)=>off(b)<off(a)?b:a),away=Math.hypot(target.x,target.z);
      const size=scoped?clamp(away*this.camera.fov*Math.PI/180*.9,16,70):42,d=scoped?away:24;
      const x=Math.sin(aim.yaw)*d,z=-Math.cos(aim.yaw)*d,shadow=this.sun.shadow,texel=2*size/shadow.mapSize.x,at=this.sun.target.position.set(x,terrainHeight(x,z),z);
      // Moved in whole shadow pixels, as the sun sees them, so that edges do not crawl.
      for(const axis of SHADOW_AXES){const along=at.dot(axis);at.addScaledVector(axis,Math.round(along/texel)*texel-along);}
      this.sun.position.copy(this.sun.target.position).addScaledVector(SUN,250);
      if(shadow.camera.right!==size){Object.assign(shadow.camera,{left:-size,right:size,top:size,bottom:-size});shadow.camera.updateProjectionMatrix();shadow.normalBias=size/900;}
    }
    this.renderer.info.autoReset=false;this.renderer.info.reset();
    if(scoped)this.eyepieceView.render(this.renderer,this.scene,this.camera,glass.radius,glass.zoom,glass.eye,glass.focus);
    else this.renderer.render(this.scene,this.camera);
    this.work={triangles:this.renderer.info.render.triangles,calls:this.renderer.info.render.calls};
  }
  /** @param mark false when replaying: the plate already carries the mark. */
  impact(hit:Impact,time:number,mark=true) {
    if(hit.kind==='steel'&&hit.plate) {
      const p=hit.plate;this.vibrations.set(p.id,time);if(!mark)return;
      const splash=new THREE.Mesh(new THREE.CircleGeometry(.009,12),new THREE.MeshBasicMaterial({color:0x333b37,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-4}));
      splash.position.set(hit.point.x-p.x,hit.point.y-p.y,.008);this.plates[p.id].add(splash);this.marks.push(splash);
      if(this.marks.length>100){const m=this.marks.shift()!;m.removeFromParent();(m as THREE.Mesh).geometry.dispose();((m as THREE.Mesh).material as THREE.Material).dispose();}
    } else if(hit.kind==='terrain') {
      for(let i=0;i<16;i++) {
        const mesh=new THREE.Mesh(new THREE.IcosahedronGeometry(.06+Math.random()*.07,1),new THREE.MeshBasicMaterial({color:0xb7a47a,transparent:true,opacity:.5,depthWrite:false}));
        mesh.position.set(hit.point.x,hit.point.y+.06,hit.point.z);this.scene.add(mesh);
        this.particles.push({mesh,age:0,v:new THREE.Vector3((Math.random()-.5)*1.5,Math.random()*1.2+.2,(Math.random()-.5)*1.5)});
      }
    }
  }
  showReview(path:Vec[]|undefined) {
    if(this.review){this.scene.remove(this.review);this.review.geometry.dispose();(this.review.material as THREE.Material).dispose();this.review=undefined;}
    if(path){this.review=new THREE.Line(new THREE.BufferGeometry().setFromPoints(path.map(p=>new THREE.Vector3(p.x,p.y,p.z))),new THREE.LineBasicMaterial({color:0xffc375,transparent:true,opacity:.9,depthTest:false}));this.scene.add(this.review);}
  }
  reset(){for(const m of this.marks){m.removeFromParent();(m as THREE.Mesh).geometry.dispose();((m as THREE.Mesh).material as THREE.Material).dispose();}this.marks=[];this.showReview(undefined);this.vibrations.clear();for(const p of this.plates)p.rotation.set(0,0,0);for(const p of this.particles){p.mesh.removeFromParent();p.mesh.geometry.dispose();(p.mesh.material as THREE.Material).dispose();}this.particles=[];}
}
