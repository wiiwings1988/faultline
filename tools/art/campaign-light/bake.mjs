// PLACEHOLDER_SC2. Sample Campaign 02 reference poses without opening a page.
import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {AnimationClip,AnimationMixer,Matrix3,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const here=dirname(fileURLToPath(import.meta.url))
const assets=resolve(here,'../../../assets/placeholder-sc2')
const output=join(assets,'campaign-light')
// Keep the original spans for the local AO radius, independent of portrait reframing.
const portraits=[
  {id:'marine',clip:'Stand',span:.294,keep:/MarineMain|Marine_eye/i},
  {id:'hydra',clip:'Stand',span:2.14,keep:/BodyTeeth|Eyes/i},
  {id:'templar',clip:'Stand 03',span:1.49,keep:/12\s*[-_]\s*Default/i},
]

// Only the skinned geometry is used. Avoid the browser's image decoder in Node.
globalThis.self=globalThis
globalThis.createImageBitmap=async()=>({width:1,height:1})

function appendMesh(mesh,surface){
  const {geometry,skeleton}=mesh
  const {position,normal,skinIndex,skinWeight}=geometry.attributes
  const {points,normals,faces,parts}=surface
  const start=points.length
  const bind=new Matrix3().setFromMatrix4(mesh.bindMatrix)
  const inverse=new Matrix3().setFromMatrix4(mesh.bindMatrixInverse)
  const world=new Matrix3().getNormalMatrix(mesh.matrixWorld)
  const skin=skeleton.bones.map((bone,i)=>new Matrix3().setFromMatrix4(
    bone.matrixWorld.clone().multiply(skeleton.boneInverses[i])))
  const v=new Vector3(),n=new Vector3(),direction=new Vector3()
  for(let i=0;i<position.count;i++){
    points.push(mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld).toArray())
    v.fromBufferAttribute(normal,i).applyMatrix3(bind)
    n.set(0,0,0)
    for(let k=0;k<4;k++){
      const weight=skinWeight.getComponent(i,k)
      if(weight===0)continue
      const bone=skinIndex.getComponent(i,k)
      n.addScaledVector(direction.copy(v).applyMatrix3(skin[bone]),weight)
    }
    normals.push(n.applyMatrix3(inverse).applyNormalMatrix(world).toArray())
  }
  const idx=geometry.index.array
  for(let i=0;i<idx.length;i+=3)faces.push([start+idx[i],start+idx[i+1],start+idx[i+2]])
  parts.push([mesh.material.name,start,position.count])
}

async function sample({id,clip,span,keep}){
  const bytes=readFileSync(join(assets,'campaign',id+'.glb'))
  const {scene,animations}=await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  const mixer=new AnimationMixer(scene)
  const idle=mixer.clipAction(AnimationClip.findByName(animations,clip)).play()
  idle.time=idle.getClip().duration*.25
  mixer.update(0)
  scene.updateMatrixWorld(true)
  const surface={id,span,points:[],normals:[],faces:[],parts:[]}
  scene.traverse(mesh=>{
    if(!mesh.isMesh)return
    if(keep.test(mesh.material.name)||mesh.geometry.attributes.position.count>580)appendMesh(mesh,surface)
  })
  return surface
}

const work=mkdtempSync(join(here,'.bake-'))
try {
  const surfaces=[]
  for(const portrait of portraits)surfaces.push(await sample(portrait))
  writeFileSync(join(work,'surfaces.json'),JSON.stringify(surfaces))
  execFileSync('blender',[
    '--factory-startup','--background','--python-exit-code','1','--python',join(here,'occlusion.py'),'--',work,
  ],{cwd:work,stdio:'inherit',env:{...process.env,TMPDIR:work,PYTHONDONTWRITEBYTECODE:'1'}})
  mkdirSync(output,{recursive:true})
  for(const name of ['portrait-ao.bin','portrait-parts.json'])renameSync(join(work,name),join(output,name))
}finally{
  rmSync(work,{recursive:true,force:true})
}
