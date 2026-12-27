// Granite Pass as it looks: ground, forest, grass, boulders, sky and light. Everything is generated; nothing is downloaded.
import * as THREE from 'three';
import { alpineHeight, valleyFloor, valleyWidth } from './alpine-ground';
import type { Plate } from './ballistics';
import { fbm, noise, smooth } from './noise';

/** Direction to the sun: afternoon, from the left and a little behind the shooter. */
export const SUN = new THREE.Vector3(-.52, .66, .56).normalize();
const HAZE = 0x9fb6cc;
type Height = (x: number, z: number) => number;

/** Real haze: light is lost evenly with every metre. */
function useRealHaze() {
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
    float fogFactor=1.-exp(-fogDensity*vFogDepth);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,fogFactor);
  #endif`;
}

/** Four kinds of repeating noise in one texture: broad, fine, cracks, grain. */
function detailTexture(renderer: THREE.WebGLRenderer): THREE.DataTexture {
  const n = 512, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4, u = x / n, v = y / n;
    data[i] = 255 * fbm(u * 8, v * 8, 5, 1, 8);
    data[i + 1] = 255 * fbm(u * 40, v * 40, 3, 9, 40);
    data[i + 2] = 255 * (1 - Math.abs(2 * fbm(u * 10, v * 10, 5, 21, 10) - 1)) ** 3;
    data[i + 3] = 255 * noise(u * 128, v * 128, 33, 128);
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
  return t;
}

