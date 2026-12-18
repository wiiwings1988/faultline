// PLACEHOLDER_SC2. Offline design drawings need the local armatures and
// skeletal clips only. Do not load the game material maps in Node.
import {readFile} from 'node:fs/promises'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {ReferenceMotion} from '../../../showcase/units/reference-motion.mjs'
import {PLACEHOLDER_SC2} from '../../../showcase/units/sc2-reference.mjs'
async function read(path){
  const raw=await readFile(path)
  const loader=new GLTFLoader().register(parser=>({name:'ReferenceShape',beforeRoot(){
    for(const mesh of parser.json.meshes)for(const item of mesh.primitives)delete item.material
  }}))
  return loader.parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),'')
}
export async function localRig(){
  return new ReferenceMotion(await read(PLACEHOLDER_SC2.live),await read(PLACEHOLDER_SC2.fall))
}
