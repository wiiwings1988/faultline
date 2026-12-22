// 04A. Only a current visible designation paints a reflection. Bursts have
// independent, frozen positions and are authorised by the combat event.
import * as T from 'three'
import echo from '../../../assets/units/sc2_marauder/04/Adjacency-Echo.png'
import {RENDER_ORDER} from '../render-order.mjs'

const limits={targets:128, bursts:48, chips:9}
const compose=new T.Object3D(), tint=new T.Color()
const vertex=/* glsl */`
varying vec2 p;
void main(){
  p=uv*2.-1.;
  gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
}`
const fragment=/* glsl */`
uniform sampler2D silhouette;
uniform float clock;
varying vec2 p;
void main(){
  vec2 a=abs(p);
  float edge=max(max(a.x,a.y),.90*(a.x+a.y-.80));
  float aa=clamp(fwidth(edge),.012,.20);
  float wave=.033*sin(12.*edge-6.*clock);
  float f=.45*p.x+.63*p.y+.18*sin(clock*3.+p.x*2.)+wave;
  vec3 shade=mix(vec3(.006,.010,.019),vec3(.25,.31,.41),smoothstep(-aa,aa,f));
  shade+=vec3(.65,.75,.85)*exp(-80.*f*f);
  // Reflect the actual folded-arm silhouette from the field mesh. No
  // screen readback, camera recursion or lookup of a hidden attacker.
  vec4 actor=texture2D(silhouette,.5+p*(.584+wave));
  float l=dot(actor.rgb,vec3(.24,.68,.08));
  vec3 silver=vec3(.76,.87,1.)*(.035+1.4*l*l);
  shade=mix(shade,silver,actor.a*(1.-smoothstep(.77,.86,edge)));
  shade*=1.-.94*smoothstep(.76,.87,edge);
  float rim=1.-smoothstep(.015,.015+.55*aa,abs(edge-.89));
  shade+=vec3(1.,1.25,1.5)*rim*(.43+smoothstep(.36,.72,min(a.x,a.y)));
  gl_FragColor=vec4(shade,.96*(1.-smoothstep(.94,1.02,edge)));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

function batch(scene,name,geometry,material,size,order){
  const mesh=new T.InstancedMesh(geometry,material,size)
  mesh.name='04A.'+name
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.renderOrder=order
  mesh.visible=mesh.frustumCulled=false
  mesh.count=0
  mesh.raycast=()=>{}
  scene.add(mesh)
  return mesh
}

export class AdjacencyMarks {
  #aimed=new Set()
  #bursts=[]
  #mirror
  #chips
  constructor(scene){this.scene=scene}
  begin(){
    this.#aimed.clear()
    if(this.#mirror)this.#mirror.count=0
  }
  aim(id,point,opening){
    if(opening<=.8||this.#aimed.has(id)||this.#aimed.size>=limits.targets)return
    this.#aimed.add(id)
    const plate=this.#mirror??=batch(this.scene,'TargetMirror',new T.PlaneGeometry(),new T.ShaderMaterial({
      vertexShader:vertex,fragmentShader:fragment,
      uniforms:{clock:{value:0},silhouette:{value:new T.TextureLoader().load(echo)}},
      transparent:true,depthWrite:false,toneMapped:false,
    }),limits.targets,RENDER_ORDER.VFX_PROJECTILE-1)
    compose.position.copy(point)
    compose.rotation.set(-Math.atan2(.93,.37),0,0)
    compose.scale.setScalar(17*T.MathUtils.smoothstep(opening,.80,1))
    compose.updateMatrix()
    plate.setMatrixAt(plate.count++,compose.matrix)
  }
  hit(id,x,y,z,time){
    this.#chips??=batch(this.scene,'InsideOut',new T.BoxGeometry(),new T.MeshBasicMaterial({
      toneMapped:false,
    }),limits.bursts*limits.chips,RENDER_ORDER.OPAQUE_WORLD)
    if(this.#bursts.length>=limits.bursts)this.#bursts.shift()
    this.#bursts.push({x,y,z,born:time,seed:id*2.39+time*8})
  }
  draw(time){
    const plate=this.#mirror
    if(plate){
      plate.visible=plate.count>0
      plate.material.uniforms.clock.value=time
      if(plate.visible)plate.instanceMatrix.needsUpdate=true
    }
    const chips=this.#chips
    if(!chips)return
    chips.count=0
    for(let i=this.#bursts.length-1;i>=0;i--){
      const {x,y,z,born,seed}=this.#bursts[i]
      if(time<born)continue
      const u=(time-born)/.36
      if(u>=1){this.#bursts.splice(i,1);continue}
      // A square flash through the centre, then the dark and silver facets
      // separate from below the surface and turn edge-on as they fall.
      for(let j=0;j<limits.chips;j++){
        const core=j===0
        if(core&&u>=.36)continue
        const a=seed+j*Math.PI/4, phase=4.53*j+seed
        const r=core?0:(1-(1-u)**2)*(19+5*Math.cos(phase))
        const rise=core?1:-7+u*(67+13*Math.sin(phase))-55*u*u
        const size=core?17*(1-u/.36):(3.4+1.3*Math.sin(phase))*(1-u**2)
        compose.position.set(x+Math.cos(a)*r,y+rise,z+Math.sin(a)*r)
        compose.rotation.set(core?-1.19:phase+u*8,core?0:a+u*4,core?0:phase-u*6)
        compose.scale.set(size,size,size*.134)
        compose.updateMatrix()
        const light=core?1.6:.016+1.38*Math.pow(.5+.5*Math.sin(phase+u*14),3)
        tint.setRGB(light,light*1.16,light*1.36+.022)
        chips.setColorAt(chips.count,tint)
        chips.setMatrixAt(chips.count++,compose.matrix)
      }
    }
    chips.visible=chips.count>0
    if(chips.visible)chips.instanceMatrix.needsUpdate=chips.instanceColor.needsUpdate=true
  }
  reset(){
    this.begin()
    this.#bursts.length=0
    for(const mesh of [this.#mirror,this.#chips])if(mesh)mesh.visible=false
  }
  dispose(){
    this.reset()
    this.#mirror?.material.uniforms.silhouette.value.dispose()
    for(const mesh of [this.#mirror,this.#chips])if(mesh){
      mesh.removeFromParent()
      mesh.material.dispose()
      mesh.geometry.dispose()
      mesh.dispose()
    }
  }
}
