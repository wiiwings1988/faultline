import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {createCanvas,ImageData} from '@napi-rs/canvas'
import {mkdir,writeFile,rename} from 'node:fs/promises'
import {makeMarine} from './actor.mjs'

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

const dest=new URL('../../../../../assets/units/marine/09/',import.meta.url)
await mkdir(dest,{recursive:true})
let master
const exports=[]
for(const level of ['High','Low']){
  const {scene,clips,stats,enamel}=makeMarine(level==='High',master)
  master=enamel
  const bytes=await new GLTFExporter().parseAsync(scene,{binary:true,animations:clips,trs:true})
  const file=new URL('Marine-09-'+level+'.glb',dest)
  const temp=new URL(file.href+'.'+process.pid+'.tmp')
  exports.push({temp,file})
  await writeFile(temp,new Uint8Array(bytes))
  console.log(level,JSON.stringify({...stats,bytes:bytes.byteLength}))
}
for(const {temp,file} of exports)await rename(temp,file)