const GROUND_GLSL = `
uniform sampler2D detail;varying vec3 vPos;varying vec3 vNrm;varying vec4 vAux;varying float vBare;
vec3 gx,gy; // How fast the position changes across the screen; lets costly layers be skipped where they do not show.
vec4 tap(vec2 p,vec2 dx,vec2 dy,float s){return textureGrad(detail,p/s,dx/s,dy/s);}
vec4 sides(float s){vec3 w=pow(abs(normalize(vNrm)),vec3(4.));w/=w.x+w.y+w.z;vec4 c=vec4(0.);
  if(w.x>.04)c+=tap(vPos.zy,gx.zy,gy.zy,s)*w.x;if(w.y>.04)c+=tap(vPos.xz,gx.xz,gy.xz,s)*w.y;if(w.z>.04)c+=tap(vPos.xy,gx.xy,gy.xy,s)*w.z;return c;}
/** Upright grass seen from far away at a low angle: rows of standing blades, one behind the other. The viewer stays at the bench, so the rows do too. */
float standing(){
  float away=max(length(vPos.xz-cameraPosition.xz),1.),band=log2(away)*22.,row=floor(band);
  vec2 q=vec2(atan(vPos.x,-vPos.z)*exp2(row/22.)+row*7.31,(band-row)*.55);
  float px=length(gx.xz)+1e-4;
  return textureGrad(detail,q/vec2(2.6,2.2),vec2(px/2.6,0.),vec2(0.,fwidth(band)*.25)).g*(1.-.55*mix(.5,band-row,smoothstep(.1,.4,fwidth(band)))); // Where a row is taller than a pixel its shading would show as a stripe.
}
float bumps(vec2 p){return texture2D(detail,p/2.3).g*.05+texture2D(detail,p/9.).r*.3;}
vec3 groundColour(out float rocky){
  vec3 n=normalize(vNrm);vec2 p=vPos.xz;float steep=1.-n.y;
  vec4 a=texture2D(detail,p/6.1),b=texture2D(detail,p/47.),c=texture2D(detail,p.yx/371.),f=texture2D(detail,p/1.3);
  bool stony=steep>.06||vAux.z>.02;vec4 r1=vec4(.5),r2=vec4(.5),r3=vec4(.5);if(stony){r1=sides(13.);r2=sides(97.);r3=sides(690.);}
  float broad=c.r*.55+b.r*.45;
  // Meadow: green in the wet hollows, straw on the rest, bare earth in patches.
  vec3 grass=mix(vec3(.085,.115,.032),vec3(.27,.235,.095),smoothstep(.36,.62,broad+(a.r-.5)*.35));
  grass=mix(grass,vec3(.2,.15,.095),smoothstep(.6,.75,b.g*.5+a.r*.6)*.55);
  float far=smoothstep(60.,260.,length(vPos.xz));
  grass*=mix(.62+.55*f.g+.25*f.a,.5+1.*standing(),far*(1.-smoothstep(.05,.2,steep)));
  vec3 rock=mix(vec3(.17,.17,.175),vec3(.41,.395,.37),clamp(r1.r*.45+r2.r*.65+r3.r*.5-.3,0.,1.));
  rock*=1.-.5*r1.b*r1.b-.35*r2.b;
  rock=mix(rock,vec3(.2,.19,.12),.35*smoothstep(.5,.75,r2.g)*(1.-steep));
  vec3 scree=mix(vec3(.24,.235,.22),vec3(.4,.385,.35),a.g)*(.7+.5*f.a);
  float edge=(r1.r-.5)*.32+(r2.r-.5)*.35;
  rocky=smoothstep(.30,.42,steep+edge);
  float loose=smoothstep(.17,.27,steep+edge*.8)*(1.-vAux.w);
  vec3 forest=mix(vec3(.035,.05,.025),vec3(.085,.09,.045),a.r);
  vec3 col=mix(grass,forest,vAux.w);
  vec3 earth=mix(vec3(.17,.125,.08),vec3(.31,.24,.165),clamp(a.r*.7+f.g*.5-.1,0.,1.))*(.75+.4*f.a);
  col=mix(col,earth,smoothstep(.25,.6,vBare+(a.r-.5)*.7));loose*=1.-vBare;rocky*=1.-vBare;
  col=mix(col,scree,loose);col=mix(col,rock,rocky);
  // Snow lies where it is high and not too steep; wind and ledges break its edge.
  float snow=smoothstep(.42,.58,vAux.z+(r2.r-.5)*.75+(r1.r-.5)*.4)*smoothstep(.62,.44,steep+(r1.b-.4)*.18);
  rocky*=1.-snow;
  return mix(col,vec3(.8,.84,.9),snow);
}`;
/** Paints the ground. `instanced` boulders share the rock colours. */
function groundMaterial(detail: THREE.Texture, boulder = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  m.onBeforeCompile = s => {
    s.uniforms.detail = { value: detail };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${boulder ? '' : 'attribute vec4 aux;attribute float bare;'}varying float vBare;varying vec3 vPos;varying vec3 vNrm;varying vec4 vAux;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${boulder
        ? 'vPos=(instanceMatrix*vec4(position,1.)).xyz;vNrm=normalize(mat3(instanceMatrix)*normal);vAux=vec4(1.,.55+.45*smoothstep(-.6,.5,position.y),0.,0.);vBare=0.;'
        : 'vPos=position;vNrm=normal;vAux=aux;vBare=bare;'}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GROUND_GLSL)
      .replace('#include <map_fragment>', boulder
        ? `gx=dFdx(vPos);gy=dFdy(vPos);vec4 r1=sides(2.7),r2=sides(.6);float rocky=1.;vec3 bc=mix(vec3(.17,.17,.17),vec3(.43,.41,.38),clamp(r1.r*1.3-.2+(r2.g-.5)*.4,0.,1.))*(1.-.5*r1.b*r1.b);
           bc=mix(bc,vec3(.17,.18,.08),.6*smoothstep(.5,.7,r1.r)*smoothstep(.3,.8,normalize(vNrm).y));diffuseColor.rgb=bc*vColor.rgb;`
        : 'gx=dFdx(vPos);gy=dFdy(vPos);float rocky;diffuseColor.rgb=groundColour(rocky);')
      .replace('#include <normal_fragment_maps>', `{
        vec3 nw=normalize(vNrm);
        ${boulder ? 'vec4 q=sides(.9);nw=normalize(nw+(vec3(q.r,q.g,sides(1.7).r)-.5)*.9);' : `
        vec2 p=vPos.xz;float h=bumps(p);vec2 g=vec2(bumps(p+vec2(.35,0.))-h,bumps(p+vec2(0.,.35))-h)/.35;
        nw=normalize(nw-vec3(g.x,0.,g.y)*.9*(1.-rocky));
        if(rocky>.02){vec4 q=sides(29.),w=sides(171.);nw=normalize(nw+rocky*((vec3(q.r,q.g,q.b)-vec3(.5,.5,.35))*.95+(vec3(w.r,w.b,w.g)-vec3(.5,.35,.5))*.8));}`}
        normal=normalize((viewMatrix*vec4(nw,0.)).xyz);}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse*=vAux.x;reflectedLight.directSpecular*=vAux.x;reflectedLight.indirectDiffuse*=vAux.y;');
  };
  m.customProgramCacheKey = () => 'alpine-ground-' + boulder;
  return m;
}

interface Grid { x0: number; d0: number; step: number; nx: number; nd: number; h: Float32Array; /** Share of the sun not hidden by hills. */ open?: Float32Array }
/** Height at a grid's nearest point; undefined outside. */
const pick = (g: Grid, x: number, d: number) => {
  const i = Math.round((x - g.x0) / g.step), j = Math.round((d - g.d0) / g.step);
  return i < 0 || j < 0 || i >= g.nx || j >= g.nd ? undefined : g.h[j * g.nx + i];
};
function grid(x0: number, x1: number, d0: number, d1: number, step: number, height: (x: number, d: number) => number): Grid {
  const nx = Math.round((x1 - x0) / step) + 1, nd = Math.round((d1 - d0) / step) + 1, h = new Float32Array(nx * nd);
  for (let j = 0; j < nd; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = height(x0 + i * step, d0 + j * step);
  return { x0, d0, step, nx, nd, h };
}

/** Bare earth on the bank behind a plate and in front of it, where bullets land. */
const bank = (x: number, d: number, range: number) => { const size = Math.max(3.6, Math.min(10, range * .0145)); return Math.exp(-((x / size / 1.1) ** 4) - ((d - 7.5) / 6.5) ** 4); };

/** Trees grow on the slopes above the meadow, in stands, up to the tree line. 0 to 1. */
function forest(x: number, d: number, h: number, steep: number): number {
  const above = h - valleyFloor(Math.min(d, 2750)), stands = fbm(x / 240, d / 240, 3, 201);
  return smooth(4, 26, above + 24 * (fbm(x / 60, d / 60, 2, 205) - .5)) * smooth(470, 300, above + 160 * (stands - .5)) * smooth(.42, .56, stands + .1 * smooth(0, 90, above)) * smooth(.34, .22, steep);
}

export interface AlpineView { scoped: boolean; pixelsPerRadian: number }
export class Alpine {
  readonly detail: THREE.DataTexture;
  private near!: Grid;
  /** How bright a plant is here, given the hills between it and the sun. */
  private light(x: number, z: number) { const g = this.near, i = Math.round((x - g.x0) / g.step), j = Math.round((-z - g.d0) / g.step), o = g.open?.[j * g.nx + i] ?? 1; return .3 + .7 * o; }
  private chunks: { mesh: THREE.InstancedMesh; centre: THREE.Vector3; size: number; least: number; most: number }[] = [];

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer, private ground: Height, private plates: Plate[], private low: boolean) {
    useRealHaze();
    scene.fog = new THREE.FogExp2(HAZE, .000062);
    this.detail = detailTexture(renderer);
    this.sky();
    const grids = this.land(); this.near = grids.near;
    this.trees(grids);
    this.meadow();
  }

  /** Pictures drawn once by the graphics card. They are lost with its context and have to be drawn again. */
  private readonly painted: (() => void)[] = [];
  private paint(draw: () => void) { this.painted.push(draw); draw(); }
  repaint() { for (const draw of this.painted) draw(); }

  private sky() {
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: SUN }, detail: { value: this.detail }, haze: { value: new THREE.Color(HAZE) } },
      vertexShader: 'varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position.z=gl_Position.w;}',
      fragmentShader: `varying vec3 vDir;uniform vec3 sun,haze;uniform sampler2D detail;
        void main(){
          vec3 v=normalize(vDir);float up=max(v.y,0.),s=max(dot(v,sun),0.);
          vec3 c=mix(haze*1.12,vec3(.10,.245,.56),1.-exp(-up*3.6));
          c+=vec3(1.,.82,.6)*(pow(s,6.)*.1+pow(s,90.)*.3)+vec3(9.)*smoothstep(.99995,.99999,s);
          // Fair-weather cloud, flattened toward the horizon.
          vec2 q=v.xz/(up+.16);
          float n=texture2D(detail,q*.031+.13).r*.7+texture2D(detail,q*.12+.4).r*.22+texture2D(detail,q*.41).r*.08;
          float m=smoothstep(.55,.70,n)*smoothstep(.015,.16,up);
          float lit=texture2D(detail,(q+sun.xz*.5)*.031+.13).r;
          c=mix(c,mix(vec3(.98,.97,.95),vec3(.56,.61,.69),smoothstep(.45,.72,lit)),m*.85);
          float wisp=texture2D(detail,vec2(q.x*.02+q.y*.05,q.y*.013)).r;c=mix(c,vec3(.9,.93,.97),smoothstep(.5,.8,wisp)*.3*smoothstep(.05,.3,up));
          c=mix(c,vec3(.13,.13,.09),smoothstep(0.,-.12,v.y));
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), material);
    dome.frustumCulled = false; dome.renderOrder = 5; // After the ground, so hidden sky costs nothing.
    this.scene.background = null; this.scene.add(dome);
    // The sky also lights the shade.
    const light = new THREE.Scene(), copy = new THREE.Mesh(dome.geometry, material); light.add(copy); copy.frustumCulled = false;
    this.scene.environmentIntensity = .85;
    this.paint(() => { const maker = new THREE.PMREMGenerator(this.renderer); this.scene.environment = maker.fromScene(light, .02, .1, 10).texture; maker.dispose(); });
  }

  private land() {
    const pads = this.plates.map(p => ({ x: p.x, d: -p.z })), far = (x: number, d: number) => alpineHeight(x, d, pads);
    const near = grid(-1000, 1000, -80, 2720, 4, (x, d) => this.ground(x, -d)), middle = grid(-3000, 3000, -1000, 5000, 20, far), rim = grid(-11200, 11200, -3000, 13000, 80, far);
    const grids = [near, middle, rim], at = (x: number, d: number) => pick(near, x, d) ?? pick(middle, x, d) ?? pick(rim, x, d) ?? 0;
    const material = groundMaterial(this.detail), across = Math.hypot(SUN.x, SUN.z), sx = SUN.x / across, sd = -SUN.z / across, climb = SUN.y / across;
    const inside = (g: Grid | undefined, x: number, d: number, margin: number) => !!g && x > g.x0 + margin && d > g.d0 + margin && x < g.x0 + (g.nx - 1) * g.step - margin && d < g.d0 + (g.nd - 1) * g.step - margin;
    grids.forEach((g, level) => {
      const inner = grids[level - 1], tile = level ? 60 : 50;
      const height = (i: number, j: number) => i >= 0 && j >= 0 && i < g.nx && j < g.nd ? g.h[j * g.nx + i] : far(g.x0 + i * g.step, g.d0 + j * g.step); // Slopes at the edge need the ground beyond it.
      // Hills between a place and the sun, with a soft edge. The fine grid works it out at every other point.
      const known = new Float32Array(g.h.length).fill(-1), every = level ? 1 : 2;
      const march = (i: number, j: number) => {
        i = Math.min(g.nx - 1, i); j = Math.min(g.nd - 1, j);
        const k = j * g.nx + i; if (known[k] >= 0) return known[k];
        const x = g.x0 + i * g.step, d = g.d0 + j * g.step, h = g.h[k]; let open = 1;
        for (let s = g.step * 2; s < 3200 && open > 0; s = s * 1.22 + 6) open = Math.min(open, .5 + (h + 1.5 + climb * s - at(x + sx * s, d + sd * s)) / (s * .06 + 2));
        return known[k] = Math.max(0, open);
      };
      const sunlight = (i: number, j: number) => {
        const a = i - i % every, b = j - j % every;
        return (march(a, b) + march(a + i % every * every, b) + march(a, b + j % every * every) + march(a + i % every * every, b + j % every * every)) / 4;
      };
      for (let tj = 0; tj < g.nd - 1; tj += tile) for (let ti = 0; ti < g.nx - 1; ti += tile) {
        const w = Math.min(tile, g.nx - 1 - ti), l = Math.min(tile, g.nd - 1 - tj), index: number[] = [];
        for (let j = 0; j < l; j++) for (let i = 0; i < w; i++) {
          const x = g.x0 + (ti + i + .5) * g.step, d = g.d0 + (tj + j + .5) * g.step;
          if (inside(inner, x, d, g.step * 1.5)) continue; // The finer grid covers it.
          // Split along the same diagonal as the collision surface.
          const a = (j + 1) * (w + 1) + i, b = a + 1, c = j * (w + 1) + i, e = c + 1; // a, b are farther away.
          index.push(a, c, b, c, e, b);
        }
        if (!index.length) continue;
        const count = (w + 1) * (l + 1), position = new Float32Array(count * 3), normal = new Float32Array(count * 3), aux = new Uint8Array(count * 4), bare = new Uint8Array(count);
        for (let j = 0; j <= l; j++) for (let i = 0; i <= w; i++) {
          const k = j * (w + 1) + i, gi = ti + i, gj = tj + j, x = g.x0 + gi * g.step, d = g.d0 + gj * g.step, h = height(gi, gj);
          // A coarse grid dips under the finer one where they overlap, which hides the seam.
          position.set([x, h - (inside(inner, x, d, 1) ? g.step * .5 : 0), -d], k * 3);
          const nx = (height(gi - 1, gj) - height(gi + 1, gj)) / (2 * g.step), nz = (height(gi, gj + 1) - height(gi, gj - 1)) / (2 * g.step), len = Math.hypot(nx, 1, nz);
          normal.set([nx / len, 1 / len, nz / len], k * 3);
          const open = sunlight(gi, gj);
          const r = level ? 2 : 5, hollow = ((height(gi - r, gj) + height(gi + r, gj) + height(gi, gj - r) + height(gi, gj + r)) / 4 - h) / (r * g.step);
          if (!level) { if (!near.open) near.open = new Float32Array(near.h.length); near.open[gj * g.nx + gi] = smooth(0, 1, open); for (const p of pads) if (Math.abs(x - p.x) < 22 && Math.abs(d - p.d) < 26) bare[k] = Math.max(bare[k], 255 * bank(x - p.x, d - p.d, p.d)); }
          aux.set([255 * smooth(0, 1, open), 255 * Math.max(.35, Math.min(1, .95 - hollow * 1.6)), 255 * smooth(430, 1000, h), 255 * forest(x, d, h, 1 - 1 / len)], k * 4);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3)); geometry.setAttribute('aux', new THREE.BufferAttribute(aux, 4, true)); geometry.setAttribute('bare', new THREE.BufferAttribute(bare, 1, true));
        geometry.setIndex(index);
        const mesh = new THREE.Mesh(geometry, material); mesh.receiveShadow = level === 0; this.scene.add(mesh);
      }
    });
    return { near, at };
  }

  /** Places copies in square groups, so that groups out of sight are skipped. */
  private scatter(geometry: THREE.BufferGeometry, material: THREE.Material, places: { matrix: THREE.Matrix4; colour: THREE.Color }[], cell: number, size: number, least: number, most = Infinity, shadow = false) {
    const groups = new Map<string, typeof places>();
    for (const p of places) { const k = `${Math.floor(p.matrix.elements[12] / cell)},${Math.floor(p.matrix.elements[14] / cell)}`; groups.get(k)?.push(p) ?? groups.set(k, [p]); }
    for (const group of groups.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, group.length);
      group.forEach((p, i) => { mesh.setMatrixAt(i, p.matrix); mesh.setColorAt(i, p.colour.clone().multiplyScalar(this.light(p.matrix.elements[12], p.matrix.elements[14]))); });
      mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.computeBoundingSphere(); this.scene.add(mesh);
      this.chunks.push({ mesh, centre: mesh.boundingSphere!.center.clone(), size, least, most });
    }
  }
  /** Draws each group only while its plants are neither too small to see nor better drawn another way. */
  update(eye: THREE.Vector3, view: AlpineView) {
    for (const c of this.chunks) {
      const pixels = c.size * view.pixelsPerRadian / Math.max(5, c.centre.distanceTo(eye));
      c.mesh.visible = pixels >= c.least && pixels < c.most;
    }
  }
  /** True when something `clearance` metres wide here would stand in a line of fire. */
  private blocks(x: number, z: number, clearance: number) {
    if (Math.hypot(x, z) < 7) return true;
    return this.plates.some(p => { const t = Math.min(1.004, Math.max(0, (x * p.x + z * p.z) / (p.x ** 2 + p.z ** 2))); return Math.hypot(x - p.x * t, z - p.z * t) < clearance + p.width / 2; });
  }

  private trees({ near, at }: { near: Grid; at: (x: number, d: number) => number }) {
    const spruce = spruceGeometry(), needles = new THREE.MeshStandardMaterial({ map: branchTexture(), alphaTest: .35, vertexColors: true, roughness: .95, side: THREE.DoubleSide });
    const flat = this.impostor(spruce, needles.map!), picture = new THREE.MeshStandardMaterial({ map: flat, alphaTest: .3, roughness: 1, color: new THREE.Color(.42, .42, .42) });
    const rand = random(9001), places: { matrix: THREE.Matrix4; colour: THREE.Color }[] = [], wanted = this.low ? 4200 : 10500, o = new THREE.Object3D();
    for (let tries = 0; places.length < wanted && tries < wanted * 30; tries++) {
      const x = (rand() - .5) * 1960, d = -60 + rand() * 2750, h = at(x, d), steep = 1 - 1 / Math.hypot((at(x - 4, d) - at(x + 4, d)) / 8, 1, (at(x, d - 4) - at(x, d + 4)) / 8), f = forest(x, d, h, steep);
      // A few lone trees stand out on the meadow's edge.
      const alone = Math.abs(x) > valleyWidth(d) * .82 && rand() < .012;
      if ((rand() > f && !alone) || this.blocks(x, -d, 14)) continue;
      const tall = (8 + 13 * rand() ** .8) * (1 - .45 * smooth(180, 430, h - valleyFloor(d)));
      o.position.set(x, this.ground(x, -d) - .25, -d); o.scale.set(tall * (.85 + .35 * rand()), tall, tall * (.85 + .35 * rand())); o.rotation.set((rand() - .5) * .05, rand() * 6.3, (rand() - .5) * .05); o.updateMatrix();
      const shade = .72 + .5 * rand(); places.push({ matrix: o.matrix.clone(), colour: new THREE.Color(shade * (.92 + .22 * rand()), shade, shade * .92) });
    }
    void near;
    const swap = this.low ? 420 : 260;
    this.scatter(spruce, needles, places, 90, 14, swap, Infinity, true);
    this.scatter(crossed(1, [0, 1.57], .52), picture, places, 90, 14, 1.5, swap, true);
  }
  /** A flat picture of the tree, for trees too small on screen to need every branch. */
  private impostor(tree: THREE.BufferGeometry, map: THREE.Texture): THREE.Texture {
    const target = new THREE.WebGLRenderTarget(256, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 }), stage = new THREE.Scene();
    stage.add(new THREE.Mesh(tree, new THREE.MeshBasicMaterial({ map, alphaTest: .35, vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color(2.4, 2.4, 2.4), toneMapped: false })));
    const camera = new THREE.OrthographicCamera(-.26, .26, 1, 0, 0, 4); camera.position.z = 2;
    this.paint(() => {
    const clear = this.renderer.getClearColor(new THREE.Color()), alpha = this.renderer.getClearAlpha();
    this.renderer.setRenderTarget(target);
    // The empty part keeps the colour of leaves, or the edges would mix with black at a distance. setClearColor would multiply it by its alpha of 0.
    const leaf = new THREE.Color(0x2a3518), auto = this.renderer.autoClear; this.renderer.state.buffers.color.setClear(leaf.r, leaf.g, leaf.b, 0, false); this.renderer.clear();
    this.renderer.autoClear = false; this.renderer.render(stage, camera); this.renderer.autoClear = auto; this.renderer.setRenderTarget(null); this.renderer.setClearColor(clear, alpha);
    });
    return target.texture;
  }

  private meadow() {
    const rand = random(4711), o = new THREE.Object3D();
    const place = (x: number, z: number, size: number, sink: number, colour: THREE.Color, lean = 0) => { o.position.set(x, this.ground(x, z) - sink, z); o.scale.setScalar(size); o.rotation.set(lean * (rand() - .5), rand() * 6.3, lean * (rand() - .5)); o.updateMatrix(); return { matrix: o.matrix.clone(), colour }; };
    const leaf = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, alphaTest: .4, roughness: 1 });
    // Grass: thick around the bench, then along the lanes and around each plate, where the scope looks.
    const grass: ReturnType<typeof place>[] = [], amount = this.low ? .38 : 1, tuft = (x: number, z: number, size: number) => {
      if (Math.hypot(x, z) < 3.2) return;
      const wet = fbm(x / 60, z / 60, 2, 301), s = .75 + .5 * rand(), c = new THREE.Color().setRGB(.3 + .3 * wet, .29 + .16 * wet, .13 + .1 * wet).multiplyScalar(s);
      if (this.plates.some(p => Math.abs(x - p.x) < 22 && Math.abs(-z + p.z) < 26 && bank(x - p.x, -z + p.z, -p.z) > .35)) return;
      const m = place(x, z, size * (.45 + .85 * rand() ** 1.6), .05, c, .5); m.matrix.scale(new THREE.Vector3(1.1 + .7 * rand(), .75 + .5 * rand(), 1.1 + .7 * rand())); grass.push(m);
    };
    for (let i = 0; i < 26000 * amount; i++) { const r = 3 + 75 * rand() ** 1.5, a = rand() * 6.3; if (Math.cos(a) < -.35) continue; tuft(Math.sin(a) * r, -Math.cos(a) * r, .42); }
    for (let i = 0; i < 46000 * amount; i++) { const d = 60 + 2350 * rand() ** 1.15, x = (rand() - .5) * 2 * Math.min(valleyWidth(d), .27 * d + 20); if (fbm(x / 35, d / 35, 2, 311) > .4) tuft(x, -d, .62); }
    for (const p of this.plates) for (let i = 0; i < 1500 * amount; i++) { const r = 1 + (16 + p.yards * .009) * Math.sqrt(rand()), a = rand() * 6.3, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; if (Math.hypot(x - p.x, z - p.z) > .8) tuft(x, z, .4); }
    this.scatter(crossed(.8, [0, 1.05, 2.1], 1.6), leaf(grassTexture()), grass, 70, .5, 1.6);
    // Willow and juniper scrub.
    const scrub: typeof grass = [];
    for (let i = 0; i < 5200 * amount; i++) {
      const d = 25 + 2500 * rand(), x = (rand() - .5) * 2.3 * valleyWidth(d), size = .5 + 1.3 * rand() ** 2;
      if (fbm(x / 90, d / 90, 3, 331) < .5 || this.blocks(x, -d, size + 1.2)) continue;
      const s = .6 + .6 * rand(); scrub.push(place(x, -d, size, .08, new THREE.Color(s * (.8 + .5 * rand()), s, s * .75)));
    }
    this.scatter(crossed(.85, [0, .8, 1.6, 2.4], 1.25), leaf(scrubTexture()), scrub, 140, 1.2, 1.8, Infinity, true);
    // Boulders the glacier and the walls left behind.
    const material = groundMaterial(this.detail, true); material.vertexColors = false;
    for (let kind = 0; kind < 3; kind++) {
      const stones: typeof grass = [];
      for (let i = 0; i < (this.low ? 260 : 520); i++) {
        const d = 14 + 2550 * rand(), side = rand() < .55 ? 1.05 : 2.1, x = (rand() - .5) * side * valleyWidth(d), size = .16 + 1.9 * rand() ** 5 + (Math.abs(x) > valleyWidth(d) * .75 ? 1.4 * rand() ** 2 : 0);
        if (this.blocks(x, -d, size + .8)) continue;
        const s = .75 + .4 * rand(); stones.push(place(x, -d, size, size * .22, new THREE.Color(s, s, s), .9));
      }
      // Fewer faces where they are small on screen.
      this.scatter(boulder(kind, 5), material, stones, 220, .9, 30, Infinity, true);
      this.scatter(boulder(kind, 2), material, stones, 220, .9, 1.4, 30, true);
    }
  }
}

