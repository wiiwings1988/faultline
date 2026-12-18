// Shared by the local collector and the viewer. Never resolve an external
// buffer, texture URI or sidecar when opening a vendor's candidate.
export const maxGlbBytes=128*1024*1024
export function inspectGlb(bytes){
  const invalid=()=>{throw Error('候选文件必须是带三角网格的完整 GLB 2.0')}
  if(!(bytes instanceof Uint8Array)||bytes.length<32||bytes.length>maxGlbBytes)invalid()
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  const u32=offset=>view.getUint32(offset,true)
  if(u32(0)!==0x46546c67||u32(4)!==2||u32(8)!==bytes.length||u32(16)!==0x4e4f534a)invalid()
  const end=20+u32(12)
  if(end%4||end>16*1024*1024||end+8>bytes.length||u32(end+4)!==0x004e4942||
    end+8+u32(end)!==bytes.length)invalid()
  let doc
  try{doc=JSON.parse(new TextDecoder().decode(bytes.subarray(20,end)))}catch{invalid()}
  if(doc?.asset?.version!=='2.0'||doc.buffers?.length!==1||doc.buffers[0].uri!==undefined||
    doc.buffers[0].byteLength>u32(end))invalid()
  for(const item of doc.images??[]){
    if(item.uri!==undefined||!Number.isInteger(item.bufferView))throw Error('贴图必须内嵌在 GLB 二进制块中')
  }
  let triangles=0
  for(const mesh of doc.meshes??[])for(const part of mesh.primitives??[]){
    if((part.mode??4)!==4)continue
    const vertices=doc.accessors?.[part.attributes?.POSITION]?.count
    const count=doc.accessors?.[part.indices??part.attributes?.POSITION]?.count
    if(!Number.isInteger(vertices)||vertices<3||!Number.isInteger(count)||count<3||count%3)invalid()
    triangles+=count/3
  }
  if(!triangles)invalid()
  return {triangles,materials:doc.materials?.length??0,images:doc.images?.length??0,
    skins:doc.skins?.length??0,clips:doc.animations?.length??0}
}
