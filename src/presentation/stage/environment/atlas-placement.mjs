import * as T from 'three'
import {coastalWalkable} from '../../../domain/shared.ts'
import {seeded,wave} from './terrain/surface.ts'
import {BIOMES,shorePalette,biomeModels,kioskSign} from './atlas-biomes.mjs'
import {populateMargins,survey} from './atlas-margins.mjs'
import {ruinAt,ruinPalette} from './atlas-ruins.mjs'
import {separation} from './prop-seats.mjs'

export function placementIds(style){
  return [...biomeModels(style),...(ruinPalette[style]??[])]
}

// Draw without replacement so sites do not repeat a single variant while
// omitting other suitable models. Same map and biome always give the same mix.
function sampler(ids,random,reserved){
  const pool=ids.filter(id=>id!==reserved)
  return ()=>{
    if(!pool.length)pool.push(...ids)
    return pool.splice(Math.floor(random()*pool.length),1)[0]
  }
}

// A hard silhouette requires an existing obstruction. A walkable tile may
// carry only low relief. Neither policy uses cameras or live actor positions.
function owner(id){return /^D(0[1-7]|16|52)-/.test(id)}
function copyAt(assets,id,span,limit,angle){
  const object=assets.copy(id)
  const {size,center}=assets.extent(id)
  const kiosk=id==='D30-02'
  const k=Math.min(span/Math.max(1,Math.hypot(size.x,size.z+(kiosk?24:0))),limit/Math.max(size.y,.1))
  const part=new T.Group()
  part.name='atlas.'+id
  part.userData={id,plant:owner(id),height:size.y*k}
  part.rotation.y=angle
  part.scale.setScalar(k)
  object.position.x-=center.x
  object.position.z-=center.z
  part.add(object)
  if(kiosk){
    // Keep the sign beside the awning, inside the same surveyed footprint.
    const sign=assets.copy(kioskSign)
    sign.scale.setScalar(.38)
    sign.rotation.y=-.19
    sign.position.set(-size.x*.28,0,size.z*.5+8)
    part.add(sign)
    part.userData.ids=[id,kioskSign]
  }
  return part
}

// Shallow impact rims and fine cracks sit on the sampled ground. Keep the
// original relief and normals, bending only the privately owned copy.
function drape(part,region){
  const {x,y,z}=part.position
  const k=part.scale.x
  if(!region||[[34,0],[-34,0],[0,34],[0,-34]].every(([u,v])=>Math.abs(region.heightAt(x+u,z+v)-y)<.04))return
  const p=new T.Vector3(),owned=[]
  part.updateMatrixWorld(true)
  part.traverse(node=>{
    if(!node.isMesh)return
    const geo=node.geometry=node.geometry.clone()
    const a=geo.attributes.position
    for(let i=0;i<a.count;i++){
      p.fromBufferAttribute(a,i).applyMatrix4(node.matrixWorld)
      a.setY(i,a.getY(i)+(region.heightAt(p.x,p.z)-y)/k)
    }
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    owned.push(geo)
  })
  part.userData.dispose=()=>{for(const geo of owned)geo.dispose()}
}

async function smallSites(root,assets,{map,layout,region,size},palette,random,yieldFrame,shouldYield){
  const keep=[...layout.ores,...layout.homes,...layout.bays,...(region?.vents??[])]
  const {width,height}=size
  const stride=Math.max(132,Math.ceil(Math.sqrt(width*height/1550)))
  const pick=sampler(palette,random)
  for(let z=0;z<height;z+=stride)for(let x=0;x<width;x+=stride){
    if(x===0&&shouldYield?.())await yieldFrame()
    const u=x+stride*(.14+.72*random()),v=z+stride*(.14+.72*random())
    if(u<36||v<36||u>width-36||v>height-36)continue
    if(keep.some(p=>(u-p.x)**2+(v-p.y)**2<110**2))continue
    if(region){
      const point=region.fieldAt(u,v)
      if(!point.walk||point.ramp||point.flooded||!region.walkable({x:u,y:v},23))continue
      if(Math.max(Math.abs(region.heightAt(u+18,v)-point.bed),Math.abs(region.heightAt(u-18,v)-point.bed),
        Math.abs(region.heightAt(u,v-18)-point.bed),Math.abs(region.heightAt(u,v+18)-point.bed))>1.7)continue
    }else if(map==='coastal'&&!coastalWalkable({x:u,y:v},23))continue
    if(layout.rocks.some(p=>(u-p.x)**2+(v-p.y)**2<(p.r+25)**2))continue
    const density=wave(923,u/294,v/341)
    if(random()>.24+.66*density)continue
    const id=pick(),ground=/^D1[78]-/.test(id)
    const span=ground?58+random()*31:22+random()*21
    if(ground){
      const r=span/2+2
      if(region&&!region.walkable({x:u,y:v},r))continue
      if(map==='coastal'&&!coastalWalkable({x:u,y:v},r))continue
      if(layout.rocks.some(p=>(u-p.x)**2+(v-p.y)**2<(p.r+r)**2))continue
    }
    const low=copyAt(assets,id,span,owner(id)?10:5,random()*Math.PI*2)
    low.position.set(u,(region?.heightAt(u,v)??0)-(ground?0:.17),v)
    if(ground)drape(low,region)
    root.add(low)
  }
}

