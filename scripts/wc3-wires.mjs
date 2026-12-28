// PLACEHOLDER_WC3: bake from the actual field rig and visible form. All pixel
// sampling is offline. The HUD only requests an already mounted PNG by key.
import {readFile, writeFile, rename} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {AnimationMixer} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {selectWc3Clip} from '../src/presentation/models/wc3/animation.mjs'
import {renderWire} from '../tools/art/hud/portraits/wire-render.mjs'
import {particleWire,prepareWireMesh,readWireSurfaces,wireCamera} from './wc3-wire-art.mjs'

const root = new URL('../.work/wc3/',import.meta.url)
const models=JSON.parse(await readFile(new URL('models.json',root),'utf8'))
const images={},poses={}
const forms={
  hfoo:['guard',{heroView:{defending:true}}],
  Hmkg:['avatar',{heroView:{avatar:true}}],
  Nalc:['rage',{heroView:{chemicalRage:true}}],
  emtg:['club',{heroView:{wieldingTree:true}}],
}
const loader=new GLTFLoader().register(parser=>({
  name:'Wc3WireGeometry',
  async beforeRoot(){
    const file=parser.json
    parser.wireSurfaces=await readWireSurfaces(parser)
    file.materials=file.materials.map(({name})=>({name}))
    file.animations=file.animations?.filter(a=>/^stand\b/i.test(a.name))
  },
}))

function save(key,buffer,pose){
  if(buffer.length<250)throw Error('Empty WC3 status wire '+key+' ('+pose+')')
  images[key]='data:image/png;base64,'+buffer.toString('base64')
  poses[key]=pose
}

for (const [code,model] of Object.entries(models)) {
  if (code==='ewsp'||code==='ntor'){
    save(code,particleWire(code),'particle')
    if(code==='ewsp')save('ewsp:work',particleWire(code,true),'particle / gather')
    continue
  }
  const bytes=gunzipSync(await readFile(new URL('models/'+model+'.glb.gz',root)))
  const {scene,animations,parser}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
  const unit=WC3_UNIT_SPECS['wc3_'+code]
  const clips=new Map(animations.map(c=>[c.name.toLowerCase().replace(/\s+/g,' '),c]))
  const mixer=new AnimationMixer(scene)
  const variants=[['',{uprooted:false}]]
  if(unit.ancient)variants.push(['mobile',{uprooted:true}])
  if(forms[code])variants.push(forms[code])
  scene.traverse(o=>{if(o.isMesh)prepareWireMesh(o,parser.wireSurfaces)})
  for(const [form,state] of variants){
    const clip=selectWc3Clip(clips,unit,'stand',state)
    mixer.stopAllAction()
    if(clip){
      const action=mixer.clipAction(clip).reset().play()
      action.time=Math.min(.17,clip.duration*.25)
      mixer.update(0)
    }
    scene.traverse(node=>{if(node.isMesh)node.visible=node.scale.x>.001})
    save(form ? code+':'+form : code,renderWire(scene,wireCamera(unit,form)),clip?.name??'base')
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(scene)
  scene.traverse(o=>{
    if(!o.isMesh)return
    o.geometry.dispose()
    o.material.dispose()
    o.skeleton?.dispose()
  })
}
const temporary = new URL('wires-v2.'+process.pid+'.tmp',root)
await writeFile(temporary,JSON.stringify({version:2,images,poses}))
await rename(temporary,new URL('wires-v2.json',root))
console.log('PLACEHOLDER_WC3 ·',Object.keys(models).length,'field forms ·',Object.keys(images).length,'status images')
