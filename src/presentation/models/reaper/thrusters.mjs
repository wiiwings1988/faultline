import {BoxGeometry,Color,Float32BufferAttribute,InstancedMesh,LatheGeometry,
  Matrix4,Mesh,MeshStandardMaterial,Quaternion,ShaderMaterial,Vector2,Vector3} from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'
import {JetDust} from './jet-dust.mjs'

// One draw for three jets and the two soft volumes at the ground.
const vertexShader=`
  varying vec3 entry, ray;
  varying float jetSpan;
  uniform vec2 bootCut;
  void main(){
    jetSpan=gl_InstanceID==0?1.:(gl_InstanceID==1?bootCut.x:bootCut.y);
    if(gl_InstanceID>=3)jetSpan=-1.;
    mat4 mv=modelViewMatrix*instanceMatrix;
    vec4 eye=mv*vec4(position,1.);
    vec3 d=isOrthographic?vec3(0.,0.,-1.):eye.xyz;
    ray=(inverse(mv)*vec4(d,0.)).xyz;
    entry=position;
    gl_Position=projectionMatrix*eye;
  }`
const fragmentShader=`
  varying vec3 entry, ray;
  varying float jetSpan;
  uniform vec3 tint;
  uniform float clock;
  vec4 plume(){
    vec3 d=normalize(ray);
    vec3 edge=mix(vec3(-1.,-1.,0.),vec3(1.),step(vec3(0.),d));
    vec3 span=abs(edge-entry)/max(abs(d),vec3(.00001));
    float distanceInside=min(span.x,min(span.y,span.z));
    if(jetSpan<0.){
      vec3 q=entry+d*(distanceInside*.5);
      float heat=exp(-5.2*dot(q.xy,q.xy));
      return vec4(mix(tint,vec3(1.),heat*.46),heat*.58*min(1.,distanceInside));
    }
    float stepSize=distanceInside*.1;
    vec3 p=entry+d*(stepSize*.5);
    float hot=0., fuel=0., haze=0.;
    for(int i=0;i<10;i++){
      // Short boots-to-ground gaps cut the flame at the contact plane.
      // Keep the bright portion of the original jet instead of shrinking it.
      float z=p.z*jetSpan;
      float pulse=sin(31.*z-37.*clock);
      vec2 bend=z*z*vec2(sin(16.*z-26.*clock),cos(22.*z-33.*clock))*.115;
      vec2 uv=p.xy+bend;
      // Soften the last part of a jet intercepted by the floor. Do not
      // terminate the bright core on the plane of the contact glow.
      float tip=jetSpan<1.?1.-smoothstep(.76,1.,p.z):1.;
      float fall=(1.-smoothstep(.2,1.,z))*tip;
      // Keep the source narrow at the metal lip, flare just behind it.
      float w=.47*(1.-.76*z+.06*pulse)*mix(.46,1.,smoothstep(0.,.16,z));
      float r2=dot(uv,uv)/(w*w);
      hot+=exp(-4.6*r2)*(1.-smoothstep(.12,.72,z))*tip;
      fuel+=exp(-1.1*r2)*fall*(1.+.17*pulse);
      haze+=exp(-4.*dot(uv,uv))*fall;
      p+=d*stepSize;
    }
    float core=1.-exp(-hot*stepSize*7.);
    float glow=1.-exp(-(fuel*6.2+haze*1.08)*stepSize);
    return vec4(mix(tint*1.45,vec3(1.,1.,1.),core),glow);
  }
  void main(){
    gl_FragColor=plume();
    #include <colorspace_fragment>
  }`
const forward=new Vector3(0,0,1)
// Mount and vectoring pivot from the 01L study in 01M chest bone space.
const seat=new Vector3(-.035225,-.005728,-.237069)
const pivot=new Vector3(-.105441,-.005728,-.315400)

