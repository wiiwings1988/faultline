import * as T from 'three'
import {flightShader,rainCount,rainQuads} from './flight.mjs'

// The final 22% of each drop's cycle belongs to the impact. The centre
// stays at the end of the flight, including any air impulse before contact.
const contact=`#define RAIN_CONTACT
${flightShader}
float progress,energy,water;
vec3 centre;
bool landed(){
 startFlight();
 if(phaseQ<impactPhase)return false;
 vec2 hit=flightAt(fallTime).xz;
 vec2 domain=reliefSize.x>0.?reliefSize:extent;
 if(any(lessThan(hit,vec2(0.)))||any(greaterThan(hit,domain)))return false;
 vec2 bed=landingInfo(hit,envTime);
 centre=vec3(hit.x,bed.x,hit.y);
 water=bed.y;
 progress=(phaseQ-impactPhase)/(1.-impactPhase);
 energy=.72*dropWeight()+.28*variety.x;
 return true;
}
`

// Keep the flash small. The outer disturbance grows only on puddles and
// open water, using the very same wetness function as the terrain material.
const rippleVertex=surface=>`${contact}
${surface?.sampling??''}
varying vec2 spot;
varying vec4 ripple;
varying vec2 lightPair;
float wetAt(vec3 p){return ${surface?.mask??'0.'};}
void main(){
 if(!landed()){gl_Position=vec4(2.,2.,2.,1.);return;}
 float wet=water>.5?1.:smoothstep(.06,.68,wetAt(centre));
 float span=mix(3.4,8.6,wet)+3.2*water;
 float radius=(.75+span*sqrt(progress))*(.68+.65*energy);
 spot=position.xy*(radius+2.4);
 vec2 p=centre.xz+spot;
 float h=centre.y;
 // Follow waves locally. On sloping land keep the patch on the same
 // ledge as its centre, never stretch it across a cliff down to the river.
 if(water>.5)h=seaLevel+oceanWaveHeight(p,envWind,envTime);
 else if(coastalSurface>1.5)h+=clamp(landingSurface(p,envTime)-centre.y,-1.5,1.5);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p.x,h+.71,p.y,1.);
 ripple=vec4(progress,radius,wet,6.2831853*variety.z);
 lightPair=vec2((.38+.62*energy)*(.52+.48*intensity),water);
}`
const rippleFragment=`
varying vec2 spot;
varying vec4 ripple;
varying vec2 lightPair;
void main(){
 float u=ripple.x,r=ripple.y,wet=ripple.z;
 float d=length(spot);
 vec2 radial=spot/max(.01,d);
 float facing=dot(radial,vec2(-.81,-.586));
 float angle=atan(spot.y,spot.x+.0001)+ripple.w;
 float wobble=.14*sin(3.*angle)+.11*cos(5.*angle);
 float aa=clamp(.58*fwidth(d),.36,1.6);
 float fade=1.-smoothstep(.02,.56+.44*wet,u);
 float arc=smoothstep(-.56,.46,.7*sin(2.*angle)+.39*cos(5.*angle)+.33*wet);
 float rim=1.-smoothstep(.06,aa+.29,abs(d-r+wobble));
 float inner=1.-smoothstep(.02,aa+.22,abs(d-.58*r-wobble));
 float glint=(1.-smoothstep(.1,1.65+aa,d))*(1.-smoothstep(.0,.29,u));
 float crest=arc*rim*(.34+.66*abs(facing))*(.28+.72*wet);
 float echo=wet*inner*smoothstep(.15,.4,u)*(.18+.15*lightPair.y);
 float shade=(1.-smoothstep(.0,aa+.51,abs(d-r+.88)))*wet;
 float bright=glint+.74*crest+echo;
 vec3 sky=mix(vec3(.74,.86,.95),vec3(.49,.86,1.),lightPair.y);
 vec3 rgb=mix(vec3(.012,.032,.052),sky,smoothstep(.0,.14,bright));
 float alpha=lightPair.x*fade*(.85*bright+.19*shade);
 if(alpha<.008)discard;
 gl_FragColor=vec4(rgb,alpha);
 #include <colorspace_fragment>
}`

