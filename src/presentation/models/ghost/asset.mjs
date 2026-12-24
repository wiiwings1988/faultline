import * as T from 'three'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'
import {ghostLong,standingShot,collapse} from './takes.mjs'
import {releaseOldMantle} from './cape.mjs'
import {createGhostFabric,disposeGhostFabric} from './fabric.mjs'

// Vertex tint is the authored preview colour. The blue enamel group alone
// changes with the team; the six metal plates and amber glass stay independent.
function palette(source,team,hidden) {
  const m=source.clone()
  m.vertexColors=true
  m.envMapIntensity=.72
  if(hidden){
    m.transparent=true
    m.opacity=.42
    m.depthWrite=false
    m.forceSinglePass=true
  }
  m.customProgramCacheKey=()=>'ghost-01a-alloy'
  m.onBeforeCompile=shader=>{
    shader.uniforms.suitTint={value:new T.Color(team===1?0xff3419:0x1265ff)}
    shader.vertexShader='attribute vec4 ghostCoat; varying vec4 vGhostCoat;\n'+shader.vertexShader
      .replace('#include <color_vertex>','#include <color_vertex>\n vGhostCoat=ghostCoat;')
    shader.fragmentShader='uniform vec3 suitTint; varying vec4 vGhostCoat;\n'+shader.fragmentShader
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor*vGhostCoat.x,.15,.96);
        metalnessFactor*=vGhostCoat.y*.78;
        if (vGhostCoat.z>1.5) totalEmissiveRadiance=vec3(.88,.24,.014);
        else if (vGhostCoat.z>.5) {
          diffuseColor.rgb=suitTint*clamp(diffuseColor.b*2.32,.24,1.);
          totalEmissiveRadiance=.11*suitTint;
        }`)
  }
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
      t?.dispose();t?.image?.close?.()
    }
    this.geometry.dispose()
    this.bind.dispose()
  }
}
