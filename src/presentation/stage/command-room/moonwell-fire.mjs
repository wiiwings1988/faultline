import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn,Loop,If,Discard,abs,attribute,exp,float,length,mat3,max,min,mix,modelViewMatrix,normalize,
  cameraProjectionMatrix,positionGeometry,positionLocal,positionViewDirection,sign,
  sin as wave,smoothstep,texture3D,uniform,varying,vec2,vec3,vec4,
} from 'three/tsl'
import {VolumeAsset} from '../../effects/volume-asset.mjs'
import {ensureNodeMaterial,getBaseEmissive} from '../../models/tsl-node-material.mjs'

const {sin}=Math

function halo(parent,map,color,size){
  const glow=new T.Sprite(new T.SpriteMaterial({
    color,map,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
  }))
  glow.scale.setScalar(size)
  parent.add(glow)
  return glow
}

export function radiance(){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=96
  const ctx=canvas.getContext('2d'),g=ctx.createRadialGradient(48,48,0,48,48,48)
  for(const [r,c] of [[0,'#fff'],[.13,'#ffffffa0'],[.36,'#ffffff40'],[.72,'#ffffff0c'],[1,'#fff0']])g.addColorStop(r,c)
  ctx.fillStyle=g
  ctx.fillRect(0,0,96,96)
  return new T.CanvasTexture(canvas)
}

// The animated volume belongs only to the eyes.
function fireMaterial(size,side,accumulate){
  const entry=varying(positionGeometry,'vFelEntry')
  const ray=varying(mat3(modelViewMatrix).inverse().mul(positionViewDirection.negate()),'vFelRay')
  const mirror=vec3(side,1,1),span=vec3(size.x,size.y,size.z)
  const color=Fn(()=>{
    const d=normalize(ray)
    const exit=vec3(.5).sub(sign(d).mul(entry)).div(max(abs(d),vec3(.00001)))
    const step=min(exit.x,min(exit.y,exit.z)).div(16)
    const pos=entry.add(d.mul(step.mul(.5))).toVar()
    const dist=length(d.mul(span)).mul(step)
    const sum=vec4(0).toVar()
    Loop(16,()=>{
      const p=pos.mul(mirror).add(.5)
      accumulate(p,span,dist,sum)
      pos.addAssign(d.mul(step))
    })
    If(sum.a.lessThan(.006),()=>{Discard()})
    return vec4(sum.rgb.div(max(sum.a,.006)),sum.a)
  })()
  const mat=new MeshBasicNodeMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,
  })
  mat.colorNode=color.rgb
  mat.opacityNode=color.a
  return mat
}

