// Draws the scope picture: focus blur by distance, then the light that reaches the eye.
import * as THREE from 'three';
import { CENTRED, EYE_PUPIL_MM, OBJECTIVE_MM, apparentHalfField, exitPupil, lit, type EyePosition } from './optics';

const vertex = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const fragment = `
varying vec2 vUv;uniform sampler2D picture,depths;uniform vec2 size;uniform float radius,near,far,focus,lens,pixels,exitR,pupilR,spread,gain;uniform vec2 eye;
float metres(float d){return near*far/(far-(far-near)*d);}
// The same circle overlap as lit() in optics.ts.
float shared(float a,float b,float d){
  if(d>=a+b)return 0.;if(d<=abs(a-b)){float m=min(a,b);return PI*m*m;}
  float p=acos(clamp((d*d+a*a-b*b)/(2.*d*a),-1.,1.)),q=acos(clamp((d*d+b*b-a*a)/(2.*d*b),-1.,1.));
  return a*a*(p-sin(2.*p)*.5)+b*b*(q-sin(2.*q)*.5);
}
void main(){
  vec2 field=(vUv-.5)*size/radius;
  if(dot(field,field)>1.02)discard;
  float light=shared(exitR,pupilR,length(field*spread-eye))/(PI*pupilR*pupilR);
  // Radius of the blur of a point at this distance, in pixels.
  float r=min(.5*lens*abs(1./metres(texture2D(depths,vUv).x)-1./focus)*pixels,14.);
  vec3 c=texture2D(picture,vUv).rgb;
  if(r>.6){
    float turn=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832;
    for(int i=0;i<TAPS;i++){float k=sqrt((float(i)+.5)/float(TAPS))*r,a=float(i)*2.39996+turn;c+=texture2D(picture,vUv+vec2(cos(a),sin(a))*k/size).rgb;}
    c/=float(TAPS)+1.;
  }
  gl_FragColor=vec4(c*light*gain,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Eyepiece {
  private target?: THREE.WebGLRenderTarget;
  private readonly material: THREE.ShaderMaterial;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  constructor(low: boolean) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, defines: { PI: '3.14159265', TAPS: low ? 12 : 24 }, depthTest: false, depthWrite: false,
      uniforms: { ...Object.fromEntries(['picture', 'depths', 'radius', 'near', 'far', 'focus', 'lens', 'pixels', 'exitR', 'pupilR', 'spread', 'gain'].map(k => [k, { value: null as unknown }])), size: { value: new THREE.Vector2() }, eye: { value: new THREE.Vector2() } },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false; this.scene.add(quad);
  }
  get bytes() { const t = this.target; return t ? t.width * t.height * (8 + 4) * (1 + t.samples) : 0; }
  /** @param radius eyepiece radius in CSS pixels */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, radius: number, zoom: number, eye: EyePosition, focus: number): void {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()), ratio = renderer.getPixelRatio(), u = this.material.uniforms;
    if (!this.target || this.target.width !== size.x || this.target.height !== size.y) {
      this.target?.dispose(); this.target?.depthTexture?.dispose();
      this.target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType) });
    }
    // Only the round picture is drawn.
    const r = Math.ceil(radius * ratio) + 2, x = Math.floor(size.x / 2) - r, y = Math.floor(size.y / 2) - r;
    this.target.scissorTest = true; this.target.scissor.set(Math.max(0, x), Math.max(0, y), 2 * r, 2 * r);
    renderer.setRenderTarget(this.target); renderer.render(scene, camera); renderer.setRenderTarget(null);
    u.picture.value = this.target.texture; u.depths.value = this.target.depthTexture; u.size.value.copy(size); u.radius.value = radius * ratio;
    u.near.value = camera.near; u.far.value = camera.far; u.focus.value = focus; u.lens.value = Math.min(OBJECTIVE_MM, EYE_PUPIL_MM * zoom) / 1000;
    u.pixels.value = size.y / 2 / Math.tan(camera.fov * Math.PI / 360); u.exitR.value = exitPupil(zoom) / 2; u.pupilR.value = EYE_PUPIL_MM / 2;
    // The picture is dimmer at high power; the eye makes up for part of it.
    u.gain.value = 1.1 * lit(zoom, CENTRED, 0, 0) ** -.8;
    u.spread.value = apparentHalfField(zoom) * eye.back; u.eye.value.set(eye.x, eye.y);
    renderer.render(this.scene, this.camera);
  }
}
