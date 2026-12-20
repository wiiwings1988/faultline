// Freeze a single existing motion frame for Blender. Nothing is added to the game.
import {readFile,writeFile} from 'node:fs/promises'
import {AnimationMixer,AnimationClip,LoopOnce} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {medicPaint,paintKey} from '../../../../src/presentation/models/medic/paint.mjs'
const [file,name,seconds,target,tint]=process.argv.slice(2)
const bytes=await readFile(file)
const {scene,animations,parser}=await new GLTFLoader().register(parser=>({name:'Pose',beforeRoot(){
 for(const m of parser.json.meshes)for(const p of m.primitives)delete p.material
}})).parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
const clip=AnimationClip.findByName(animations,name)
const mixer=new AnimationMixer(scene),action=mixer.clipAction(clip).setLoop(LoopOnce,1)
action.clampWhenFinished=true
action.play();action.time=+seconds;mixer.update(0)
const end=20+bytes.readUInt32LE(12)
const doc=JSON.parse(bytes.toString('utf8',20,end))
scene.traverse(o=>{
 const index=parser.associations.get(o)?.nodes
 if(index===undefined)return
 const target=doc.nodes[index]
 target.rotation=o.quaternion.toArray()
 target.translation=o.position.toArray()
 target.scale=o.scale.toArray()
})
delete doc.animations
const palette=medicPaint(tint==='red'?1:0,name==='Spell')
for(const node of doc.nodes){
 if(node.mesh===undefined)continue
 for(const part of doc.meshes[node.mesh].primitives){
  let material=doc.materials[part.material]
  const key=paintKey(material.name,node.name)
  if(material.name==='visor'&&tint==='clear')material.pbrMetallicRoughness.baseColorFactor[3]=.15
  if(!palette[key])continue
  // Only detach the casting surface in this disposable Blender frame.
  if(key!==material.name&&name==='Spell'){
    material=structuredClone(material)
    material.name=key
    part.material=doc.materials.push(material)-1
  }
  const [color,emission]=palette[key]
  material.pbrMetallicRoughness.baseColorFactor=[...color.toArray(),1]
  material.emissiveFactor=emission.toArray()
 }
}
const val=Buffer.from(JSON.stringify(doc))
const json=Buffer.concat([val,Buffer.alloc((-val.length)&3,32)])
const glb=Buffer.concat([bytes.subarray(0,20),json,bytes.subarray(end)])
glb.writeUInt32LE(glb.length,8);glb.writeUInt32LE(json.length,12)
await writeFile(target,glb)
