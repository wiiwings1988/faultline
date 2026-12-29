import * as T from 'three'
import {Fn, attribute, clamp, select, uniform, vec3, vec4} from 'three/tsl'
import {
  consumeBaseColor,
  ensureNodeMaterial,
  getBaseEmissive,
  getBaseMetalness,
  getBaseRoughness,
  setTslMeta,
} from '../tsl-node-material.mjs'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'
import {closeUnsharedBitmap} from '../../sc2/shared-textures.ts'
import {ghostLong,standingShot,collapse} from './takes.mjs'
import {releaseOldMantle} from './cape.mjs'
import {createGhostFabric,disposeGhostFabric} from './fabric.mjs'

// Vertex tint is the authored preview colour. The blue enamel group alone
// changes with the team; the six metal plates and amber glass stay independent.
function palette(source,team,hidden) {
  const cloned=source.clone()
  cloned.vertexColors=true
  cloned.envMapIntensity=.72
  if(hidden){
    cloned.transparent=true
    cloned.opacity=.42
    cloned.depthWrite=false
    cloned.forceSinglePass=true
  }
  const m=ensureNodeMaterial(cloned)
  if(m!==cloned)cloned.dispose()
  const suitTint=uniform(new T.Color(team===1?0xff3419:0x1265ff))
  const vCoat=attribute('ghostCoat','vec4')
  const baseColor=consumeBaseColor(m)
  const baseRough=getBaseRoughness(m)
  const baseMetal=getBaseMetalness(m)
  const baseEmis=getBaseEmissive(m)
  const isGlass=vCoat.z.greaterThan(1.5)
  const isEnamel=vCoat.z.greaterThan(0.5).and(isGlass.not())
  setTslMeta(m,{teamMaskNode:select(isEnamel,1,0)})
  m.colorNode=Fn(()=>{
    const enamelRgb=suitTint.mul(clamp(baseColor.b.mul(2.32),0.24,1.0))
    return vec4(select(isEnamel,enamelRgb,baseColor.rgb),baseColor.a)
  })()
  m.roughnessNode=clamp(baseRough.mul(vCoat.x),0.15,0.96)
  m.metalnessNode=baseMetal.mul(vCoat.y).mul(0.78)
  m.emissiveNode=select(isGlass,vec3(0.88,0.24,0.014),select(isEnamel,suitTint.mul(0.11),baseEmis))
  return attachBattleWeatherCoat(m,{structure:false,snowWeight:.22})
}

// Bone indices are stable across all clips. Each sampler writes into its
// own scratch result, which we consume synchronously, never store on an actor.
function makeClip(clip,slots,palms) {
  const tracks=clip.tracks.map(t=>{
    const i=t.name.lastIndexOf('.'), key=t.name.slice(0,i)
    return {slot:slots.get(key),field:t.name.slice(i+1),curve:t.createInterpolant()}
  })
  const temp=new T.Quaternion(),vec=new T.Vector3()
  return (bones,p,weight=1)=>{
    p=T.MathUtils.clamp(p,0,1)
    const t=p*clip.duration
    for(const {slot,field,curve} of tracks){
      const dest=bones[slot][field], value=curve.evaluate(t)
      if(weight>=1) dest.fromArray(value)
      else if(field==='quaternion')dest.slerp(temp.fromArray(value),weight)
      else dest.lerp(vec.fromArray(value),weight)
    }
    if(!palms)return 0
    const n=p*(palms.length-1),i=Math.min(palms.length-2,Math.floor(n))
    return T.MathUtils.lerp(palms[i],palms[i+1],n-i)
  }
}

function supports(mesh) {
  const a=mesh.geometry.attributes
  const dirs=[new T.Vector3(0,-1,0),new T.Vector3(0,1,0)]
  for(let i=0;i<18;i++){
    const t=i*2.39996,y=2*(i+.5)/18-1,r=Math.sqrt(1-y*y)
    dirs.push(new T.Vector3(r*Math.cos(t),y,r*Math.sin(t)))
  }
  const rows=mesh.skeleton.bones.map(()=>dirs.map(()=>({d:-Infinity,p:new T.Vector3()})))
  const p=new T.Vector3()
  for(let i=0;i<a.position.count;i++){
    const k=a.skinIndex.getX(i), row=rows[k]
    p.fromBufferAttribute(a.position,i).applyMatrix4(mesh.skeleton.boneInverses[k])
    for(let j=0;j<dirs.length;j++){
      const d=p.dot(dirs[j])
      if(d>row[j].d){row[j].d=d;row[j].p.copy(p)}
    }
  }
  return rows.map(row=>row.filter(v=>Number.isFinite(v.d)).map(v=>v.p))
}

export class GhostAsset {
  constructor({scene,animations}){
    const body=scene.getObjectByName('Ghost01A')
    const source=body.getObjectByProperty('isSkinnedMesh',true)
    this.geometry=source.geometry
    this.geometry.setAttribute('ghostCoat',this.geometry.getAttribute('_coat'))
    this.geometry.setAttribute('suitBind',this.geometry.getAttribute('position'))
    this.bind=source.skeleton
    this.slots=new Map(this.bind.bones.map((b,i)=>[b.name,i]))
    this.triangleDelta=releaseOldMantle(this)
    const woven=createGhostFabric()
    const hidden=woven.clone()
    hidden.transparent=true
    hidden.opacity=.42
    hidden.depthWrite=false
    hidden.forceSinglePass=true
    this.fabric=[woven,hidden].map(m=>attachBattleWeatherCoat(m,{snowWeight:.22}))
    this.paints=[0,1].map(i=>[palette(source.material,i,false),palette(source.material,i,true)])
    this.supports=supports(source)
    const takes=[ghostLong,standingShot,collapse].map(take=>T.AnimationClip.parse(take))
    const palms={...body.userData.palm,[collapse.name]:collapse.palm}
    this.clips=Object.fromEntries([...animations,...takes].map(c=>[c.name,makeClip(c,this.slots,palms[c.name])]))
    source.material.dispose()
  }
  dispose(){
    this.fabric[1].dispose()
    disposeGhostFabric(this.fabric[0])
    const {map,normalMap,roughnessMap,metalnessMap}=this.paints[0][0]
    for(const m of this.paints.flat())m.dispose()
    for(const t of new Set([map,normalMap,roughnessMap,metalnessMap])){
      t?.dispose();closeUnsharedBitmap(t?.source?.data ?? t?.image)
    }
    this.geometry.dispose()
    this.bind.dispose()
  }
}