export class ThrusterKit {
  constructor(){
    const dark=0x39424c,steel=0x979999,bronze=0xad733e
    const profile=[[.04,0,dark],[.047,.1,steel],[.034,.14,dark],[.034,.55,dark],
      [.046,.59,steel],[.044,.7,dark],[.049,.73,bronze],[.049,.79,bronze],
      [.043,.82,dark],[.052,.9,steel],[.052,1,steel],[.04,1,steel],[.034,.9,dark],[0,.89,0x141a21]]
    const g=this.nozzle=new LatheGeometry(profile.map(([r,z])=>new Vector2(r,z)),12)
    const colors=[]
    for(let i=0;i<g.attributes.position.count;i++)colors.push(...new Color(profile[i%profile.length][2]).toArray())
    g.setAttribute('color',new Float32BufferAttribute(colors,3))
    g.rotateX(Math.PI/2)
    this.alloy=new MeshStandardMaterial({vertexColors:true,metalness:.67,roughness:.39})
    this.volume=new BoxGeometry(2,2,1).translate(0,0,.5)
  }
  dispose(){
    this.nozzle.dispose()
    this.alloy.dispose()
    this.volume.dispose()
  }
}

// Both suits share the aperture and the same three team-coloured volumes.
// Only the ground suit needs two extra instances for surface contact.
class JetSet {
  origin=new Vector3()
  dir=new Vector3()
  size=new Vector3()
  rot=new Quaternion()
  matrix=new Matrix4()
  constructor(kit,parent,tint,count){
    const collar=this.collar=new Mesh(kit.nozzle,kit.alloy)
    const jets=this.jets=new InstancedMesh(kit.volume,new ShaderMaterial({
      uniforms:{tint:{value:new Color(tint)},clock:{value:0},bootCut:{value:new Vector2(1,1)}},
      vertexShader,fragmentShader,transparent:true,depthWrite:false,depthTest:true,toneMapped:false
    }),count)
    collar.name='Reaper central nozzle'
    jets.name='Reaper thrust'
    jets.renderOrder=RENDER_ORDER.VFX_FLAME
    jets.frustumCulled=false
    jets.raycast=collar.raycast=()=>{}
    jets.visible=collar.visible=false
    parent.add(collar,jets)
  }
  mount(frame,base,hinge){
    this.origin.copy(hinge).applyMatrix4(frame).addScaledVector(this.dir,.12)
    this.collar.position.copy(base).applyMatrix4(frame)
    const shaft=this.size.subVectors(this.origin,this.collar.position)
    this.collar.scale.z=shaft.length()
    this.collar.quaternion.setFromUnitVectors(forward,shaft.normalize())
  }
  place(slot,radius,length){
    this.rot.setFromUnitVectors(forward,this.dir)
    // A closed port must still provide an invertible transform for the ray.
    const r=Math.max(.0001,radius)
    this.size.set(r,r,Math.max(.0001,length))
    this.jets.setMatrixAt(slot,this.matrix.compose(this.origin,this.rot,this.size))
  }
  dispose(){
    this.collar.removeFromParent()
    this.jets.removeFromParent()
    this.jets.material.dispose()
    this.jets.dispose()
  }
}

const flickerAt=t=>1+.054*Math.sin(43*t)+.031*Math.sin(79*t)
// 01L air mounts in the authored rig's thousandths of standing height.
const airSeat=new Vector3(0,150,118),airPivot=new Vector3(0,130,215)
const airSole=new Vector3(0,-87,49-.36*167)

export class FlightThrusters extends JetSet {
  inverse=new Matrix4()
  frame=new Matrix4()
  counter=new Quaternion()
  constructor(kit,root,tint){
    super(kit,root,tint,3)
    this.chest=root.getObjectByName('R001_Thorax')
    this.feet=['R007_Sole_R','R069_Sole_L'].map(name=>root.getObjectByName(name))
    this.collar.visible=true
  }
  relative(node){
    node.updateWorldMatrix(true,false)
    return this.frame.multiplyMatrices(this.inverse,node.matrixWorld)
  }
  update(time,drive,rise,turn=0){
    const {jets,dir,origin}=this
    const root=jets.parent
    root.updateWorldMatrix(true,false)
    this.inverse.copy(root.matrixWorld).invert()
    // Cancel the flight controller's bank and pitch for vertical exhaust.
    // The animated chest and boots still own the three points of origin.
    this.counter.copy(root.quaternion).invert()
    dir.set(-.1*turn,-.21-.42*rise,-1).normalize().applyQuaternion(this.counter)
    this.mount(this.relative(this.chest),airSeat,airPivot)
    const power=Math.max(drive,rise)
    jets.visible=power>.01
    if(!jets.visible)return
    jets.material.uniforms.clock.value=time
    const flicker=flickerAt(time)
    const thrust=power*(1+.28*Math.abs(turn))
    this.place(0,.234*Math.sqrt(thrust),(.8+.375*rise)*thrust*flicker)
    dir.set(0,-1,0).applyQuaternion(this.counter)
    const gain=power*(1+.26*Math.abs(turn)+.35*rise)
    for(let i=0;i<this.feet.length;i++){
      origin.copy(airSole).applyMatrix4(this.relative(this.feet[i]))
      this.place(i+1,.145*Math.sqrt(gain),.46*gain*flicker)
    }
    jets.instanceMatrix.needsUpdate=true
  }
}

