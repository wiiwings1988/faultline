import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {createCanvas,ImageData} from '@napi-rs/canvas'
import {bioField} from './bio-field.mjs'
import {wave,lip,wall} from './field-math.mjs'
const {pixels,W,H}=bioField(wave,lip,wall)
const canvas=createCanvas(W,H),g=canvas.getContext('2d')
// DOM images may discard RGB under alpha=0. Keep both scientific maps opaque;
// store vesicles in their own R channel instead of abusing image transparency.
const rgb=new Uint8ClampedArray(pixels),vesicles=new Uint8ClampedArray(pixels.length)
for(let i=0;i<pixels.length;i+=4){rgb[i+3]=255;vesicles[i]=vesicles[i+1]=vesicles[i+2]=pixels[i+3];vesicles[i+3]=255}
g.putImageData(new ImageData(rgb,W,H),0,0)
const folder=new URL('../../../../assets/environment/creep/01/',import.meta.url)
await mkdir(folder,{recursive:true})
const bytes=canvas.toBuffer('image/png')
await writeFile(new URL('field.png',folder),bytes)
g.putImageData(new ImageData(vesicles,W,H),0,0)
await writeFile(new URL('vesicles.png',folder),canvas.toBuffer('image/png'))
const source=await readFile(new URL('bio-field.mjs',import.meta.url))
await writeFile(new URL('manifest.json',folder),JSON.stringify({version:1,width:W,height:H,channels:{field:{r:'growth arrival',g:'relief',b:'feeding strands',a:'opaque'},vesicles:{r:'vesicles',a:'opaque'}},source:'tools/art/environment/creep/bio-field.mjs',sourceSha256:createHash('sha256').update(source).digest('hex'),assetSha256:createHash('sha256').update(bytes).digest('hex'),provenance:'Project-owned Weather-02 bioField generator, retained morphology; Three.js material port uses training world coordinates'},null,2)+'\n')
console.log('Creep atlas',W,H,bytes.length,'bytes')
