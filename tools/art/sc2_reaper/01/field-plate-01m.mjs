// Compose a scale reference for the field-study card, without the game engine.
import {readFile,writeFile} from 'node:fs/promises'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {AnimationMixer,LoopOnce,Matrix4} from 'three'
import {optimizedClip} from '../../../../src/presentation/models/reaper/optimized.mjs'
const b=await readFile(new URL('../../../../assets/units/sc2_reaper/01/Reaper-01M-Field.glb',import.meta.url))
const n=b.readUInt32LE(12),raw=JSON.parse(b.subarray(20,20+n))
const {scene,animations,parser}=await new GLTFLoader().register(p=>({name:'PoseOnly',beforeRoot(){
  for(const m of p.json.meshes)for(const prim of m.primitives)delete prim.material
}})).parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')
const mixer=new AnimationMixer(scene),nodes=[]
const pair=process.argv[3]
const examples={Fire:['Attack',.175,-.84],Stride:['Walk',.04,-1.17],Ready:['Stand',.68,-.48],Step:['Walk',.693,-1.17]}
const poses=pair?[-1,1].map((side,i)=>{
  const [name,t,yaw]=examples[pair]
  return [name,t,side*1.19,yaw,Boolean(i)]
}):[['Stand',0,-2.38,-.42],['Walk',.333,0,-.78],['Attack',.175,2.38,2.55]]
for(const [name,seconds,x,yaw,improved] of poses){
  mixer.stopAllAction()
  const source=animations.find(c=>c.name===name)
  const clip=improved?optimizedClip(scene,source):source
  const a=mixer.clipAction(clip).setLoop(LoopOnce,1).play()
  a.time=seconds*clip.duration/source.duration;mixer.update(0);scene.updateMatrixWorld(true)
  const live=scene.getObjectByName('ReaperGround')
  let low=Infinity
  live.traverse(o=>{
    if(!o.isMesh||!o.parent.name.startsWith('Live_Bone_Foot'))return
    const p=o.geometry.attributes.position,m=o.matrixWorld.elements
    for(let i=0;i<p.count;i++)low=Math.min(low,p.getX(i)*m[1]+p.getY(i)*m[5]+p.getZ(i)*m[9]+m[13])
  })
  const place=new Matrix4().makeRotationY(yaw).setPosition(x,-low,0)
  live.traverse(o=>{
    const src=raw.nodes[parser.associations.get(o)?.nodes]
    if(src?.mesh!=null)nodes.push({mesh:src.mesh,matrix:place.clone().multiply(o.matrixWorld).toArray()})
  })
}
const j=Buffer.from(JSON.stringify({...raw,animations:undefined,nodes,scenes:[{nodes:nodes.map((_,i)=>i)}]}))
const pad=Buffer.alloc((4-j.length%4)%4,32),h=Buffer.from(b.subarray(0,20)),tail=b.subarray(20+n)
h.writeUInt32LE(20+j.length+pad.length+tail.length,8);h.writeUInt32LE(j.length+pad.length,12)
await writeFile(process.argv[2],Buffer.concat([h,j,pad,tail]))
