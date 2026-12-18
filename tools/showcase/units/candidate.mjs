import {inspectGlb} from '../../art/generation/glb.mjs'
import {Box3,Group,LoadingManager,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// Keep the original hierarchy for skinning, but drop foreign cameras, lights
// and clips before the loader creates them. Never fetch optional decoders.
function staticScene(json){
  const compressed=(json.extensionsRequired??[]).find(name=>
    ['KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_texture_basisu'].includes(name))
  if(compressed)throw Error('候选件暂不支持 '+compressed+'，请导出未压缩的 GLB')
  json.animations=[]
  json.cameras=[]
  for(const node of json.nodes??[]){
    delete node.camera
    if(node.extensions)delete node.extensions.KHR_lights_punctual
  }
}

function resources(){
  const objects=new Set(),images=new Set()
  function texture(t){
    if(!t?.isTexture)return
    objects.add(t)
    if(t.image?.close)images.add(t.image)
  }
  function collect(node){
    if(node.geometry)objects.add(node.geometry)
    if(node.skeleton)objects.add(node.skeleton)
    if(node.isInstancedMesh)objects.add(node)
    const materials=Array.isArray(node.material)?node.material:[node.material]
    for(const mat of materials){
      if(!mat||objects.has(mat))continue
      objects.add(mat)
      for(const value of Object.values(mat))texture(value)
    }
  }
  function dispose(){
    for(const item of objects)item.dispose()
    for(const image of images)image.close()
    objects.clear()
    images.clear()
  }
  return {collect,texture,dispose}
}

function frameMesh(scene){
  if(!scene)throw Error('候选件没有可展示的默认场景')
  const bounds=new Box3(),p=new Vector3(),ignored=[]
  scene.updateMatrixWorld(true)
  scene.traverse(node=>{
    if(node.isLine||node.isPoints||node.isLight||node.isCamera)ignored.push(node)
    if(!node.isMesh)return
    if(node.isInstancedMesh)throw Error('候选件仅支持单体，请先将实例展开为普通网格')
    node.castShadow=node.receiveShadow=true
    // Use actual triangle vertices in their loaded pose, not declared
    // accessor bounds or unreferenced vertices in a shared attribute.
    const {attributes,index}=node.geometry
    const count=index?.count??attributes.position.count
    for(let i=0;i<count;i++){
      node.getVertexPosition(index?index.getX(i):i,p)
      bounds.expandByPoint(p.applyMatrix4(node.matrixWorld))
    }
  })
  for(const node of ignored){
    // A non-mesh node can own a valid mesh child. Preserve its transform.
    if(node.children.length){
      const group=new Group()
      group.matrixAutoUpdate=false
      group.matrix.copy(node.matrix)
      node.parent.add(group)
      for(const child of node.children.slice())group.add(child)
    }
    node.removeFromParent()
  }
  const height=bounds.max.y-bounds.min.y
  const center=bounds.getCenter(p)
  if(!(height>0)||![height,center.x,center.z,2.3/height].every(Number.isFinite))
    throw Error('候选件的默认场景没有有效的三维网格高度')
  const root=new Group(),fit=new Group()
  fit.scale.setScalar(2.3/height)
  fit.position.set(-center.x,-bounds.min.y,-center.z).multiplyScalar(fit.scale.y)
  fit.add(scene)
  root.add(fit)
  root.updateMatrixWorld(true)
  return root
}

function singleModel(root,triangles,pool){
  let taken=false
  function detach(){root.removeFromParent()}
  return {
    triangles,
    create(team,index){
      if(taken||index>0)throw Error('候选件只支持单体展示')
      taken=true
      return {root,sample(){},dispose:detach}
    },
    dispose(){
      taken=true
      detach()
      root.clear()
      pool.dispose()
    }
  }
}

export async function createCandidate(buffer){
  const {triangles}=inspectGlb(new Uint8Array(buffer))
  const manager=new LoadingManager(),urls=new Set(),pool=resources()
  let parser,failed=false
  manager.setURLModifier(url=>{
    if(url.startsWith('blob:'))urls.add(url)
    else if(!url.startsWith('data:')){
      failed=true
      throw Error('候选件禁止访问外部资源')
    }
    return url
  })
  manager.onError=()=>{failed=true}
  const loader=new GLTFLoader(manager)
  loader.register(p=>{
    parser=p
    return {name:'LocalCandidate',beforeRoot:()=>staticScene(p.json)}
  })
  try{
    const gltf=await loader.parseAsync(buffer,'')
    for(const scene of gltf.scenes)scene.traverse(pool.collect)
    // GLTFLoader can recover from an image decode error with a null map.
    // That would silently show the wrong surface on a candidate.
    const textures=await Promise.all(Object.values(parser.textureCache))
    if(failed||textures.includes(null))throw Error('候选件内嵌贴图无法解码，请使用 PNG 或 JPEG')
    return singleModel(frameMesh(gltf.scene),triangles,pool)
  }catch(error){
    // A geometry failure may race a successful bitmap decode. Those images
    // may never reach a material or even a scene in the rejected parse.
    const sources=await Promise.allSettled(Object.values(parser?.sourceCache??{}))
    for(const result of sources)if(result.status==='fulfilled')pool.texture(result.value)
    pool.dispose()
    if(/draco|meshopt|ktx2/i.test(error.message))
      throw Error('候选件暂不支持此压缩格式，请导出未压缩的 GLB',{cause:error})
    throw error
  }finally{
    for(const url of urls)URL.revokeObjectURL(url)
  }
}
