// Rebuild independently: node tools/art/firebat/07/model/leg-parts.mjs
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {Group,Vector3} from 'three'
import {buildLegs} from './legs.mjs'

const dir=new URL('../../../../../assets/units/firebat/07/',import.meta.url)
// finish() rounds to Float32, then low.mjs welds at one micrometre and
// collapses onto existing vertices. Seams and material splits share a part.
const quantize=n=>Math.round(Math.fround(n)*1e6)
const key=(x,y,z)=>quantize(x)+','+quantize(y)+','+quantize(z)

function sourceParts(){
  const base=buildLegs(new Group(),{})
  base.updateMatrixWorld(true)
  const map=new Map(),v=new Vector3()
  function assign(root,id){
    root.traverse(o=>{
      if(!o.isMesh)return
      const a=o.geometry.attributes.position
      for(let i=0;i<a.count;i++){
        v.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld)
        const k=key(v.x,v.y,v.z)
        if(map.has(k)&&map.get(k)!==id)throw Error('Conflicting F07 rigid parts at '+k)
        map.set(k,id)
      }
    })
  }
  assign(base.getObjectByName('Pelvis'),0)
  for(const [label,side] of [['Right leg',1],['Left leg',2]]){
    const leg=base.getObjectByName(label)
    assign(leg.getObjectByName('Gravity boot'),side)
    // buildLegs emits the complete shin, single Knee group, then the thigh.
    const parts=leg.getObjectByName('Lower limb').children
    const knee=parts.findIndex(part=>part.name==='Knee')
    if(knee<=0||knee===parts.length-1)throw Error('Missing F07 joint groups: '+label)
    parts.forEach((part,i)=>assign(part,side+(i<knee?2:i===knee?4:6)))
  }
  return map
}

// Read the actual shipping POSITION order without decoding the texture atlas.
export function writeLegParts(glb){
  const bytes=Buffer.from(glb),end=20+bytes.readUInt32LE(12)
  const json=JSON.parse(bytes.toString('utf8',20,end))
  const source=sourceParts(),output={},counts=Array(9).fill(0)
  const body=json.nodes.find(node=>node.name==='F07')
  for(const index of body.children){
    const {mesh,name}=json.nodes[index]
    if(mesh===undefined)continue
    const [p]=json.meshes[mesh].primitives
    const a=json.accessors[p.attributes.POSITION],view=json.bufferViews[a.bufferView]
    if(a.componentType!==5126||a.type!=='VEC3'||a.sparse)throw Error('Unsupported positions on '+name)
    let offset=end+8+(view.byteOffset??0)+(a.byteOffset??0)
    let ids=''
    for(let v=0;v<a.count;v++,offset+=view.byteStride??12){
      const id=source.get(key(bytes.readFloatLE(offset),bytes.readFloatLE(offset+4),bytes.readFloatLE(offset+8)))
      if(id===undefined)throw Error('No authored part for '+name+' vertex '+v)
      ids+=id
      counts[id]++
    }
    output[name]=ids
  }
  if(counts.includes(0))throw Error('Incomplete F07 leg geometry')
  writeFileSync(new URL('leg-parts.json',dir),JSON.stringify(output,null,2)+'\n')
  console.log('leg-parts.json:',Object.keys(output).length,'batches,',counts.reduce((a,b)=>a+b),'vertices by part:',counts)
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  writeLegParts(readFileSync(new URL('Firebat-07-Low.glb',dir)))
}