export function eyeFire(head,resources){
  const volume=new VolumeAsset(64)
  resources.owned.add(volume.field)
  resources.owned.add(volume.box)
  const map=radiance(),time=uniform(0),gust=uniform(0),power=uniform(1)
  const eyes=[-1,1].map(s=>{
    const glow=halo(head,map,0x60ff3a,3.25)
    glow.position.set(.94*s,1.035,3.72)
    const core=new T.Mesh(new T.SphereGeometry(1,16,8),new T.MeshBasicMaterial({color:0xd8ff8c}))
    core.position.set(.94*s,1.04,3.52)
    core.rotation.set(0,s*.52,s*.39,'YXZ')
    core.scale.set(.66,.127,.116)
    head.add(core)

    // Curl around the temples. The wind stretches the leeward stream
    // while the other curls upwards. Taper before reaching the hair.
    const size=new T.Vector3(s>0?6.1:4.6,3.3,3.2)
    const noise=texture3D(volume.field)
    const material=fireMaterial(size,s,(p,span,dist,sum)=>{
      const u=p.x.sub(.07)
      const drift=vec3(u.mul(1.29).sub(time.mul(.82)),p.yz.mul(.72))
      const curl=noise.sample(drift.add(.36*s)).level(0).rgb.sub(.5)
      const fine=noise.sample(drift.mul(2.6).add(curl.mul(.78)).add(time.mul(.16))).level(0).r
      const rise=u.mul(.31).add(u.pow2().mul(gust.mul(-.42*s).add(.12)))
        .add(wave(u.mul(11).sub(time.mul(4)).add(s)).mul(u).mul(.28))
      const centre=vec2(float(.406).add(rise.mul(.43)),float(.58).sub(u.mul(.31)))
      const local=p.yz.sub(centre).mul(span.yz).add(curl.yz.mul(u.mul(1.75).add(.18)))
      const r=length(local)
      const fade=smoothstep(-.06,.045,u).mul(float(1).sub(smoothstep(.36,.91,u)))
      const thickness=float(.39).add(u.mul(.37)).add(fine.sub(.5).mul(.55))
      const mist=smoothstep(0,.48,thickness.sub(r).add(.14)).mul(fade)
      const filament=exp(r.mul(-7)).mul(fade)
      const density=mist.mul(1.75).add(filament.mul(3)).mul(power)
      const alpha=float(1).sub(exp(density.mul(dist).negate()))
      const hue=mix(vec3(.018,.52,.17),vec3(.48,2.1,.38),filament)
      sum.addAssign(vec4(hue,1).mul(alpha).mul(float(1).sub(sum.a)))
    })
    const wake=new T.Mesh(volume.box,material)
    wake.scale.copy(size)
    wake.position.set((.94+.43*size.x)*s,1.35,3.33)
    head.add(wake)
    return glow
  })
  const light=new T.PointLight(0x74ff39,1.55,2.6,1.6)
  light.position.set(0,1.06,4.34)
  head.add(light)
  return (t,wind,snarl)=>{
    time.value=t
    gust.value=wind
    power.value=.83+.31*snarl+.12*sin(t*4.2)
    light.intensity=1.44*power.value
    for(const glow of eyes)glow.material.opacity=.57*power.value
  }
}

// Grow both crescents from the previous display scale. The inverse
// compensation at the hilt keeps the grip and guard fitted to the hand.
const bladeEnlargement=1.3
export const bladeScale=.56*bladeEnlargement
const guard=3.35,transition=13.5,extra=1/bladeScale-1
const gripScale=z=>1+extra*(1-T.MathUtils.smoothstep(Math.abs(z),guard,guard+transition))

function fitHilt(mesh,weapon){
  const bind=mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(weapon)]
  const pivot=new T.Vector3().setFromMatrixPosition(bind.clone().invert())
    .applyMatrix4(mesh.bindMatrix.clone().invert())
  const {position,normal}=mesh.geometry.attributes
  const p=new T.Vector3(),n=new T.Vector3()
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i).sub(pivot)
    const factor=gripScale(p.z)
    if(factor===1)continue
    // Inverse transpose of the varying profile, preserving normal seams.
    const u=T.MathUtils.clamp((Math.abs(p.z)-guard)/transition,0,1)
    const slope=-Math.sign(p.z)*extra*6*u*(1-u)/transition
    n.fromBufferAttribute(normal,i)
    n.z-=slope*p.dot(n)/(factor+slope*p.z)
    n.normalize()
    p.multiplyScalar(factor).add(pivot)
    position.setXYZ(i,p.x,p.y,p.z)
    normal.setXYZ(i,n.x,n.y,n.z)
  }
  position.needsUpdate=normal.needsUpdate=true
  return pivot
}

// Cutting edges from Edem's blade sections, in weapon space. Both hands
// share these contours; the right weapon is mirrored on the local X axis.
const edges=[
  [[.25,-5.58,-9.8],[-.9,-5.6,-13.5],[-3.1,-5.1,-18],[-4.4,-4.6,-20],
    [-6.9,-3.2,-23.2],[-8.8,-1.8,-25],[-11.5,.54,-26.3],[-14.55,4.22,-26.72]],
  [[5.5,-2,9.5],[5.9,-.4,13.4],[5.8,1.8,17.9],[5.6,3.1,20],[4.8,5.8,23.2],
    [3.7,7.9,25.1],[1.65,11.23,26.54],[-1.11,14.62,26.98]],
]