export class Thrusters extends JetSet {
  groundPoint=new Vector3()
  constructor(kit,parent,chest,feet,tint,{volume,surfaceHeightAt}){
    super(kit,parent,tint,5)
    this.chest=chest
    this.volume=volume
    this.surfaceHeightAt=surfaceHeightAt
    this.pads=feet.map(({foot,ends:[heel,toe]},i)=>({
      foot,sign:i===0?-1:1,point:heel.clone().lerp(toe,.36),contact:new Vector3()
    }))
  }
  update(enabled,glide,time,height,windAt){
    const {collar,jets,origin,dir}=this
    collar.visible=enabled
    jets.visible=false
    if(!enabled){
      if(this.dust?.mesh.visible)this.dust.reset()
      return
    }
    const mount=this.chest.matrixWorld
    const pitch=.21+.09*(glide?.push??0)+.5*(glide?.brake??0)
    const yaw=glide?.yaw??0
    dir.set(-Math.sin(yaw)*Math.cos(pitch),-Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
    this.mount(mount,seat,pivot)
    if(!glide||!(glide.power>.001||height>.003)){
      this.dust?.update(time,windAt,this.pads,0)
      return
    }
    jets.visible=true
    jets.material.uniforms.clock.value=time
    const flicker=flickerAt(time)
    const bend=Math.abs(glide.corner)
    const thrust=glide.power*(1+.28*bend)
    // Preserve the one physical nozzle. Increase projected plume length
    // and radius independently so the white core clears the folded wings.
    this.place(0,.13*1.8*Math.sqrt(thrust),(.32+.15*glide.push)*2.5*thrust*flicker)
    const amount=Math.min(1,height/.105)
    const gain=1+.26*bend+.35*glide.push
    const reach=(.46+.13*glide.brake)*gain*amount*flicker
    const radius=.145*Math.sqrt(amount*gain)
    // The actor's frame already follows the slope. Roll and ankle pitch
    // move the outlets, never the direction of the vertical lift jets.
    dir.set(0,-1,0)
    if(this.surfaceHeightAt)jets.parent.updateWorldMatrix(true,false)
    const world=jets.parent.matrixWorld
    for(let i=0;i<2;i++){
      const pad=this.pads[i]
      origin.copy(pad.point).applyMatrix4(pad.foot.matrixWorld)
      // The tilted plane through the actor centre can miss the ground at
      // either boot on a ramp. Sample the visual surface in battlefield units.
      let floor=0
      if(this.surfaceHeightAt){
        const p=this.groundPoint.set(origin.x,0,origin.z).applyMatrix4(world)
        floor=(this.surfaceHeightAt(p.x,p.z)-p.y)/Math.max(.001,world.elements[5])
      }
      const gap=Math.max(0,origin.y-floor-.045)
      const length=Math.min(gap,reach)
      jets.material.uniforms.bootCut.value.setComponent(i,length/Math.max(.0001,reach))
      this.place(i+1,radius,length)
      pad.contact.set(origin.x,floor+.043,origin.z)
      // Air still reaches the ground after the raised knee's visible flame
      // fades. Ease down the response rather than pulsing with the flicker.
      pad.pressure=amount*Math.min(1,gap/.045)*Math.max(0,Math.min(1,1+(.46*gain-gap)/.22))
      origin.copy(pad.contact)
      origin.y+=.034
      this.place(i+3,radius*2.36*pad.pressure,.064*pad.pressure)
    }
    jets.instanceMatrix.needsUpdate=true
    const force=amount*(.68+.42*glide.push+.34*bend+.58*glide.brake)
    if(force>.08&&this.volume)this.dust??=new JetDust(this.volume,jets.parent)
    this.dust?.update(time,windAt,this.pads,force>.08?force:0)
  }
  dispose(){
    this.dust?.dispose()
    super.dispose()
  }
}
