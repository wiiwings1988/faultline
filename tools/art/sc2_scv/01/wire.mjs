// Offline 96 px status art. The pose and cameras only affect this illustration.
import {readFile,writeFile} from 'node:fs/promises'
import {renderWire} from '../../hud/portraits/wire-render.mjs'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {AnimationMixer,MathUtils} from 'three'

const out='assets/units/sc2_scv/01/SCV-01B-Wire-96.png'
const src=await readFile('assets/units/sc2_scv/01/SCV-01-Low.glb')
const loader=new GLTFLoader().register(parser=>({name:'Unpainted',beforeRoot(){
  parser.json.materials=parser.json.materials.map(({name})=>({name}))
}}))
const {scene,animations}=await loader.parseAsync(src.buffer.slice(src.byteOffset,src.byteOffset+src.length),'')
const mixer=new AnimationMixer(scene)
const node=name=>scene.getObjectByName(name)
const rad=MathUtils.degToRad
// Separate the two tools from the tread silhouettes. Only the two elbows
// and the turret bearing differ from the existing Stand frame.
function pose(){
  mixer.clipAction(animations.find(a=>a.name==='Stand')).play()
  mixer.setTime(.36)
  node('Elbow_R').rotateX(rad(3)).rotateY(rad(-31))
  node('Elbow_L').rotateX(rad(-8)).rotateY(rad(4))
  node('SCV01').rotation.y=rad(-11)
  node('Turret').rotation.y+=rad(11)
}

// Confine the small reflected bar to the windshield.
function accent(mesh){
  if(mesh.material.name==='amber')return (_,px,py)=>
    244*Math.exp(-(((py-41.5+.50*(px-52.4))/3.05)**4)-(((px-52.4)/4.6)**4))
}

pose()
await writeFile(out,renderWire(scene,{turn:32,tilt:36,accent}))
