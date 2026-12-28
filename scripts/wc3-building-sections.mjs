// PLACEHOLDER_WC3. Offline sizing of local standing rigs. No GLB or
// presentation dependency is required by the simulation or its clients.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {Vector3,AnimationMixer} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {WC3_UNIT_SPECS,WC3_DEPENDENCIES} from '../src/units/wc3-catalog.ts'
import {selectWc3Clip} from '../src/presentation/models/wc3/animation.mjs'
import {fieldModelScale} from '../src/presentation/models/wc3/scale.mjs'

const base=new URL('../.work/wc3/',import.meta.url)
const output=new URL('../.work/wc-footprints/',import.meta.url)
const models=JSON.parse(await readFile(new URL('models.json',base),'utf8'))
const loader=new GLTFLoader().register(parser=>({name:'BuildingGeometry',beforeRoot(){
  const file=parser.json
  file.materials=file.materials.map(({name,alphaMode})=>({name,alphaMode}))
  file.animations=file.animations.filter(a=>/^stand\b/i.test(a.name))
}}))

const angles=Array.from({length:48},(_,i)=>[Math.sin(i*Math.PI/48),Math.cos(i*Math.PI/48)])
const heights=[3,7,12,18,24]
function profile(scene){
  const layers=heights.map(()=>new Float32Array(2*angles.length))
  scene.traverseVisible(mesh=>{
    if(!mesh.isMesh||mesh.material.transparent||mesh.scale.x<=.001)return
    const geometry=mesh.geometry
    const verts=Array.from({length:geometry.attributes.position.count},(_,i)=>
      mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld))
    const indices=geometry.index?.array
    for(let i=0;i<(indices?.length??verts.length);i+=3){
      const v=[0,1,2].map(j=>verts[indices?indices[i+j]:i+j])
      const bottom=Math.min(v[0].y,v[1].y,v[2].y)
      const top=Math.max(v[0].y,v[1].y,v[2].y)
      for(let j=0;j<heights.length;j++){
        const h=heights[j]
        if(h<bottom||h>=top)continue
        const hits=[]
        for(let k=0;k<3;k++){
          const a=v[k], b=v[(k+1)%3]
          if((a.y>h)!==(b.y>h))hits.push(a.clone().lerp(b,(h-a.y)/(b.y-a.y)))
        }
        if(hits.length!==2)continue
        const [a,b]=hits
        for(let i=0;i<angles.length;i++){
          const [sin,cos]=angles[i],u=a.z*cos-a.x*sin,w=b.z*cos-b.x*sin
          if((u>0)===(w>0))continue
          const t=u/(u-w)
          const d=(a.x+(b.x-a.x)*t)*cos+(a.z+(b.z-a.z)*t)*sin
          const side=i+(d<0?angles.length:0)
          layers[j][side]=Math.max(layers[j][side],Math.abs(d))
        }
      }
    }
  })
  const stats=rays=>{
    const sorted=[...rays].sort((a,b)=>a-b)
    return [48,86,95].map(i=>Math.round(sorted[i]))
  }
  const envelope=(a,b)=>stats(layers[a].map((v,i)=>Math.max(v,layers[b][i])))
  return {base:envelope(0,1),wall:envelope(2,3),top:stats(layers[4])}
}

const results=[]
for(const spec of Object.values(WC3_UNIT_SPECS)){
  if(!spec.building||spec.neutral)continue
  const code=spec.rawcode
  const bytes=gunzipSync(await readFile(new URL('models/'+models[code]+'.glb.gz',base)))
  const {scene,animations}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
  const clips=new Map(animations.map(c=>[c.name.toLowerCase().replace(/\s+/g,' '),c]))
  scene.scale.setScalar(fieldModelScale(spec))
  scene.rotation.y=-Math.PI/4
  const mixer=new AnimationMixer(scene)
  for(const uprooted of spec.ancient?[false,true]:[false]){
    const clip=selectWc3Clip(clips,spec,'stand',{uprooted})
    mixer.stopAllAction()
    if(clip)mixer.clipAction(clip).play()
    mixer.update(.03)
    scene.updateMatrixWorld(true)
    const dims=profile(scene)
    const upgrades=WC3_DEPENDENCIES[spec.id].upgradesTo
    results.push({code,name:spec.name,uprooted,pose:clip?.name,scale:fieldModelScale(spec),r:spec.r,...dims,upgrades})
    console.log(code+(uprooted?'*':''), spec.r,dims.base.join('/'),dims.wall.join('/'),dims.top.join('/'),upgrades.map(k=>k.slice(4)).join(','))
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(scene)
}
await mkdir(output,{recursive:true})
await writeFile(new URL('sections.json',output),JSON.stringify({heights,results},null,2))
