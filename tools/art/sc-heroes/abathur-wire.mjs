// PLACEHOLDER_SC2. Evolution Master has a conversation model but no stock
// unit wireframe. Use the actual field skeleton for the inspector silhouette.
import {readFile,writeFile} from 'node:fs/promises'
import {AnimationMixer} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {renderWire} from '../hud/portraits/wire-render.mjs'

const base=new URL('../../../assets/placeholder-sc2/crosscraft/',import.meta.url)
const bytes=await readFile(new URL('scx_hero_mind.glb',base))
const loader=new GLTFLoader().register(parser=>({name:'HeroStatusGeometry',beforeRoot(){
  const data=parser.json
  data.materials=data.materials.map(({name})=>({name}))
}}))
const {scene,animations}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
const idle=animations.find(clip=>clip.name==='Stand')
if(!idle)throw new Error('阿巴瑟缺少待机动作')
const mixer=new AnimationMixer(scene)
mixer.clipAction(idle).play()
mixer.setTime(.4)
scene.updateMatrixWorld(true)
const image=renderWire(scene,{turn:34,tilt:12,span:79,size:128})
await writeFile(new URL('hud/wire-scx_hero_mind.png',base),image)
