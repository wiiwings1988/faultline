// PLACEHOLDER_SC2. The scene is attached beside the generic storm mesh so
// the original and alternative styles share one survey, clock and weather.
import * as T from 'three'
import {createMaterials,isVegetation} from './materials.mjs'

// The usual 8-bit relief chart clips at -64. Keep the full elevation of
// all three pools and the unmodified shore profile for rain and fog.
function reliefChart(region){
  const cols=region.size.width/16+1,rows=region.size.height/16+1
  const data=new Uint16Array(cols*rows*4)
  const half=T.DataUtils.toHalfFloat
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const {bed,water}=region.fieldAt(i*16,j*16)
    const k=(j*cols+i)*4
    data[k]=half(bed>=water?1:0)
    data[k+1]=half(Math.max(0,1-Math.abs(bed-water)/23))
    data[k+2]=half((Math.max(bed,water)+64)/320)
    data[k+3]=half(1)
  }
  const t=new T.DataTexture(data,cols,rows,T.RGBAFormat,T.HalfFloatType)
  t.minFilter=t.magFilter=T.LinearFilter
  t.needsUpdate=true
  return t
}

function chartsFor(scene){
  const charts={}
  const linear=new Set(scene.materials.map(m=>m[1]))
  linear.add(scene.materials[10][0])
  for(const [key,bitmap] of Object.entries(scene.images)){
    const t=new T.Texture(bitmap)
    t.name='BelShir.'+key
    t.flipY=false
    if(key!=='normal'&&!linear.has(Number(key)))t.colorSpace=T.SRGBColorSpace
    if(key!=='normal'&&key!=='color')t.wrapS=t.wrapT=T.RepeatWrapping
    t.anisotropy=4
    t.needsUpdate=true
    charts[key]=t
  }
  const span=scene.w*scene.h*8*8*4
  for(let i=0;i<2;i++){
    const t=new T.DataTexture(scene.mask.subarray(i*span,(i+1)*span),scene.w*8,scene.h*8,T.RGBAFormat)
    t.minFilter=t.magFilter=T.LinearFilter
    t.needsUpdate=true
    charts['mask'+i]=t
  }
  return charts
}

export class BelShirSurface {
  root=new T.Group()
  plants=new T.Group()
  constructor(parent,scene,ground){
    this.root.name='environment.belshir'
    this.root.add(this.plants)
    this.charts=chartsFor(scene)
    this.charts.shore=reliefChart(ground.region)
    this.materials=createMaterials(scene,this.charts,ground)
    for(const {mid,position,normal,surface,uv0,uv1,index} of scene.meshes){
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.BufferAttribute(position,3))
      g.setAttribute('normal',new T.BufferAttribute(normal,3))
      g.setAttribute('belSurface',new T.BufferAttribute(surface,3))
      g.setAttribute('uv',new T.BufferAttribute(uv0,2))
      if(uv1)g.setAttribute('uv1',new T.BufferAttribute(uv1,2))
      g.setIndex(new T.BufferAttribute(index,1))
      g.computeBoundingSphere()
      const mesh=new T.Mesh(g,this.materials.get(mid))
      mesh.name='BelShir.sector.'+mid
      mesh.matrixAutoUpdate=false
      const kind=scene.materials[mid][5]
      mesh.castShadow=![5,6,8,9].includes(kind)
      mesh.receiveShadow=true
      if(isVegetation(mid)){
        g.boundingSphere.radius+=14
        this.plants.add(mesh)
      }else this.root.add(mesh)
    }
    parent.add(this.root)
  }
  dispose(){
    this.root.removeFromParent()
    this.root.traverse(node=>node.geometry?.dispose())
    this.materials.dispose()
    for(const t of Object.values(this.charts))t.dispose()
    this.root.clear()
  }
}
