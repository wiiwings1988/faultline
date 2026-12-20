import * as T from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'

// The rig is detached and expressed in suit metres. Both layers follow the
// same curve from the fork to the near side of the patient's armour.
const path = `
  uniform vec3 origin, patient, nozzle;
  uniform float age;
  vec3 flow(float t) {
    vec3 delta=patient-origin;
    float reach=length(delta);
    vec3 bend=(nozzle*reach-delta)*min(.72,.52/max(.001,reach));
    return mix(origin,patient,t)+bend*t*(1.-t)*(1.-t)
      +vec3(0.,min(.31,.085*reach)*t*(1.-t),0.);
  }
  float spread(float t) {
    float grow=smoothstep(0.,.72,t);
    return .07+.19*grow-.07*smoothstep(.77,1.,t);
  }
`

// Translucent pigment keeps the mist readable against bright surfaces.
// There is no opaque line underneath the moving droplets.
const mistVertex = path + `
  varying vec2 ribbon;
  void main() {
    ribbon=uv;
    float t=uv.y;
    vec3 pos=(modelViewMatrix*vec4(flow(t),1.)).xyz;
    vec3 tangent=mat3(modelViewMatrix)*(flow(t+.01)-flow(t-.01));
    vec2 dir=length(tangent.xy)>.0001 ? normalize(tangent.xy) : vec2(0.,1.);
    float radius=spread(t)*length(modelViewMatrix[0].xyz);
    pos.xy+=vec2(-dir.y,dir.x)*(uv.x*2.-1.)*radius;
    gl_Position=projectionMatrix*vec4(pos,1.);
  }
`
const mistFragment = `
  uniform float age;
  varying vec2 ribbon;
  void main() {
    float t=ribbon.y;
    float phase=17.*t-9.*age;
    float x=2.*ribbon.x-1.;
    float edge=max(0.,1.-x*x);
    float drift=.21*sin(phase)+.12*sin(phase*1.61+2.*x);
    float haze=edge*edge*(.17+.26*exp(-6.*(x-drift)*(x-drift)));
    haze*=.79+.21*cos(phase+.7*sin(11.*x+age));
    haze*=smoothstep(0.,.04,t)*(1.-smoothstep(.86,1.,t));
    gl_FragColor=vec4(mix(vec3(.015,.53,.28),vec3(.08,.98,.54),edge*edge),haze);
    #include <colorspace_fragment>
  }
`

// Seeded camera-facing quads in a single draw. The nozzle, moving spray,
// contact glow and short rising flecks all use match time, including pauses.
const moteVertex = path + `
  attribute vec4 seed;
  varying vec2 disc;
  varying vec2 light;
  void main() {
    disc=position.xy*2.;
    float kind=seed.w;
    float size,alpha;
    vec3 center;
    float pulse=.5+.5*cos(9.*age);
    float reach=distance(origin,patient);
    float span=smoothstep(.05,1.65,reach);
    if(kind<.5){
      // Keep phase independent of the changing range as the patient runs.
      float t=fract(seed.x+age*(1.12+.53*seed.y));
      float angle=6.283185*seed.y+t*(1.2+seed.z*3.);
      float r=spread(t)*sqrt(seed.z)*(.49+.48*span);
      center=flow(t)+r*vec3(cos(angle),sin(angle),.25*sin(angle+seed.x*6.));
      size=mix(.053,.15,seed.x*seed.x)*(.72+.28*span);
      alpha=(.34+.62*seed.y)*smoothstep(0.,.055,t)*(1.-smoothstep(.88,1.,t))*(.28+.72*span);
    }else if(kind<1.5){
      float t=fract(seed.x+age*(1.65+.7*seed.z));
      float a=seed.y*6.283185;
      center=patient+vec3(cos(a)*(.07+t*.16),t*(.29+.28*seed.z),sin(a)*.14);
      size=.11+.075*seed.z;
      alpha=sin(t*3.14159)*.84;
    }else{
      bool source=kind<2.5;
      center=source?origin:patient;
      size=source ? .50 : .76+.12*pulse;
      alpha=source ? .80 : .52+.23*pulse;
    }
    vec4 pos=modelViewMatrix*vec4(center,1.);
    pos.xy+=position.xy*size*length(modelViewMatrix[0].xyz);
    light=vec2(alpha,kind);
    gl_Position=projectionMatrix*pos;
  }
`
const moteFragment = `
  varying vec2 disc,light;
  void main() {
    float d=dot(disc,disc);
    if(d>1.) discard;
    float core=exp(-d*11.);
    float skirt=(1.-d)*(1.-d);
    float power=light.y>1.5 ? .41*skirt+.59*core : .26*skirt+.91*core;
    vec3 tint=mix(vec3(.018,.96,.42),vec3(.68,1.,.88),core*.87);
    gl_FragColor=vec4(tint,light.x*power);
    #include <colorspace_fragment>
  }
`
function motes(){
  const g=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1))
  const seeds=[]
  const add=(count,kind)=>{
    for(let i=0;i<count;i++){
      seeds.push((i*.618034)%1,(i*.414214+.22)%1,(i*.754878+.15)%1,kind)
    }
  }
  add(52,0) // stream
  add(8,1)  // rising motes
  add(1,2)  // emitter
  add(1,3)  // receiver
  g.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(seeds),4))
  g.instanceCount=seeds.length/4
  return g
}

export class RescueBeam {
  constructor(parent){
    this.mesh=new T.Group()
    this.mesh.name='Treatment'
    parent.add(this.mesh)
    const uniforms=this.uniforms={
      origin:{value:new T.Vector3()},patient:{value:new T.Vector3()},
      nozzle:{value:new T.Vector3()},age:{value:0}
    }
    const add=(geometry,vertexShader,fragmentShader,blending,order)=>{
      const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,blending,
        transparent:true,depthWrite:false,depthTest:true,toneMapped:false,
        side:T.DoubleSide,forceSinglePass:true})
      const mesh=new T.Mesh(geometry,material)
      mesh.frustumCulled=false
      mesh.renderOrder=order
      mesh.raycast=()=>{}
      this.mesh.add(mesh)
    }
    add(new T.PlaneGeometry(1,1,1,20),mistVertex,mistFragment,T.NormalBlending,RENDER_ORDER.VFX_PROJECTILE)
    add(motes(),moteVertex,moteFragment,T.AdditiveBlending,RENDER_ORDER.VFX_GLOW)
  }
  link(emitter,point,radius,time){
    const {origin,patient,nozzle,age}=this.uniforms
    origin.value.setFromMatrixPosition(emitter.matrixWorld)
    nozzle.value.set(0,0,1).transformDirection(emitter.matrixWorld)
    const parent=this.mesh.parent
    parent.worldToLocal(patient.value.copy(point))
    // Preserve a short stream even for two suits in direct contact.
    const gap=patient.value.distanceTo(origin.value)
    patient.value.lerp(origin.value,Math.min(.65,radius/(parent.scale.x*Math.max(.001,gap))))
    age.value=time
    this.mesh.visible=true
  }
  dispose(){
    this.mesh.removeFromParent()
    for(const layer of this.mesh.children){
      layer.geometry.dispose()
      layer.material.dispose()
    }
  }
}
