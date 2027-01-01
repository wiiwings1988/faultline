// Conversion preflight. A connected start position alone does not guarantee
// room for a production building. Use the battle layout without simulating a match.
import {open} from 'node:fs/promises'
import {inflateSync} from 'node:zlib'
import {makeLocalRegion} from '../../../../src/domain/field-layout.ts'
import {readLayout} from '../../../../src/presentation/stage/environment/belshir/survey-data.mjs'

async function read(stream,offset,length){
  const b=Buffer.alloc(length)
  const {bytesRead}=await stream.read(b,0,length,offset)
  if(bytesRead!==length)throw Error('Incomplete local scene')
  return b
}
let input=''
for await(const chunk of process.stdin)input+=chunk
for(const {id,biome,file} of JSON.parse(input)){
  const stream=await open(file,'r')
  try{
    const size=(await read(stream,0,4)).readUInt32LE()
    const {layout}=JSON.parse(await read(stream,4,size))
    const [start,n]=layout.fields
    const data=readLayout(layout,Uint8Array.from(inflateSync(await read(stream,4+size+start,n))),biome)
    makeLocalRegion(data)
    console.log(id,layout.starts.length,'sites',layout.minerals.length,'minerals',layout.vents.length,'vents')
  }catch(error){
    throw new Error(id+' · '+error.message,{cause:error})
  }finally{
    await stream.close()
  }
}
