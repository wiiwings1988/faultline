// Only selected by the explicit producer review build. The regular match
// never imports this file or any of the inspection meshes.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import sculpt from '../../../../assets/units/marine/11/Marine-11-High.glb'
import {loadMarine as loadLow} from './source.mjs'

const aliases={BoneSpine02:'Chassis',BoneHead:'Helmet',BoneFootL:'Boot_L',BoneFootR:'Boot_R'}
const fieldName=name=>aliases[name]??name

function skeleton(profile){
  const bones=new Map()
  for(const joint of profile.joints){
    const bone=new T.Bone()
    bone.name=fieldName(joint.name)
    bone.position.fromArray(joint.translation)
    bone.quaternion.fromArray(joint.rotation)
    if(joint.name.startsWith('BoneFoot'))bone.userData.sole=[.256,-.374,.475,.55]
    if(joint.parent)bones.get(joint.parent).add(bone)
    bones.set(joint.name,bone)
  }
  const clips=profile.clips.map(({name,times,tracks})=>{
    const channels=tracks.map(track=>{
      const path=fieldName(track.name)
      const values=track.values.flat()
      return track.path==='rotation'
        ?new T.QuaternionKeyframeTrack(path+'.quaternion',times,values)
        :new T.VectorKeyframeTrack(path+'.position',times,values)
    })
    return new T.AnimationClip(name,times.at(-1),channels)
  })
  return {rig:bones.get('Root'),bones,clips}
}

// Rigid transforms only. Keep the original UV sets, vertex colours, normal
// scales, crest, scratches and alloy chips. Group by actual material object
// to share geometry between units and keep one material per casualty mesh.
function armour(scene,profile,bones,rig){
  const order=new Map(),groups=new Map()
  rig.traverse(bone=>order.set(bone,order.size))
  const parts=new Map(scene.children.map(part=>[part.name,part]))
  scene.updateMatrixWorld(true)
  for(const joint of profile.joints){
    const index=order.get(bones.get(joint.name))
    const inverse=new T.Matrix4().fromArray(joint.inverse)
    for(const name of joint.parts){
      const part=parts.get(name)
      if(!part)throw Error('机枪兵高模缺少装配件 '+name)
      parts.delete(name)
      part.traverse(mesh=>{
        if(!mesh.isMesh)return
        const {geometry:g,material}=mesh
        g.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld))
        const count=g.attributes.position.count
        const ids=new Uint16Array(4*count),weights=new Float32Array(4*count)
        for(let i=0;i<ids.length;i+=4){ids[i]=index;weights[i]=1}
        g.setAttribute('skinIndex',new T.BufferAttribute(ids,4))
        g.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
        if(!groups.has(material))groups.set(material,[])
        groups.get(material).push(g)
      })
    }
  }
  if(parts.size)throw Error('机枪兵高模存在未绑定部件 '+[...parts.keys()].join(', '))
  const layers=[]
  for(const [material,geometries] of groups){
    const geometry=geometries.length===1?geometries[0]:mergeGeometries(geometries)
    if(!geometry)throw Error('机枪兵高模材质合批失败 '+material.name)
    if(geometries.length>1)for(const g of geometries)g.dispose()
    layers.push({material,geometry})
  }
  return layers
}

class ReviewAsset {
  constructor(scene,profile){
    const {bones,rig,clips}=skeleton(profile)
    this.rig=rig
    this.clips=clips
    this.layers=armour(scene,profile,bones,rig)
    this.geometry=this.layers[0].geometry
    this.palettes=new Map()
  }
  palette(team){
    if(!this.palettes.has(team)){
      const layers=this.layers.map(({geometry,material})=>{
        if(team&&material.userData.playerColor===true){
          material=material.clone()
          material.color.setHex(0xff3419)
        }
        return {geometry,material}
      })
      this.palettes.set(team,{suit:layers[0].material,additional:layers.slice(1)})
    }
    return this.palettes.get(team)
  }
  dispose(){
    const materials=new Set(),maps=new Set(),images=new Set()
    for(const {geometry,material} of this.layers){
      geometry.dispose()
      materials.add(material)
    }
    for(const {suit,additional} of this.palettes.values()){
      materials.add(suit)
      for(const layer of additional)materials.add(layer.material)
    }
    for(const material of materials){
      for(const value of Object.values(material))if(value?.isTexture)maps.add(value)
      material.dispose()
    }
    for(const map of maps){images.add(map.image);map.dispose()}
    for(const image of images)image?.close?.()
    this.palettes.clear()
  }
}

export async function loadMarine(){
  if(new URLSearchParams(location.search).get('marine')==='low')return loadLow()
  const {scene}=await new GLTFLoader().parseAsync(sculpt.buffer,'')
  return new ReviewAsset(scene,JSON.parse(__MARINE_REVIEW_RIG__))
}