async function shoreSites(root,assets,context,style,rand,yieldFrame,shouldYield){
  const {map,region,size}=context
  if((!region&&map!=='coastal')||!shorePalette[style])return
  const field=survey(context)
  const pick=sampler(shorePalette[style],rand)
  const offsets=[[1,0],[0,1],[0,-1],[-1,0]]
  const rim=Array.from({length:12},(_,i)=>[46*Math.sin(i*Math.PI/6),46*Math.cos(i*Math.PI/6)])
  const step=Math.max(195,Math.floor(Math.sqrt(size.width*size.height/1800)))
  for(let z=80;z<size.height-80;z+=step)for(let x=80;x<size.width-80;x+=step){
    if(x===80&&shouldYield?.())await yieldFrame()
    const u=x+rand()*45,v=z+rand()*45,p=field(u,v)
    if(p.walk||p.flooded===false||p.bed>p.water-4||p.bed<p.water-80)continue
    if(!offsets.some(([a,b])=>field(u+a*154,v+b*154).walk))continue
    if(rim.some(([a,b])=>{
      const q=field(u+a,v+b)
      return q.walk||q.flooded===false||q.bed>p.water-1
    }))continue
    const id=pick()
    const reef=copyAt(assets,id,62+rand()*27,31,rand()*Math.PI*2)
    reef.position.set(u,p.water-reef.userData.height*.17,v)
    root.add(reef)
  }
}

export async function populateAtlas(root,assets,style,context,sites,yieldFrame,shouldYield){
  const biome=BIOMES[style]
  const random=seeded([...style].reduce((n,c)=>Math.imul(n^c.charCodeAt(0),16777619),17233))
  // Reserve one already-blocked site for the signature prop. Never invent
  // a new obstruction when the map has no suitable sites.
  const home=context.layout.homes[0]
  const rank=p=>home?Math.hypot(p.x-home.x,p.z-home.y)-p.r*4:-p.r
  let feature
  if(biome.feature)for(const p of sites){
    if(!p.quay&&(!feature||rank(p)<rank(feature)))feature=p
  }
  const ruins=ruinPalette[style]??[]
  const pick=sampler([...biome.major,...ruins],random,feature&&biome.feature)
  for(const spot of sites){
    if(shouldYield?.())await yieldFrame()
    // The narrow quay was surveyed only for the bespoke rooted cliff.
    // A circular obstruction is required for free-standing models.
    if(spot.quay)continue
    const {x,z,r,h}=spot
    const id=spot===feature?biome.feature:pick()
    const yaw=(random()-.5)*1.25+(random()>.55?-.44:.18)
    const nominal=r*(1.65+.24*random()),limit=Math.min(173,r*2.03)
    const clearance=context.region?r:separation(spot,sites,feature)
    if(clearance<18)continue
    const span=Math.min(nominal,clearance*1.9)
    const ruin=ruins.includes(id)
    const prop=ruin?ruinAt(assets,style,id,span,limit,yaw):copyAt(assets,id,span,limit,yaw)
    const elevation=context.region?.heightAt(x,z)??Math.min(15,h*.72)
    const inset=ruin||Number(id.slice(1,3))>=22?Math.min(prop.userData.height*.05,2):Math.min(prop.userData.height*.12,6)
    prop.position.set(x,elevation-inset,z)
    prop.userData.seat={x,z,radius:span*.5,host:r}
    prop.userData.landmark=true
    prop.userData.feature=id===biome.feature
    root.add(prop)
  }
  await smallSites(root,assets,context,biome.minor,random,yieldFrame,shouldYield)
  await shoreSites(root,assets,context,style,random,yieldFrame,shouldYield)
  await populateMargins(root,assets,style,context,yieldFrame,shouldYield)
}
