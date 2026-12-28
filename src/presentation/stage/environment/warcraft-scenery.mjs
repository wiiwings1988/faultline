import {sceneryIndex} from './wc3-scenery-index.mjs'
import {sceneryKey} from './warcraft-scenery-key.mjs'

const scenes=new WeakMap()
const unpack=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const placement=([kindId,variant,x,y,angle,scaleX,scaleY,scaleZ])=>
  ({kindId,variant,x,y,angle,scaleX,scaleY,scaleZ,scale:scaleX})

// These records never enter LocalData or the worker. Resolve only a known
// local pack; the map file cannot supply a module path or executable code.
export function getWarcraftScenery(region){
  return scenes.get(region?.crosscraft)
}
export async function prepareWarcraftScenery(region,loader){
  const source=region?.crosscraft
  if(source?.source!=='warcraft'||scenes.has(source))return
  const w=region.size.width/16,h=region.size.height/16
  const key=sceneryKey(source,w,h)
  const file=sceneryIndex[key]
  if(!file)return
  const mod=await loader.loadModule(file)
  const stream=new Blob([unpack(mod.default)]).stream().pipeThrough(new DecompressionStream('gzip'))
  const {columns,rows,water,planted,props,ground,palette,tileset,depth,cliffs}=await new Response(stream).json()
  const wet=unpack(water),tiles=unpack(ground)
  const measured=depth?unpack(depth):undefined
  if((measured&&measured.length!==tiles.length)||w!==columns||h!==rows||wet.length!==w*h||tiles.length!==(w/3+1)*(h/3+1)||
      planted.length!==source.trees.length)throw Error('地图与本地场景数据不一致')
  const trees=planted.map(placement)
  if(trees.some((p,i)=>p.x!==source.trees[i].x||p.y!==source.trees[i].y))throw Error('本地林木点位不匹配')
  const scenery={key,trees,tileset,cliffs:cliffs?unpack(cliffs):undefined,depth:measured,props:props.map(placement),columns,rows,palette,tiles,
    shallow:Uint8Array.from(wet,v=>Number(v===2)),flooded:Uint8Array.from(wet,v=>Number(v!==0))}
  scenes.set(source,scenery)
  return scenery
}