// Three independently timed ballistic beads per sufficiently strong impact.
// The incoming tangent biases the spray. Neither camera motion nor a gust
// after landing can drag an already formed ripple across the ground.
const splashVertex=`${contact}
varying vec2 streak;
varying float brightness;
void main(){
 gl_PointSize=1.;
 gl_Position=vec4(2.,2.,2.,1.);
 if(!landed())return;
 float bead=position.x;
 if(energy+.12*water<.30+.18*bead)return;
 float shape=fract(variety.w+.381966*bead);
 // One gravity for every bead. Higher splashes stay aloft longer. Use the
 // time since contact rather than tying gravity to the original rain speed.
 float height=(1.5+4.9*energy+.9*water)*(.65+.55*shape);
 float duration=sqrt(8.*height/3600.);
 float elapsed=(phaseQ-impactPhase)*fallTime/impactPhase-.003*bead;
 float t=elapsed/duration;
 if(t<0.||t>=1.)return;
 float azimuth=6.2831853*variety.y+bead*2.4+.53*shape;
 vec2 radial=vec2(cos(azimuth),sin(azimuth));
 vec2 incoming=centre.xz-flightAt(fallTime-.025).xz;
 vec2 spread=radial*(2.5+4.*shape+2.6*energy)+incoming*.42;
 vec3 beadPos=centre+vec3(spread.x*t,.72+4.*height*t*(1.-t),spread.y*t);
 vec3 tangent=vec3(spread.x,4.*height*(1.-2.*t),spread.y);
 vec2 projected=(mat3(modelViewMatrix)*tangent).xy;
 streak=projected/max(.001,length(projected));
 float scale=viewport.y*projectionMatrix[1][1]*.5;
 gl_PointSize=clamp((1.6+1.28*energy+.9*abs(2.*t-1.))*scale,1.5,7.);
 brightness=(.37+.43*energy)*(.6+.4*intensity)*(1.-smoothstep(.45,1.,t))*min(1.,scale);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(beadPos,1.);
}`
const splashFragment=`
varying vec2 streak;
varying float brightness;
void main(){
 vec2 p=vec2(gl_PointCoord.x-.5,.5-gl_PointCoord.y)*2.;
 float side=dot(p,vec2(-streak.y,streak.x));
 float d=length(vec2(dot(p,streak),side*1.68));
 float alpha=brightness*(1.-smoothstep(.18,.99,d));
 if(alpha<.008)discard;
 gl_FragColor=vec4(.84,.94,1.,alpha);
 #include <colorspace_fragment>
}`

export class RainImpacts {
 constructor(root,uniforms,wetSurface){
  const quad=rainQuads(rainCount)
  this.material=new T.ShaderMaterial({
   uniforms:{...uniforms,...wetSurface?.uniforms},vertexShader:rippleVertex(wetSurface),fragmentShader:rippleFragment,
   transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,toneMapped:false
  })
  this.mesh=new T.Mesh(quad,this.material)
  this.mesh.name='environment.rain.impacts'
  const beads=new T.InstancedBufferGeometry()
  beads.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1,0,0,2,0,0],3))
  beads.setAttribute('aSeed',quad.attributes.aSeed)
  this.splash=new T.Points(beads,new T.ShaderMaterial({
   uniforms,vertexShader:splashVertex,fragmentShader:splashFragment,
   transparent:true,depthWrite:false,toneMapped:false
  }))
  this.splash.name='environment.rain.spray'
  this.splash.onBeforeRender=renderer=>{renderer.getDrawingBufferSize(uniforms.viewport.value)}
  for(const object of [this.mesh,this.splash]){
   object.frustumCulled=false;object.renderOrder=2;object.visible=false;root.add(object)
  }
 }
 update(kind,count){
  this.mesh.visible=this.splash.visible=kind==='rain'&&count>0
  this.mesh.geometry.instanceCount=this.splash.geometry.instanceCount=count
 }
 dispose(){
  for(const object of [this.mesh,this.splash]){
   object.removeFromParent();object.geometry.dispose();object.material.dispose()
  }
 }
}
