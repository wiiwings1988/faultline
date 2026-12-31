// PLACEHOLDER_SC2. Import only the supplied offline study. The worker only
// receives numeric survey layers and resource points, never the scene pack.
async function inflate(bytes) {
  const input=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(input).arrayBuffer())
}

/** @returns {import('../../../../domain/field-layout.ts').LocalData & {heights:Float32Array,waterLevels:Float32Array}} */
function readLayout({columns,rows,starts,minerals,vents},raw){
  const cells=columns*rows,vertices=(columns+1)*(rows+1)
  if(raw.length!==5*cells+8*vertices)throw Error('贝尔石地形数据不完整')
  const layer=i=>raw.subarray(i*cells,(i+1)*cells)
  return {
    columns,rows,starts,minerals,vents,biome:'jungle',
    walk:layer(0),elevation:layer(1),ramps:layer(2),water:layer(3),build:layer(4),
    heights:new Float32Array(raw.buffer,cells*5,vertices),
    waterLevels:new Float32Array(raw.buffer,cells*5+vertices*4,vertices),
  }
}

async function readMeshes(header,raw){
  const {w,h,scale,materials}=header,meshes=[]
  let cursor=0,deadline=performance.now()+12
  function take(Type,n){
    const start=cursor
    cursor+=n*Type.BYTES_PER_ELEMENT
    if(cursor>raw.length)throw Error('贝尔石模型数据不完整')
    return start%Type.BYTES_PER_ELEMENT===0?new Type(raw.buffer,start,n):new Type(raw.slice(start,cursor).buffer)
  }
  for(const [mid,n,indices] of header.chunks){
    const packed=take(Int16Array,n*3),normals=take(Int8Array,n*3),detail=take(Uint8Array,n*3)
    const uv=take(Float32Array,n*(mid===50?4:2)),index=take(Uint16Array,indices)
    const position=new Float32Array(n*3),normal=new Float32Array(n*3),surface=new Float32Array(n*3)
    const uv0=new Float32Array(n*2),uv1=mid===50?new Float32Array(n*2):null
    const kind=materials[mid][5]
    for(let i=0;i<n;i++){
      const j=i*3,k=i*2
      position[j]=packed[j]/8+w*scale/2
      position[j+1]=packed[j+1]/8
      position[j+2]=packed[j+2]/8+h*scale/2
      for(let c=j;c<j+3;c++){
        normal[c]=normals[c]/127
        surface[c]=detail[c]/255
      }
      if(uv1){
        uv0[k]=uv[2*k];uv0[k+1]=uv[2*k+1]
        uv1[k]=uv[2*k+2];uv1[k+1]=uv[2*k+3]
      }else if(kind===1||kind===9||kind===5){
        uv0[k]=position[j]/scale
        uv0[k+1]=position[j+2]/scale-h
      }else{
        uv0[k]=uv[k];uv0[k+1]=uv[k+1]
      }
    }
    meshes.push({mid,position,normal,surface,uv0,uv1,index:index.slice()})
    if(performance.now()>deadline){
      await new Promise(resolve=>setTimeout(resolve,0))
      deadline=performance.now()+12
    }
  }
  if(cursor!==raw.length)throw Error('贝尔石模型索引与场景包版本不一致')
  return meshes
}

export async function loadBelShir(loader,pack){
  const bytes=await loader.loadBinary(pack)
  const start=4+new DataView(bytes.buffer,bytes.byteOffset,4).getUint32(0,true)
  const header=JSON.parse(new TextDecoder().decode(bytes.subarray(4,start)))
  const {w,h,scale,materials,layout}=header
  if(header.version!==1||scale!==32||w!==144||h!==168)throw Error('贝尔石场景包版本不匹配')
  const slice=([offset,size])=>bytes.subarray(start+offset,start+offset+size)
  const data=readLayout(layout,await inflate(slice(layout.fields)))
  const [mask,geometry]=await Promise.all([inflate(slice(header.mask)),inflate(slice(header.geometry))])
  if(mask.length!==w*h*512)throw Error('贝尔石地表混合层不完整')
  for(let i=0;i<mask.length;i++)mask[i]*=17
  const meshes=await readMeshes(header,geometry)
  const images={}
  const entries=Object.entries({...header.textures,color:header.color,normal:header.normal})
  try{
    for(let i=0;i<entries.length;i+=6){
      const results=await Promise.allSettled(entries.slice(i,i+6).map(async ([key,span])=>{
        images[key]=await createImageBitmap(new Blob([slice(span)],{type:'image/webp'}),
          {premultiplyAlpha:'none',colorSpaceConversion:'none'})
      }))
      const failure=results.find(r=>r.status==='rejected')
      if(failure)throw failure.reason
    }
  }catch(error){
    for(const image of Object.values(images))image.close()
    throw error
  }
  const scene={w,h,scale,materials,mask,meshes,images}
  let minY=-36,maxY=210
  for(let i=0;i<data.heights.length;i++){
    const y=Math.max(data.heights[i],data.waterLevels[i])
    minY=Math.min(minY,y)
    maxY=Math.max(maxY,y)
  }
  return {data,attach(region){
    // Focus points are projected into the same 40 degree view as the offline
    // study. The camera looks at Y=0, so compensate for each site's altitude.
    const center=({x,y})=>({x,y:y-region.heightAt(x,y)/Math.tan(.70)})
    const place=(x,y)=>center({x:x*scale,y:(h-y)*scale})
    const views={base:center(region.views.base),pass:place(56,26),river:place(70,112),ford:place(49,48)}
    return Object.freeze({...region,belShir:scene,views,verticalRange:{minY,maxY}})
  }}
}
