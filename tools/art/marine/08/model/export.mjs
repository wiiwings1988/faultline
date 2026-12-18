// Build the two independently tessellated editions of the same A3 rig.
import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {createCanvas,ImageData} from '@napi-rs/canvas'
import {mkdir,writeFile} from 'node:fs/promises'
import {buildActor} from './actor.mjs'
import {clips} from './pose.mjs'

globalThis.ImageData=ImageData
globalThis.document={createElement(){
  const canvas=createCanvas(1,1)
  canvas.toBlob=callback=>callback(new Blob([canvas.toBuffer('image/png')],{type:'image/png'}))
  return canvas
}}
globalThis.FileReader=class {
  async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.()}
  async readAsDataURL(blob){this.result='data:'+blob.type+';base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onloadend?.()}
}

const dest=new URL('../../../../../assets/units/marine/08/',import.meta.url)
await mkdir(dest,{recursive:true})

// Collapse paint, joint and bare-metal batches per joint. Plain glTF viewers
// use PBR plus vertex albedo. The field renderer also reads per-vertex alloy.
function batch(bones){
  const materials=new Map()
  let triangles=0,meshes=0
  for(const node of bones){
    const parts=new Map()
    for(const mesh of [...node.children]){
      if(!mesh.isMesh)continue
      const {material:m,geometry:g}=mesh
      const key=m.name.startsWith('Pilot')?'pilot':m.name==='worklight'||m.name==='visor'||m.name==='team'?m.name:'plating'
      if(!materials.has(key)){
        const material=m.clone()
        material.name=key
        material.vertexColors=true
        if(key==='plating'||key==='pilot'){
          material.color.setHex(0xffffff)
          material.roughness=key==='pilot'?.77:.54
          material.metalness=key==='pilot'?0:.4
          material.normalScale.setScalar(.8)
        }
        materials.set(key,material)
      }
      const color=g.attributes.color
      const values=new Float32Array(color.count*3)
      for(let i=0;i<color.count;i++){
        if(key==='plating'||key==='pilot')
          color.setXYZ(i,color.getX(i)*m.color.r,color.getY(i)*m.color.g,color.getZ(i)*m.color.b)
        values.set([m.roughness,m.metalness,m.normalMap?m.normalScale.x:0],i*3)
      }
      g.setAttribute('alloy',new T.BufferAttribute(values,3))
      if(!parts.has(key))parts.set(key,[])
      parts.get(key).push(g)
      mesh.removeFromParent()
      triangles+=g.index.count/3
    }
    for(const key of [...parts.keys()].sort()){
      const combined=mergeGeometries(parts.get(key))
      const mesh=new T.Mesh(combined,materials.get(key))
      mesh.name=node.name+'_'+key
      node.add(mesh)
      meshes++
    }
  }
  return {triangles,meshes}
}

for(const level of ['High','Low']){
  const actor=buildActor(level==='High'),{root,bones}=actor
  const {triangles,meshes}=batch(bones)
  root.userData={asset:'Marine 08',unit:'metre',level,faceAxis:'+Z',heightAxis:'+Y',
    teamChannels:['team','visor'],equipment:'Shield_L'}
  const animations=clips(actor)
  const bounds=new T.Box3().setFromObject(root,true)
  const bytes=await new GLTFExporter().parseAsync(root,{binary:true,animations,trs:true})
  await writeFile(new URL('Marine-08-'+level+'.glb',dest),new Uint8Array(bytes))
  console.log(level,JSON.stringify({triangles,meshes,bounds,bytes:bytes.byteLength}))
}
