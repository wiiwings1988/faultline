// Publish the posed geometry of a requested illustration to the Blender process.
// Comparison plates use the prior 01L file and the current offline package.
// No game or showcase entry is run.
import {readFile,writeFile} from 'node:fs/promises'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {AnimationMixer,LoopOnce} from 'three'
import {units} from '../../../showcase/catalog.mjs'
import {seatOnStage} from '../../../showcase/units/reaper.mjs'
const path=name=>new URL('../../../../'+name,import.meta.url)
const variant=process.argv[3]
const buf=variant==='package'
  ? Buffer.from(JSON.parse((await readFile(path('out/showcase/assets/reaper-low.js'),'utf8')).split('payload=')[1]),'base64')
  : await readFile(path(variant==='01L'?'assets/showcase/reaper/Reaper-01L.glb':units.reaper.models.low))
const n=buf.readUInt32LE(12)
const raw=JSON.parse(buf.subarray(20,20+n)),bin=buf.subarray(28+n)
const {scene,animations,parser}=await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),'')
const mixer=new AnimationMixer(scene)
for(const [output,name,t]of JSON.parse(process.argv[2])){
  mixer.stopAllAction()
  const clip=animations.find(c=>c.name===name)
  const a=mixer.clipAction(clip).setLoop(LoopOnce,1).play()
  a.time=t;mixer.update(0)
  if(variant!=='01L')seatOnStage(scene,name)
  scene.updateMatrixWorld(true)
  const nodes=[]
  for(const group of scene.children)if(group.scale.x>0)group.traverse(o=>{
    const i=parser.associations.get(o)?.nodes
    if(i==null||raw.nodes[i].mesh==null)return
    nodes.push({name:raw.nodes[i].name,mesh:raw.nodes[i].mesh,matrix:o.matrixWorld.toArray()})
  })
  const json=Buffer.from(JSON.stringify({...raw,nodes,animations:undefined,scenes:[{nodes:nodes.map((_,i)=>i)}]}))
  const pad=Buffer.alloc((4-json.length%4)%4,32),head=Buffer.from(buf.subarray(0,20))
  head.writeUInt32LE(28+json.length+pad.length+bin.length,8);head.writeUInt32LE(json.length+pad.length,12)
  await writeFile(output,Buffer.concat([head,json,pad,buf.subarray(20+n,28+n),bin]))
}
