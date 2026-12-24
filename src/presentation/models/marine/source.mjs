// Default authored marine. PLACEHOLDER_SC2 supplies unretargeted joint
// transforms and tracks only. Neither the old field rig nor the reference
// model is needed to build or load the custom suit.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {Forefeet,prepareForefeet} from './forefoot.mjs'
import {profile} from './b2-motion.mjs'

const sockets={BoneSpine02:'Chassis',BoneHead:'Helmet',BoneArmR:'Shoulder_R',BoneArmL:'Shoulder_L',Ref_Weapon:'Muzzle'}
const actions={Stand:'Idle',Walk:'Walk',Attack:'Basic',Death:'Fall'}
const fieldName=(name,death)=>death?'Death_'+name:(sockets[name]??name)

// The live and death files have different rest transforms, including their
// Root parent. Preserve both instead of substituting a live default for a
// property omitted by a death track. Only the binding paths need aliases.
function armature(group,profile,death){
  const basis=new T.Group()
  basis.matrixAutoUpdate=false
  basis.matrix.fromArray(profile.parent)
  group.add(basis)
  const joints=new Map()
  for(const j of profile.joints){
    const bone=new T.Bone()
    bone.name=fieldName(j.name,death)
    bone.position.fromArray(j.position)
    bone.quaternion.fromArray(j.quaternion)
    bone.scale.fromArray(j.scale)
    const parent=j.parent?joints.get(j.parent):basis
    parent.add(bone)
    joints.set(j.name,bone)
  }
  return profile.clips.map(({name,duration,tracks})=>T.AnimationClip.parse({
    name:actions[name],duration,uuid:'marine12-'+name,
    tracks:tracks.map(track=>{
      const [node,property]=track.name.split('.')
      return {...track,name:fieldName(node,death)+'.'+property}
    })
  }))
}

function layers(scene){
  const batches=new Map(),skins=new Set()
  scene.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return
    const {material,geometry,skeleton}=mesh
    if(!batches.has(material))batches.set(material,[])
    batches.get(material).push(geometry)
    skins.add(skeleton)
  })
  const skin=skins.values().next().value
  const surfaces=[]
  for(const [material,parts] of batches){
    const geometry=parts.length===1?parts[0]:mergeGeometries(parts)
    if(!geometry)throw Error('机枪兵 12 B2 合批失败 '+material.name)
    if(parts.length>1)for(const g of parts)g.dispose()
    surfaces.push({geometry,material})
  }
  for(const original of skins)original.dispose()
  return {surfaces,names:skin.bones.map(b=>b.name),inverses:skin.boneInverses}
}

class MarineB2 {
  variant='12b2'
  rig=new T.Group()
  palettes=new Map()
  constructor(scene,profile,enableToes,premergedLayers){
    if(enableToes&&!premergedLayers){
      // Weights are common to the entire army. Only the two additional
      // joint transforms are actor-specific. Leave the disk GLB unchanged.
      const {specs,changes}=prepareForefeet(scene,profile.boots)
      this.toes=specs
      for(const {mesh,geometry,original} of changes){
        mesh.geometry=geometry
        original.dispose()
      }
    }
    Object.assign(this,premergedLayers??layers(scene))
    this.geometry=this.surfaces[0].geometry
    this.motionSource=profile.motionSource
    this.clips=[...armature(this.rig,profile.live,false),...armature(this.rig,profile.fall,true)]
    for(const {side,frame,sole} of profile.boots){
      const anchor=new T.Bone()
      anchor.name='Boot_'+side
      anchor.userData.sole=sole
      anchor.matrixAutoUpdate=false
      anchor.matrix.fromArray(frame)
      this.rig.getObjectByName('BoneFoot'+side).add(anchor)
    }
  }
  static async createAsync(scene,profile,enableToes){
    const yieldFrame=()=>typeof requestAnimationFrame==='function'
      ?new Promise(resolve=>requestAnimationFrame(()=>resolve()))
      :Promise.resolve()
    let toes=undefined
    if(enableToes){
      const {specs,changes}=prepareForefeet(scene,profile.boots)
      toes=specs
      for(const {mesh,geometry,original} of changes){
        mesh.geometry=geometry
        original.dispose()
      }
      await yieldFrame()
    }
    const merged=layers(scene)
    await yieldFrame()
    const inst=new MarineB2(scene,profile,false,merged)
    if(toes)inst.toes=toes
    return inst
  }
  bindNative(rig){
    // Use B2's authored joint order and inverse binds, regardless of the
    // traversal order of the two source rigs. Boot markers have no vertices.
    const boots=['Boot_R','Boot_L'].map(name=>rig.getObjectByName(name))
    const ordered=death=>this.names.map(name=>{
      const joint=rig.getObjectByName(fieldName(name,death))
      if(!joint)throw Error('机枪兵 12 B2 缺少关节 '+name)
      return joint
    })
    const live=ordered(false),fallen=ordered(true)
    if(this.toes){
      const toes=new Forefeet(this.toes,live,this.inverses,boots)
      return {skin:toes.skin,toes,fall:()=>toes.transfer(fallen,boots)}
    }
    const skin=new T.Skeleton(live.concat(boots),[...this.inverses,new T.Matrix4(),new T.Matrix4()])
    return {skin,fall(){skin.bones=fallen.concat(boots)}}
  }
  palette(team){
    if(!this.palettes.has(team)){
      const [first,...additional]=this.surfaces.map(({geometry,material})=>{
        if(team&&material.userData.playerColor){
          material=material.clone()
          material.color.setHex(0xe43724)
        }
        return {geometry,material}
      })
      this.palettes.set(team,{suit:first.material,additional})
    }
    return this.palettes.get(team)
  }
  dispose(){
    const materials=new Set()
    for(const {material,geometry} of this.surfaces){
      materials.add(material)
      geometry.dispose()
    }
    for(const {suit,additional} of this.palettes.values()){
      materials.add(suit)
      for(const item of additional)materials.add(item.material)
    }
    for(const material of materials)material.dispose()
    this.palettes.clear()
  }
}

export async function loadMarine(){
  const yieldFrame=()=>typeof requestAnimationFrame==='function'
    ?new Promise(resolve=>requestAnimationFrame(()=>resolve()))
    :Promise.resolve()
  const {default:sculpt}=await import('../packs/marine-12-b2-glb.ts')
  const ab=sculpt.byteOffset===0&&sculpt.byteLength===sculpt.buffer.byteLength?sculpt.buffer:sculpt.slice().buffer
  const {scene}=await new GLTFLoader().parseAsync(ab,'')
  await yieldFrame()
  return MarineB2.createAsync(scene,profile,new URLSearchParams(location.search).get('toe')==='1')
}