function random(seed: number) { let s = seed; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** Keeps edges from turning dark: the see-through parts carry the plant's own colour. */
function tint(c: CanvasRenderingContext2D, colour: string) { c.fillStyle = colour; c.globalAlpha = .012; c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.globalAlpha = 1; }

function branchTexture() {
  return canvasTexture(256, 128, c => {
    const r = random(77); tint(c, '#2e4220');
    c.strokeStyle = '#4a3a28'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 64); c.lineTo(238, 64); c.stroke();
    const twig = (x: number, y: number, angle: number, length: number) => {
      for (let i = 0; i < length; i += 1.6) for (const side of [-1, 1]) {
        const px = x + Math.cos(angle) * i, py = y + Math.sin(angle) * i, a = angle + side * (.65 + .4 * r()), n = 8 + 5 * r();
        c.strokeStyle = `hsl(${88 + 22 * r()} ${28 + 16 * r()}% ${15 + 15 * r()}%)`; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(a) * n, py + Math.sin(a) * n); c.stroke();
      }
    };
    twig(4, 64, 0, 236);
    for (let x = 16; x < 225; x += 13) for (const side of [-1, 1]) twig(x, 64, side * (.75 + .2 * r()), (1 - x / 255) * 62 + 10);
  });
}
function grassTexture() {
  return canvasTexture(256, 128, c => {
    const r = random(5); tint(c, '#8f8a55');
    for (let i = 0; i < 170; i++) {
      // Most blades stand in the middle, and those at the sides are shorter: no box shape.
      const side = (r() + r() + r()) / 1.5 - 1, x = 128 + side * 104, tall = (30 + 92 * r() ** 1.4) * (1 - .62 * side * side), lean = side * 26 + (r() - .5) * 44, wide = .9 + 1.3 * r();
      c.fillStyle = `hsl(${50 + 30 * r()} ${16 + 22 * r()}% ${34 + 38 * r()}%)`; c.beginPath(); c.moveTo(x - wide, 128);
      c.quadraticCurveTo(x + lean * .2 - wide * .6, 128 - tall * .6, x + lean, 128 - tall); c.quadraticCurveTo(x + lean * .2 + wide * .6, 128 - tall * .6, x + wide, 128); c.fill();
      if (r() < .25) { c.beginPath(); c.ellipse(x + lean, 128 - tall + 4, 1.6, 5, lean * .012, 0, 6.3); c.fill(); }
    }
  });
}
function scrubTexture() {
  return canvasTexture(256, 256, c => {
    const r = random(15); tint(c, '#4a5a30');
    for (let i = 0; i < 26; i++) { c.strokeStyle = '#4b3f30'; c.lineWidth = 1 + 2 * r(); c.beginPath(); c.moveTo(128 + (r() - .5) * 40, 256); c.lineTo(128 + (r() - .5) * 210, 50 + 120 * r()); c.stroke(); }
    for (let i = 0; i < 2600; i++) {
      const a = Math.PI * r(), d = 112 * Math.sqrt(r()), x = 128 + Math.cos(a) * d, y = 236 - Math.sin(a) * d * 1.75 * (.75 + .25 * Math.sin(a * 5)), low = (256 - y) / 256;
      c.fillStyle = `hsl(${72 + 30 * r()} ${22 + 18 * r()}% ${17 + 26 * low * (.5 + r() * .7)}%)`; c.beginPath(); c.ellipse(x, y, 2 + 2.5 * r(), 1.4 + r(), r() * 3, 0, 6.3); c.fill();
    }
  });
}
/** Upright crossed cards, 1 high. Both faces of a card share one upward normal, so the plant is lit as one soft body. */
function crossed(height: number, angles: number[], width: number): THREE.BufferGeometry {
  const p: number[] = [], uv: number[] = [], n: number[] = [], index: number[] = [];
  for (const a of angles) for (const face of [0, 1]) {
    const x = Math.cos(a) * width / 2, z = Math.sin(a) * width / 2, k = p.length / 3;
    p.push(-x, 0, -z, x, 0, z, x, height, z, -x, height, -z); uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    for (const s of [-1, 1, 1, -1]) { const v = new THREE.Vector3(x * s * 1.1, .75 * width, z * s * 1.1).normalize(); n.push(v.x, v.y, v.z); }
    index.push(...(face ? [k, k + 1, k + 2, k, k + 2, k + 3] : [k, k + 2, k + 1, k, k + 3, k + 2]));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(index); return g;
}
/** A spruce 1 high: drooping whorls of branch cards on a thin trunk. */
function spruceGeometry(): THREE.BufferGeometry {
  const r = random(31), p: number[] = [], uv: number[] = [], n: number[] = [], c: number[] = [], index: number[] = [];
  const quad = (points: number[][], uvs: number[][], normals: number[][], shades: number[]) => { const k = p.length / 3; points.forEach((q, i) => { p.push(...q); uv.push(...uvs[i]); n.push(...normals[i]); c.push(shades[i], shades[i], shades[i]); }); index.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  for (let i = 0; i < 5; i++) { // The trunk uses the stem in the middle of the branch picture.
    const a = i / 5 * 6.283, b = (i + 1) / 5 * 6.283, w = .013;
    quad([[Math.cos(a) * w, 0, Math.sin(a) * w], [Math.cos(b) * w, 0, Math.sin(b) * w], [Math.cos(b) * .002, .97, Math.sin(b) * .002], [Math.cos(a) * .002, .97, Math.sin(a) * .002]], [[.01, .5], [.012, .5], [.012, .505], [.01, .505]], [a, b, b, a].map(q => [Math.cos(q), 0, Math.sin(q)]), [.6, .6, .8, .8]);
  }
  for (let level = 0; level < 26; level++) {
    const t = level / 25, y = .07 + .9 * t, reach = .2 * Math.pow(1 - t, .8) * (level % 2 ? .86 : 1.05) + .012, count = t > .8 ? 5 : 7;
    for (let i = 0; i < count; i++) {
      const a = (i + r() * .5) / count * 6.283 + level * 2.4, l = reach * (.8 + .4 * r()), dx = Math.cos(a), dz = Math.sin(a), w = l * .42, drop = l * (.42 - .75 * t), base = y + .012 * r();
      const tip = [dx * l, base - drop, dz * l], normal = (o: number) => { const v = new THREE.Vector3(dx * (.5 + o), .75, dz * (.5 + o)).normalize(); return [v.x, v.y, v.z]; };
      quad([[dz * w, base - drop * .1, -dx * w], [tip[0] + dz * w, tip[1], tip[2] - dx * w], [tip[0] - dz * w, tip[1], tip[2] + dx * w], [-dz * w, base - drop * .1, dx * w]], [[0, 0], [1, 0], [1, 1], [0, 1]], [normal(0), normal(.4), normal(.4), normal(0)], [.34, 1.1, 1.1, .34]);
      // Twigs hang below each branch, so the tree is full from the side too.
      const hang = l * .4 + .012;
      quad([[0, base + hang * .45, 0], [tip[0] * .97, tip[1] + hang * .45, tip[2] * .97], [tip[0] * .97, tip[1] - hang, tip[2] * .97], [0, base - hang, 0]], [[0, 1], [1, 1], [1, 0], [0, 0]], [normal(0), normal(.4), normal(.4), normal(0)], [.3, .95, .8, .22]);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(index); return g;
}
function boulder(kind: number, detail: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); const { x, y, z } = v, s = 40 * kind;
    // Broken along flat planes, then weathered.
    let r = 1.15; for (let k = 0; k < 9; k++) { const a = random(kind * 50 + k * 7 + 3), q = new THREE.Vector3(a() - .5, a() - .5, a() - .5).normalize(), dot = v.dot(q); if (dot > .05) r = Math.min(r, (.66 + .3 * a()) / dot); }
    r += .16 * (fbm(x * 1.7 + 9 + s, y * 1.7 + z * 1.3 + 9, 3, 61) - .5) + .05 * (fbm(x * 7 + z * 5 + 30, y * 7 - z * 4 + 30, 2, 67) - .5);
    p.setXYZ(i, x * r, y * r * .74, z * r);
  }
  g.computeVertexNormals(); return g;
}
