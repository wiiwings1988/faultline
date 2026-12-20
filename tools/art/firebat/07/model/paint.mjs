// Repaint the two shipped GLBs without rebuilding their geometry:
// node tools/art/firebat/07/model/paint.mjs --write
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {batches,finish,tint} from './enamel.mjs'

function repaint(file){
  const bytes=readFileSync(file),end=20+bytes.readUInt32LE(12)
  const doc=JSON.parse(bytes.toString('utf8',20,end))
  function vec3(id){
    const a=doc.accessors[id],v=doc.bufferViews[a.bufferView]
    if(a.type!=='VEC3'||a.componentType!==5126||a.sparse||(v.byteStride??12)!==12)
      throw Error('Expected packed Firebat Float32 VEC3')
    return new Float32Array(bytes.buffer,bytes.byteOffset+end+8+(v.byteOffset??0)+(a.byteOffset??0),3*a.count)
  }
  let changed=0
  for(const name of batches){
    const node=doc.nodes.find(n=>n.name===name)
    const [p]=doc.meshes[node.mesh].primitives,mat=doc.materials[p.material]
    if(mat.name!=='ivory')throw Error('Unexpected paint on '+name)
    const {POSITION,COLOR_0}=p.attributes,colors=vec3(COLOR_0)
    const count=tint(name,vec3(POSITION),colors,mat.pbrMetallicRoughness.baseColorFactor,p.extras??={})
    if(!count)continue
    changed+=count
    const a=doc.accessors[COLOR_0]
    a.min=[Infinity,Infinity,Infinity]
    a.max=[-Infinity,-Infinity,-Infinity]
    for(let i=0;i<colors.length;i++){
      const k=i%3
      a.min[k]=Math.min(a.min[k],colors[i])
      a.max[k]=Math.max(a.max[k],colors[i])
    }
    console.log(fileURLToPath(file),name,count,finish)
  }
  if(!changed)return
  const json=Buffer.from(JSON.stringify(doc))
  const padded=Buffer.concat([json,Buffer.alloc((-json.length)&3,32)])
  const result=Buffer.concat([bytes.subarray(0,20),padded,bytes.subarray(end)])
  result.writeUInt32LE(result.length,8)
  result.writeUInt32LE(padded.length,12)
  writeFileSync(file,result)
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)&&process.argv[2]==='--write'){
  for(const level of ['High','Low'])repaint(new URL('../../../../../assets/units/firebat/07/Firebat-07-'+level+'.glb',import.meta.url))
}
