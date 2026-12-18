// PLACEHOLDER_SC2. The reference GLB is only needed to export the profile.
// Rebuild from the repository root with node tools/art/firebat/08/field-motion.mjs --write
import {readFile,writeFile} from 'node:fs/promises'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {firebatProfile} from '../../../../src/presentation/models/firebat/sc2-source.mjs'
import {FIREBAT_REFERENCE} from '../../../showcase/units/sc2-reference.mjs'
import {deathGround} from './ground.mjs'
import {acidArms} from './acid-arms.mjs'

const raw=await readFile(FIREBAT_REFERENCE)
const loader=new GLTFLoader().register(parser=>({name:'FirebatJoints',beforeRoot(){
  // Keep the source skin to recover inverse binds without loading images.
  for(const mesh of parser.json.meshes)for(const primitive of mesh.primitives)delete primitive.material
}}))
const reference=await loader.parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),'')
const profile=firebatProfile(reference)
profile.landing=await deathGround(profile)
profile.silentLanding=await deathGround(profile,true)
profile.acidArms=await acidArms()
const serialized=JSON.stringify(profile)
if(process.argv.includes('--write')){
  const path='assets/units/firebat/07/Firebat-07-Motion.json'
  await writeFile(path,serialized+'\n')
  console.log(path,profile.source,profile.joints.length+' joints',
    profile.clips.map(c=>c.name+' '+c.duration+'s').join(' / '),'impact',profile.landing.impact,profile.silentLanding.impact)
}else process.stdout.write(serialized)