// The guard stays metallic. Follow each curved bevel from the warmer
// root through emerald to a cool jade tip. Use the same linear colours
// for the lit steel and the optical halo, with no moving flame layer.
const rootLight=new T.Color(1.32,1.85,.105)
const greenLight=new T.Color(.085,1.25,.061)
const tipLight=new T.Color(.057,.88,.51)
function tint(u){
  return rootLight.clone().lerp(greenLight,T.MathUtils.smoothstep(u,.19,.55))
    .lerp(tipLight,T.MathUtils.smoothstep(u,.64,.98))
}

function edgeHalo(weapon,curves){
  // Depth-tested optical falloff sampled along the physical cutting edge.
  // The camera-facing offsets don't change the mesh or hide the guard.
  const positions=[],colors=[],radii=[]
  for(const curve of curves){
    const n=32
    for(let i=0;i<=n;i++){
      const u=i/n
      const p=curve.getPointAt(u),color=tint(u)
      const fade=T.MathUtils.smoothstep(u,0,.18)
      positions.push(p.x,p.y,p.z)
      colors.push(color.r*fade,color.g*fade,color.b*fade)
      // Halo widths are in view space and do not inherit the weapon scale.
      radii.push((3.15-.85*u)*bladeEnlargement)
    }
  }
  const base=new T.PlaneGeometry(1,1)
  const g=new T.InstancedBufferGeometry()
  g.index=base.index
  g.setAttribute('position',base.attributes.position)
  g.setAttribute('centre',new T.InstancedBufferAttribute(new Float32Array(positions),3))
  g.setAttribute('hue',new T.InstancedBufferAttribute(new Float32Array(colors),3))
  g.setAttribute('spread',new T.InstancedBufferAttribute(new Float32Array(radii),1))
  g.instanceCount=radii.length
  const mat=new MeshBasicNodeMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,
  })
  const centre=attribute('centre','vec3'),spread=attribute('spread','float')
  const local=varying(positionLocal.xy,'vGlaiveQuad')
  mat.vertexNode=Fn(()=>{
    const p=modelViewMatrix.mul(vec4(centre,1))
    return cameraProjectionMatrix.mul(vec4(p.xy.add(positionLocal.xy.mul(spread)),p.z.add(.045),p.w))
  })()
  const r=length(local).mul(2)
  mat.colorNode=varying(attribute('hue','vec3'),'vGlaiveHue')
  mat.opacityNode=exp(r.pow2().mul(-4.8)).mul(.105).mul(float(1).sub(smoothstep(.74,1,r)))
  const halo=new T.Mesh(g,mat)
  halo.frustumCulled=false
  weapon.add(halo)
}

export function lightGlaive(mesh,weapon,side){
  const pivot=fitHilt(mesh,weapon)
  const curves=edges.map(points=>new T.CatmullRomCurve3(
    points.map(([x,y,z])=>new T.Vector3(side*x,y,z).multiplyScalar(gripScale(z)))))
  const samples=curves.map(curve=>curve.getSpacedPoints(48))
  const {position}=mesh.geometry.attributes
  const emission=new T.BufferAttribute(new Float32Array(3*position.count),3)
  const point=new T.Vector3()
  for(let i=0;i<position.count;i++){
    point.fromBufferAttribute(position,i).sub(pivot)
    const mask=T.MathUtils.smoothstep(Math.abs(point.z),9.5,14.8)
    if(!mask)continue
    const path=samples[point.z<0?0:1]
    let nearest=Infinity,index=0
    for(let j=0;j<path.length;j++){
      const d=point.distanceToSquared(path[j])
      if(d<nearest){nearest=d;index=j}
    }
    const bevel=1-T.MathUtils.smoothstep(Math.sqrt(nearest),.14,2.8)
    const color=tint(index/(path.length-1)).multiplyScalar(mask*(.14+.67*bevel))
    emission.setXYZ(i,color.r,color.g,color.b)
  }
  mesh.geometry.setAttribute('bevelLight',emission)
  const source=mesh.material,m=mesh.material=ensureNodeMaterial(source)
  m.emissiveIntensity=.8
  m.emissiveNode=getBaseEmissive(m).add(attribute('bevelLight','vec3'))
  if(source!==m)source.dispose()
  edgeHalo(weapon,curves)
  const gleam=new T.PointLight(0xb6ff46,5.4,6.5,1.65)
  curves[0].getPointAt(.3,gleam.position)
  weapon.add(gleam)
}
