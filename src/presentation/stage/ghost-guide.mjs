import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn,
  If,
  abs,
  attribute,
  cos,
  float,
  fract,
  fwidth,
  max,
  min,
  mix,
  select,
  smoothstep,
  sqrt,
  step,
  uniform,
  uv,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {D} from '../../domain/shared.ts'
import {GHOST, ghostDirection} from '../../units/ghost.ts'
import {RENDER_ORDER} from '../render-order.mjs'
import {applyTacticalGroundDepthBias} from './selection-rings.mjs'

// One draw call for the selected squad. Leave the close blind zone unpainted.
const slices=32, bands=18, stride=(slices+1)*(bands+1)

function createGhostGuideMaterial(){
  const innerRadius=uniform(GHOST.minRange)
  const outerRadius=uniform(GHOST.range)
  const soloSight=uniform(D.sc2_ghost.sight)
  const halfArc=uniform(GHOST.halfAngle)
  const density=uniform(1)

  const polar=varying(uv(),'vGhostGuidePolar')
  const state=varying(attribute('status','vec4'),'vGhostGuideState')

  const shade=Fn(()=>{
    const radius=mix(innerRadius,outerRadius,polar.y)
    const angle=polar.x.mul(2.0).sub(1.0).mul(halfArc)
    const across=radius.mul(angle)
    const aa=max(0.38,fwidth(radius).add(radius.mul(fwidth(angle))).mul(0.5))
    const rim=outerRadius.sub(radius).div(aa)
    const blind=radius.sub(innerRadius).div(aa)
    const flank=halfArc.sub(abs(angle)).mul(radius).div(aa)
    const edge=min(rim,min(blind,flank))
    const border=float(1.0).sub(smoothstep(1.0,2.2,edge))
    const signal=float(1.0).sub(smoothstep(0.28,0.38,abs(fract(across.div(14.0)).sub(0.5))))
    const ticks=step(0.78,fract(polar.x.mul(16.0).add(0.89))).mul(float(1.0).sub(smoothstep(4.0,7.0,rim)))
    const sight=abs(angle.sub(state.z)).mul(radius).div(aa)
    const line=float(1.0).sub(smoothstep(0.4,1.28,sight)).mul(smoothstep(0.0,0.16,polar.y))
    const mark=abs(radius.sub(innerRadius).sub(30.0).add(abs(across).mul(0.75))).div(aa)
    const chevron=float(1.0).sub(smoothstep(0.8,2.45,mark)).mul(float(1.0).sub(smoothstep(9.0,12.0,abs(across))))

    const isPreview=state.x.lessThan(0.5)
    const color=select(isPreview,vec3(0.21,0.86,1.0),vec3(0.38,0.99,0.75)).toVar()
    const alpha=select(isPreview,float(0.17),float(0.085)).mul(density).toVar()
    const ink=max(border,ticks).toVar()

    // The last band is still in range, but spotting there needs other
    // vision. Keep a single solid outer limit and leave the blind zone clear.
    const beyondSight=smoothstep(soloSight.sub(aa),soloSight.add(aa),radius)
    const stripe=float(0.5).add(cos(across.add(radius).mul(0.48)).mul(0.5))
    alpha.addAssign(beyondSight.mul(smoothstep(0.48,0.9,stripe)).mul(0.14).mul(density))
    ink.assign(max(ink,float(1.0).sub(smoothstep(1.8,3.4,rim))))

    If(blind.lessThan(3.0).and(flank.greaterThan(2.0)),()=>{
      color.assign(vec3(1.0,0.65,0.18))
      ink.mulAssign(signal)
    })

    const isDeploy=abs(state.x.sub(1.0)).lessThan(0.25)
    const isPack=abs(state.x.sub(3.0)).lessThan(0.25)
    If(isDeploy.or(isPack),()=>{
      const filled=float(1.0).sub(smoothstep(state.y.sub(0.003),state.y.add(0.003),polar.x))
      If(rim.lessThan(6.0),()=>{
        ink.assign(max(ink.mul(0.4),filled))
      })
      color.assign(mix(vec3(0.48,0.53,0.6),color,filled))
      If(isPack,()=>{
        color.assign(vec3(0.94,0.69,0.34))
      })
    })

    If(state.w.greaterThan(0.0),()=>{
      const fill=float(1.0).sub(smoothstep(state.w.sub(0.005),state.w.add(0.005),polar.y))
      color.assign(mix(color,vec3(1.0,0.85,0.37),fill.mul(line)))
      ink.assign(max(ink,line.mul(float(0.36).add(fill.mul(0.64)))))
    })

    ink.assign(max(ink,chevron))
    alpha.assign(max(alpha,ink.mul(select(isPreview,float(0.96),float(0.84))).mul(max(0.64,sqrt(density)))))
    return vec4(color,alpha)
  })

  const out=shade().toVar()
  const material=applyTacticalGroundDepthBias(new MeshBasicNodeMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
  }),6.8)
  material.colorNode=out.rgb
  material.opacityNode=out.a
  return {material,density}
}

