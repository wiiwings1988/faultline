// Freeze a single existing motion frame for Blender. Nothing is added to the game.
import {readFile,writeFile} from 'node:fs/promises'
import {AnimationMixer,AnimationClip,LoopOnce} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {poseTracks} from '../../../../src/presentation/models/scv/tracks.mjs'
const [file,name,seconds,target,tint]=process.argv.slice(2)
const bytes=await readFile(file)
const {scene,animations,parser}=await new GLTFLoader().register(parser=>({name:'Pose',beforeRoot(){
 for(const m of parser.json.meshes)for(const p of m.primitives)delete p.material
}})).parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
const clip=AnimationClip.findByName(animations,name)
const mixer=new AnimationMixer(scene),action=mixer.clipAction(clip).setLoop(LoopOnce,1)
action.clampWhenFinished=true
action.play();action.time=+seconds;mixer.update(0)
if(name.startsWith('Walk'))poseTracks(scene,seconds*9.36,seconds*9.36)
if(tint==='canister'){
  scene.getObjectByName('Mineral').scale.setScalar(.0001)
  scene.getObjectByName('Gas').scale.setScalar(1)
}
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
for(const m of doc.materials){
 const p=m.pbrMetallicRoughness
 p.metallicFactor=(p.metallicFactor??1)*.72
 if(m.name==='team'){
    p.baseColorFactor=tint==='red'?[.92,.044,.018,1]:[.015,.095,.69,1]
    m.emissiveFactor=p.baseColorFactor.slice(0,3).map(x=>x*.12)
 }
}
const val=Buffer.from(JSON.stringify(doc))
const json=Buffer.concat([val,Buffer.alloc((-val.length)&3,32)])
const glb=Buffer.concat([bytes.subarray(0,20),json,bytes.subarray(end)])
glb.writeUInt32LE(glb.length,8);glb.writeUInt32LE(json.length,12)
await writeFile(target,glb)
