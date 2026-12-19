import * as T from 'three'
import {flightShader,particleSeeds,rainQuads,rainCount} from './flight.mjs'

const snowCount=10400
const shape=`
varying vec2 profile;
varying float opacity,tint;
`

// Broad pockets of denser precipitation travel with the prevailing air.
// Opacity changes smoothly, so individual particles don't pop in and out.
const airMass=`
float densityAt(vec2 p){
 vec2 w=p-vec2(cos(bearing),sin(bearing))*envTravel;
 float bank=sin(dot(w,vec2(.013,.008))+.74*sin(w.y*.017));
 float pocket=sin(dot(w,vec2(-.021,.016))+.57*sin(w.x*.023));
 return 1.+.23*bank+.16*pocket;
}
`

const rainVertex=`${flightShader}
${shape}
${airMass}
void main(){
 startFlight();
 if(phaseQ>=impactPhase){gl_Position=vec4(2.,2.,2.,1.);return;}
 float age=clamp(envTime-born,0.,fallTime);
 float weight=dropWeight();
 float exposure=(.017+.028*variety.x+.017*weight+.011*intensity);
 vec3 head=flightAt(age),tail=flightAt(max(0.,age-exposure));
 vec3 landing=flightAt(fallTime);
 float ground=landingSurface(landing.xz,born+fallTime);
 head.y+=ground+.65;tail.y+=ground+.65;
 vec3 a=(modelViewMatrix*vec4(head,1.)).xyz;
 vec3 b=(modelViewMatrix*vec4(tail,1.)).xyz;
 // Both ends have their own depth. Only the width is expanded across the
 // view ray, with a subpixel fade for the finest drops at overview scale.
 vec2 tangent=b.xy-a.xy;
 vec2 side=vec2(tangent.y,-tangent.x)/max(.001,length(tangent));
 float pixels=max(.001,viewport.y*projectionMatrix[1][1]*.5);
 float width=.52+.84*weight+.37*variety.z;
 float radius=clamp(.72*width*pixels,.82,2.25);
 float trail=.5+.5*position.y;
 vec3 v=mix(a,b,trail);
 v.xy+=side*(position.x*radius/pixels);
 gl_Position=projectionMatrix*vec4(v,1.);
 profile=vec2(position.x,trail);
 tint=.67*weight+.33*variety.x;
 opacity=smoothstep(0.,.035,phaseQ)*(1.-smoothstep(impactPhase-.019,impactPhase,phaseQ))
  *(.24+.31*tint)*(.54+.46*intensity)*densityAt(head.xz)*min(1.,width*pixels);
}
`
const rainFragment=`${shape}
void main(){
 float tail=profile.y;
 float section=abs(profile.x)*mix(1.,1.56,tail);
 float core=1.-smoothstep(.08,1.,section);
 float flash=1.-smoothstep(.0,.18,abs(tail-.13));
 float alpha=opacity*core*(1.-.79*tail+.23*flash)*smoothstep(0.,.065,tail)*(1.-smoothstep(.8,1.,tail));
 if(alpha<.003)discard;
 gl_FragColor=vec4(mix(vec3(.50,.66,.78),vec3(.81,.9,.97),tint),alpha);
 #include <colorspace_fragment>
}`

const snowVertex=`#define FLAKE
${flightShader}
${shape}
${airMass}
varying vec2 tilt,trailAxis;
varying float elongation;
void main(){
 startFlight();
 float age=clamp(envTime-born,0.,fallTime);
 vec3 head=flightAt(age);
 vec3 stepV=mat3(modelViewMatrix)*(head-flightAt(max(0.,age-.033)));
 vec3 landing=flightAt(fallTime);
 head.y+=landingSurface(landing.xz,envTime)+.8;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(head,1.);
 float turn=6.2831853*variety.w+age*(.95+variety.z*2.9);
 float facing=.5+.5*sin(turn*1.47+eddy.x);
 float size=pow(variety.z,1.65);
 float diameter=(1.95+4.45*size)*(.88+.22*facing);
 float pixels=max(.001,viewport.y*projectionMatrix[1][1]*.5);
 float motion=length(stepV.xy);
 elongation=smoothstep(1.4,6.8,motion)*(.35+.49*variety.x);
 trailAxis=motion>.001?stepV.xy/motion:vec2(0.,1.);
 tilt=vec2(cos(turn),sin(turn));
 profile=vec2(.58+.42*facing,variety.y);
 tint=.54*size+.46*facing;
 gl_PointSize=clamp(diameter*pixels*(1.+.66*elongation),1.4,15.);
 opacity=smoothstep(0.,.038,phaseQ)*(1.-smoothstep(.94,1.,phaseQ))
  *(.35+.46*tint)*(.55+.45*intensity)*densityAt(head.xz)*min(1.,diameter*pixels*.75);
}
`
const snowFragment=`${shape}
varying vec2 tilt,trailAxis;
varying float elongation;
void main(){
 vec2 p=vec2(gl_PointCoord.x-.5,.5-gl_PointCoord.y)*2.;
 vec2 sideways=vec2(-trailAxis.y,trailAxis.x);
 p+=sideways*(dot(p,sideways)*elongation);
 // A flake turns edge-on and back. A second soft lobe breaks the silhouette
 // on the larger clumps; small flakes retain a single antialiased core.
 vec2 q=vec2(dot(p,tilt),dot(p,vec2(-tilt.y,tilt.x))/profile.x);
 float r=length(q);
 float lobe=length(q-vec2(.36,-.22))*(1.33+.55*profile.y);
 r=mix(r,min(r,lobe),smoothstep(.55,.95,profile.y));
 float alpha=opacity*(1.-smoothstep(.13+.20*profile.y,1.,r));
 if(alpha<.004)discard;
 gl_FragColor=vec4(mix(vec3(.69,.81,.94),vec3(.99,.995,1.),tint),alpha);
 #include <colorspace_fragment>
}`

export class Precipitation {
 constructor(root,uniforms){
  const material=(vertexShader,fragmentShader)=>new T.ShaderMaterial({
   uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,toneMapped:false
  })
  this.rainMaterial=material(rainVertex,rainFragment)
  this.snowMaterial=material(snowVertex,snowFragment)
  const flakes=new T.BufferGeometry()
  flakes.setAttribute('position',new T.BufferAttribute(new Float32Array(snowCount*3),3))
  flakes.setAttribute('aSeed',new T.BufferAttribute(particleSeeds(snowCount,true),4))
  this.rain=new T.Mesh(rainQuads(rainCount),this.rainMaterial)
  this.snow=new T.Points(flakes,this.snowMaterial)
  // Rain and light snowfall don't require the volume depth prepass.
  this.rain.onBeforeRender=this.snow.onBeforeRender=renderer=>{
   renderer.getDrawingBufferSize(uniforms.viewport.value)
  }
  this.rain.name='environment.rain.world';this.snow.name='environment.snow.world'
  this.rain.frustumCulled=this.snow.frustumCulled=false
  this.rain.renderOrder=this.snow.renderOrder=24;root.add(this.rain,this.snow)
 }
 update(kind,intensity){
  const amount=Math.pow(intensity,1.2)
  this.rain.visible=kind==='rain';this.snow.visible=kind==='snow'
  this.rain.geometry.instanceCount=Math.round(rainCount*amount)
  this.snow.geometry.setDrawRange(0,Math.round(snowCount*amount))
 }
 dispose(){for(const n of [this.rain,this.snow]){n.geometry.dispose();n.material.dispose();n.removeFromParent()}}
}