function build(capacity){
  const geometry=new T.BufferGeometry()
  const indices=[],uv=[]
  for(let n=0;n<capacity;n++){
    for(let j=0;j<=bands;j++)for(let i=0;i<=slices;i++){
      uv.push(i/slices,j/bands)
      if(j===bands||i===slices)continue
      const a=n*stride+j*(slices+1)+i,b=a+slices+1
      indices.push(a,a+1,b,b,a+1,b+1)
    }
  }
  geometry.setIndex(indices)
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  for(const [key,size] of [['position',3],['status',4]]){
    geometry.setAttribute(key,new T.BufferAttribute(new Float32Array(size*capacity*stride),size).setUsage(T.DynamicDrawUsage))
  }
  return geometry
}

export class GhostGuide {
  constructor(scene){
    this.scene=scene
    this.uDensity=null
  }
  reserve(count){
    if(!this.mesh){
      const {material,density}=createGhostGuideMaterial()
      this.uDensity=density
      const mesh=this.mesh=new T.Mesh(build(T.MathUtils.ceilPowerOfTwo(count)),material)
      mesh.name='ghost.watch-sectors'
      mesh.frustumCulled=false
      mesh.renderOrder=RENDER_ORDER.GROUND_GUIDE
      this.scene.add(mesh)
    }else if(this.mesh.geometry.attributes.position.count<count*stride){
      this.mesh.geometry.dispose()
      this.mesh.geometry=build(T.MathUtils.ceilPowerOfTwo(count))
    }
  }
  draw(selection,cursor,heightAt,viewerTeam=0){
    if(this.mesh)this.mesh.visible=false
    const standing=cursor?selection.filter(e=>e.team===viewerTeam && e.ghostKit && !e.ghost):[]
    const yaw=cursor?ghostDirection(standing,cursor.x,cursor.y):undefined
    const sectors=selection.filter(e=>e.team===viewerTeam && (e.ghost || (yaw!==undefined && e.ghostKit)))
    if(!sectors.length)return
    this.reserve(sectors.length)
    const {mesh}=this
    mesh.visible=true
    this.uDensity.value=1/Math.sqrt(sectors.length)
    const {position,status}=mesh.geometry.attributes
    let k=0
    for(const e of sectors){
      const g=e.ghost,dir=g?.direction??yaw
      const mode=!g?0:g.phase==='deploy'?1:g.phase==='prone'?2:3
      const progress=mode===3?1-g.progress:g?.progress??0
      const aim=g?Math.atan2(Math.sin(g.aim-dir),Math.cos(g.aim-dir)):0
      for(let i=0;i<=slices;i++){
        const angle=dir+(i/slices*2-1)*GHOST.halfAngle
        const dx=Math.cos(angle),dy=Math.sin(angle)
        for(let j=0;j<=bands;j++){
          const r=GHOST.minRange+(GHOST.range-GHOST.minRange)*j/bands
          const x=e.x+dx*r,y=e.y+dy*r
          const at=k+j*(slices+1)+i
          position.setXYZ(at,x,(heightAt?.(x,y)??0)+1.45,y)
          status.setXYZW(at,mode,progress,aim,g?.focus??0)
        }
      }
      k+=stride
    }
    position.needsUpdate=status.needsUpdate=true
    mesh.geometry.setDrawRange(0,sectors.length*bands*slices*6)
  }
  dispose(){
    if(!this.mesh)return
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh=null
  }
}
