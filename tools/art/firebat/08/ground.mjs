// Author the contact curve on the actual 07 battle armour. No image decoding
// or scene playback is needed. A single translation goes on the suit root,
// leaving the timing, articulated motion and planar travel of Death intact.
import {readFile} from 'node:fs/promises'
import {registerHooks} from 'node:module'
import {Texture,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {FirebatPose} from '../../../../src/presentation/models/firebat/retarget.mjs'

async function lowSuit(){
  const hooks=registerHooks({resolve(id,ctx,next){
    if(id.endsWith('/leg-parts.json'))return {...next(id,ctx),importAttributes:{type:'json'}}
    return next(id,ctx)
  }})
  const {SuitAsset}=await import('../../../../src/presentation/models/firebat/asset.mjs')
  hooks.deregister()
  const raw=await readFile('assets/units/firebat/07/Firebat-07-Low.glb')
  const gltf=await new GLTFLoader().register(parser=>({name:'Armour',beforeRoot(){
    for(const mat of parser.json.materials){
      delete mat.pbrMetallicRoughness.baseColorTexture
      delete mat.pbrMetallicRoughness.metallicRoughnessTexture
      delete mat.normalTexture
    }
  }})).parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),'')
  // SuitAsset requires a surface with an atlas to identify the cast batch.
  gltf.scene.traverse(node=>{
    if(node.isMesh&&node.material.name==='cast')node.material.map=new Texture({})
  })
  return new SuitAsset(gltf)
}

export async function deathGround(profile,silent=false){
  const {rig,geometry}=await lowSuit()
  const bones=[]
  rig.traverse(b=>{if(b!==rig)bones.push(b)})
  const pose=new FirebatPose(rig,geometry,bones,profile)
  const {position,skinIndex}=geometry.attributes
  const p=new Vector3()
  const arms=pose.arms.map(a=>{
    const parts=new Set()
    a.elbow.traverse(b=>parts.add(b))
    return parts
  })
  const groups=bones.map(b=>arms[0].has(b)?1:arms[1].has(b)?2:b.name.startsWith('Flex_')?3:0)
  const hz=120,offset=[],barrelLift=[[],[]]
  let impact,contact
  // The common battlefield starts fading an ordinary body at 2.55 s
  // and removes it at 3.45 s. The later burial in the source is unused.
  for(let i=0;i<=3.5*hz;i++){
    const t=i/hz
    pose.source.death(t,silent)
    pose.apply(true)
    const minima=[Infinity,Infinity,Infinity,Infinity],points=[]
    for(let j=0;j<position.count;j++){
      const id=skinIndex.getX(j),b=bones[id],group=groups[id]
      const e=b.matrixWorld.elements
      const y=e[1]*position.getX(j)+e[5]*position.getY(j)+e[9]*position.getZ(j)+e[13]
      if(y<minima[group]){minima[group]=y;points[group]=j}
    }
    const low=minima[0],vertex=points[0],bone=bones[skinIndex.getX(vertex)]
    offset.push(Math.round(-low*1e5)/1e5)
    p.fromBufferAttribute(position,vertex).applyMatrix4(bone.matrixWorld)
    if(impact===undefined&&/^(Chassis|Cobalt_shell|Cast_iron_shell|Helmet)$/.test(bone.name)){
      impact=t
      contact=[p.x,.055,p.z]
    }
    // A long nozzle may touch before the shoulder. Keep the load on the
    // armour and lift only that forearm around its own elbow. The 07 hose
    // is flexible and is handled by the renderer after fitting the burner.
    for(const [k,arm] of pose.arms.entries()){
      let angle=0
      if(minima[k+1]<low){
        const j=points[k+1],frame=arm.elbow.matrixWorld
        p.fromBufferAttribute(position,j).applyMatrix4(bones[skinIndex.getX(j)].matrixWorld)
        const elbow=new Vector3().setFromMatrixPosition(frame)
        const forward=new Vector3(0,-1,0).transformDirection(frame).setY(0).normalize()
        p.sub(elbow)
        const along=p.dot(forward)
        if(along>0){
          const target=Math.min(1,(low-elbow.y)/Math.hypot(along,p.y))
          angle=Math.asin(target)-Math.atan2(p.y,along)
        }
      }
      barrelLift[k].push(Math.round(angle*1e6)/1e6)
    }
  }
  pose.dispose()
  if(!contact)throw Error('火蝠倒地缺少上身接触点')
  return {hz,offset,barrelLift,impact,contact}
}
