import {mapLayout,mapSize,coastalWalkable} from '../../../domain/shared.ts'
import {surfaceIds} from './atlas-materials.mjs'
import {sourceCells} from './source-ground.mjs'
import {daylightDirection} from './daylight.mjs'
import {BIOMES} from './atlas-biomes.mjs'

// Mean scene-linear reflectance of the 496² interiors of surface-color.jpg
// in atlas/01. Keep the survey independent of which sectors are visible.
const swatches=[
  [.167,.136,.106],[.088,.057,.035],[.008,.059,.087],[.015,.123,.148],[.149,.133,.042],[.154,.132,.098],
  [.107,.108,.117],[.060,.074,.102],[.086,.110,.132],[.029,.033,.038],[.002,.003,.010],[.064,.082,.099],
  [.115,.053,.033],[.074,.089,.094],[.053,.070,.091],[.023,.047,.124],[.051,.054,.060],[.065,.054,.058],
  [.389,.063,.009],[.082,.039,.040],[.128,.111,.119],[.050,.093,.020],[.184,.167,.104],[.176,.183,.169],
  [.142,.122,.062],[.120,.111,.175],[.351,.172,.072],[.552,.295,.108],[.425,.214,.094],[.296,.149,.080],
  [.019,.014,.023],[.102,.247,.327],[.537,.640,.731],[.699,.758,.788],[.075,.061,.122],[.089,.058,.095],
]
const neutral=[.167,.137,.098],stone=[.205,.191,.16],plant=[.065,.148,.029],iron=[.108,.137,.155],rust=[.245,.094,.043]
const shade=id=>swatches[surfaceIds.indexOf(id)]
function propColor(id,leaf){
  if(leaf)return plant
  if(/^D(35|22)-/.test(id))return rust
  if(/^D(2[5-9]|08|09|21|12)-/.test(id))return stone
  if(/^D14-/.test(id))return [.41,.34,.22]
  return iron
}

export function indirectSurvey(env,step,plants){
  const map=env.map,{width,height}=mapSize(map)
  const themes=env.themes,layer=themes?.active,layout=layer?.layout,style=themes?.style
  const region=env.storm?.ground.region
  const terrain=map==='coastal'||map==='training'?null:region
  const biome=BIOMES[style]
  const slots=layout?sourceCells(layout,surfaceIds):null
  const base=shade(biome?.land[0])??(style==='road'?iron:neutral)
  const second=shade(biome?.land[1])??plant
  const wall=shade(biome?.land[2])??stone
  const water=shade(biome?.water)??swatches[2]
  const heightAt=layer?.relief?.heightAt??terrain?.heightAt??(
    map==='coastal'?(x,z)=>coastalWalkable({x,y:z})?0:-36:()=>0)
  const surfaceAt=slots?(x,z)=>{
    const key=Math.floor(z/16)*layout.width*4+Math.floor(x/16)
    return swatches[slots[key]]??(layout.water?.[key]?water:base)
  }:terrain?(x,z)=>{
    const location=terrain.fieldAt(x,z)
    if(location.flooded||location.bed<location.water)return water
    return location.rock>.48?wall:location.grass>.38?second:base
  }:()=>base
  const obstacles=[]
  if(!terrain)for(const {x,y,r} of mapLayout(map).rocks){
    obstacles.push({x,z:y,radius:r*.81,height:r*.68,color:wall})
  }
  function add(id,x,z,scale,rise,leaf,seat){
    if(!rise||rise<12||leaf&&!plants)return
    const dims=id&&themes.atlas?.has(id)?themes.atlas.extent(id).size:null
    const radius=dims?Math.min(dims.x,dims.z)*scale*(leaf?.26:.44):seat?.radius??rise*.42
    if(!(radius>6))return
    obstacles.push({x,z,height:rise*(leaf?.63:.91),radius,color:propColor(id,leaf)})
  }
  if(layer?.decor){
    // Anchors are stable even when culling or camera movement evicts a mesh.
    for(const item of layer.decor.items){
      if(item.bridge||item.wall)continue
      add(item.id,item.x,item.z,item.k,item.height,item.plant)
    }
  }else if(layer){
    for(const obj of layer.root.children){
      const {height:rise,id,plant:leaf,seat}=obj.userData
      if(!rise&&['theme.foundry','theme.service-shaft','theme.rooted-cliff'].includes(obj.name)){
        // These fitted groups carry a surveyed seat rather than an atlas ID.
        // The principal mesh is in the seat's frame. Never include a crane
        // sweep, chimney plume, rotating sign or other animated attachment.
        const tree=obj.name==='theme.rooted-cliff'
        const body=obj.getObjectByName(tree?'A_Slate':obj.name==='theme.service-shaft'?'Shaft':'Foundry')
        if(!body?.geometry)continue
        if(!body.geometry.boundingBox)body.geometry.computeBoundingBox()
        const {min,max}=body.geometry.boundingBox
        const {x,z}=obj.position
        const height=obj.position.y+(body.position.y+max.y*body.scale.y)*obj.scale.y-heightAt(x,z)
        const radius=seat?.radius??Math.min(Math.abs(obj.scale.x)*(max.x-min.x),obj.scale.z*(max.z-min.z))*.4
        if(height>8&&radius>0)obstacles.push({x,z,radius:radius*.88,height,color:tree?wall:iron})
      }else add(id,obj.position.x,obj.position.z,Math.abs(obj.scale.x),rise,leaf,seat)
    }
  }
  return {width,height,step:Math.max(step,width/640,height/640),heightAt,surfaceAt,obstacles,sunDirection:daylightDirection(style)}
}
