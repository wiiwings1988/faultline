// Offline plate generator. Sample the actual shoulder transforms, in metres.
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Object3D} from 'three'
import {HalfCape} from '../../../../src/presentation/models/ghost/cape.mjs'
import {createGhostFabric,disposeGhostFabric} from '../../../../src/presentation/models/ghost/fabric.mjs'
const dir=process.argv[2]
const frames=JSON.parse(readFileSync(join(dir,'poses.json'),'utf8'))
const anchor=new Object3D(),chest=new Object3D()
const mat=createGhostFabric()
const view={joints:[anchor],chest,asset:{slots:new Map([['A1_Mantle',0]])},local:new Object3D()}
const put=(node,[p,q])=>{node.position.fromArray(p);node.quaternion.fromArray(q)}
const poses={}
let cape
for(const frame of frames){
  put(anchor,frame.anchor);put(chest,frame.chest)
  cape??=new HalfCape(view,mat)
  cape.sample(frame.key,frame.time,frame.duration,frame.phase,frame.flow)
  if(frame.save)poses[frame.save]=Array.from(cape.geometry.attributes.position.array)
}
const {width,height,data}=mat.map.image
writeFileSync(join(dir,'weave.raw'),data)
writeFileSync(join(dir,'cloth.json'),JSON.stringify({
  width,height,poses,uv:Array.from(cape.geometry.attributes.uv.array),
  faces:Array.from(cape.geometry.index.array)
}))
cape.dispose()
disposeGhostFabric(mat)
