import {SourceRims} from './source-rims.mjs'
import * as T from 'three'
import {AmbientLayer} from './decoration-motion.mjs'
import {surfaceIds} from './atlas-materials.mjs'
import {sourceCells} from './source-ground.mjs'
import {brushCover} from './warcraft-brush.mjs'
import {fitCrossing,seatCrossing} from './source-crossings.mjs'
import {fitBench,fitWall,mountWall} from './source-wall.mjs'

const sector=512
const greenery=/^D(0[1-7]|16|52)-/
const groundDetail=/^D(06|07|09|13|14|17|18|37|46|50)-|^D22-03$/
const grass=new Set(['G04-01','G18-01'])
const stone=new Set(['G05-01','G05-02','G17-01','G23-01'])
const bits=surfaceIds.map(id=>grass.has(id)?1:stone.has(id)?2:0)
const scatter=/^D(0[67]-0[123]|08-0[34]|09-02|14-04|15-03|16-0[13])$/

// Repeated grass tufts, fallen bones and loose stones have no prescribed
// facing. Use the same local transform for their mesh, contact and sockets.
// Reject angles that would require shrinking or displacing the piece.
function scatterAngle(item,size,k,width,depth,swap){
  const {id,x,z}=item
  const base=swap?Math.PI/2:0
  if(!scatter.test(id))return base
  const hash=Math.imul(x,73856093)^Math.imul(z,19349663)
  const facing=base+(hash<0?Math.PI:0)
  const phase=((hash>>>7)&65535)/65535-.5
  for(const turn of [2.7,.9,.3]){
    const yaw=facing+phase*turn
    const c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw))
    if(k*(c*size.x+s*size.z)<=width&&k*(c*size.z+s*size.x)<=depth)return yaw
  }
  return facing
}

// Free-positioned industrial sprites sometimes describe tightly packed
// rows on a single ledge. Respect both neighbours without coalescing anchors.
function equipmentRoom(anchors,assets){
  const sites=anchors.filter(p=>/^D(30|38|39|40|42|45)-/.test(p.id)&&assets.has(p.id))
  const space=new Map()
  sites.sort((a,b)=>a.x-b.x)
  for(let i=0;i<sites.length;i++)for(let j=i+1;j<sites.length;j++){
    const a=sites[i],b=sites[j]
    if(b.x-a.x>360)break
    const dx=Math.abs(a.x-b.x),dz=Math.abs(a.z-b.z)
    if(dz>360||!dx&&!dz)continue
    const first=assets.extent(a.id).size,second=assets.extent(b.id).size
    // Tanks pack by diameter. Axis-aligned stalls need separation on
    // either axis, not clearance for both of their bounding spheres.
    let span=.97*Math.hypot(dx,dz)
    if(/^D(30|40)-/.test(a.id)&&/^D(30|40)-/.test(b.id)){
      if(a.id.startsWith('D30-')||b.id.startsWith('D30-')){
        span=.97*Math.max(dx,2*dz/(first.z/first.x+second.z/second.x))
      }
      space.set(a,Math.min(space.get(a)??Infinity,span/first.x))
      space.set(b,Math.min(space.get(b)??Infinity,span/second.x))
    }else{
      space.set(a,Math.min(space.get(a)??Infinity,span/Math.hypot(first.x,first.z)))
      space.set(b,Math.min(space.get(b)??Infinity,span/Math.hypot(second.x,second.z)))
    }
  }
  return space
}

// An editor footprint is not necessarily filled by its silhouette. Seat the
// model at the recorded centre. Do not relocate it onto a nearby random rock.
function fit(item,assets,region,scaleLimit=Infinity){
  const {id,x,z,w,h}=item
  if(id==='D23-02'||id==='D24-02')return fitCrossing(item,assets,region)
  const {size,center}=assets.extent(id)
  const site=region.fieldAt(x,z)
  const swap=(size.x>size.z)!==(w>h)&&w!==h&&Math.max(size.x,size.z)>Math.min(size.x,size.z)*1.32
  const width=64*Math.min(10,Math.max(1,w)),depth=64*Math.min(10,Math.max(1,h))
  const plant=greenery.test(id),low=groundDetail.test(id)
  const ground=region.heightAt(x,z)
  // Keep the contact patch narrow on a walkable centre, especially at
  // a transition or a ramp. None of these props contributes a blocker.
  const span=plant?1.08:low?.99:.93
  const stump=id==='D04-01'&&(region.art?.era===0||region.art?.era===4)
  const aquatic=id==='D16-02'&&ground<=site.water+1
  const desert=region.art?.era===5
  const vertical=stump?23:aquatic?24:id==='D15-03'?45:id==='D15-01'?22:
    desert&&id==='D05-01'?44:desert&&id.startsWith('D35-')?25:
    id==='D31-01'?121:id==='D14-01'?21:low?18:site.ramp?20:site.walk?(plant?80:44):148
  const k=Math.min(scaleLimit,span*width/Math.max(1,swap?size.z:size.x),
    span*depth/Math.max(1,swap?size.x:size.z),vertical/Math.max(1,size.y))
  const height=size.y*k
  // Fallen trophies need not all face the camera. Keep the longest
  // projected dimension within their original footprint.
  const yaw=id==='D14-01'&&!swap ? .38*Math.sin(x*.031+z*.095) :
    scatterAngle(item,size,k,span*width,span*depth,swap)
  const bench=fitBench(item,region,size,k,yaw,scaleLimit*Math.hypot(size.x,size.z)/2)
  if(bench)return bench
  const wall=fitWall(item,assets,region)
  if(wall)return wall
  const y=ground-(low?Math.min(.13,height*.04):Math.min(height*.065,5))
  // A small fern can grow from a cliff or the edge of a stream. Orient
  // the whole rosette to the rooted patch; never shear leaf-card UVs.
  let lean
  if(id.startsWith('D06-')){
    const r=Math.max(4,.46*k*Math.min(size.x,size.z)),at=region.heightAt
    // Include both diagonals to catch a ledge under a single frond.
    const span=Math.SQRT1_2*r
    const a=at(x-span,z-span)-at(x+span,z+span),b=at(x-span,z+span)-at(x+span,z-span)
    const dx=at(x-r,z)-at(x+r,z)+Math.SQRT1_2*(a+b)
    const dz=at(x,z-r)-at(x,z+r)+Math.SQRT1_2*(a-b)
    if(Math.hypot(dx,dz)>.6*r)lean=new T.Vector3(dx,4*r,dz).normalize()
  }
  return {id,x,z,y,height,plant,yaw,k,cx:center.x,cz:center.z,lean,
    contact:/^D(09|14|17|18)-/.test(id)?region.heightAt:null,
    point:{x,y:z-(y+height*.45)/Math.tan(.70),depth:Math.max(315,height*2.35)}}
}

// Small pieces resting on a slope use the actual height under their
// footprint. Only non-flat instances need private vertex buffers.
function conformContact(item,part){
  const {x,z,k,cx,cz,yaw,contact}=item
  const c=Math.cos(yaw),s=Math.sin(yaw),level=contact(x,z),owned=[]
  part.traverse(node=>{
    if(!node.isMesh)return
    const p=node.geometry.attributes.position
    let copy
    for(let i=0;i<p.count;i++){
      const a=p.getX(i)-cx,b=p.getZ(i)-cz
      const diff=contact(x+k*(a*c+b*s),z+k*(b*c-a*s))-level
      if(Math.abs(diff)<.06)continue
      copy??=node.geometry.clone()
      copy.attributes.position.setY(i,p.getY(i)+diff/k)
    }
    if(!copy)return
    node.geometry=copy
    copy.computeVertexNormals()
    copy.computeBoundingBox()
    copy.computeBoundingSphere()
    owned.push(copy)
  })
  if(owned.length)part.addEventListener('removed',()=>{for(const g of owned)g.dispose()})
}

function mount(item,assets){
  const {id,x,y,z,height,plant,k,yaw,cx,cz}=item
  const part=new T.Group(),model=assets.copy(id)
  part.userData={id,height,plant,pad:item.pad??0}
  part.name='source.'+id
  part.scale.set(item.sx??k,k,item.sz??k)
  part.rotation.y=yaw
  if(item.lean)part.quaternion.premultiply(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),item.lean))
  part.position.set(x,y,z)
  model.position.x-=cx
  model.position.z-=cz
  part.add(model)
  seatCrossing(item,part)
  mountWall(item,part,model)
  if(item.contact)conformContact(item,part)
  return part
}

// Keep the stage's fine wind-blown blades and stone chips only on the
// corresponding original brush. Large props always come from source anchors.
function coverMask(layout){
  // An unpaved metal surface borrows weathering from mineral brushes.
  // It must not inherit their free-standing boulders and gravel.
  if(layout.era===1||layout.era===2)return ()=>0
  const {anchors}=layout,width=layout.width*4,height=layout.height*4
  const slots=sourceCells(layout,surfaceIds)
  if(layout.warcraft)return brushCover(layout,slots,bits)
  const mask=Uint8Array.from(slots,id=>bits[id]??0)
  for(const {x,z,w,h} of anchors){
    const left=Math.max(0,Math.floor(x/16-w*2)),top=Math.max(0,Math.floor(z/16-h*2))
    const right=Math.min(width,Math.ceil(x/16+w*2)),bottom=Math.min(height,Math.ceil(z/16+h*2))
    for(let j=top;j<bottom;j++)mask.fill(0,j*width+left,j*width+right)
  }
  return (x,z)=>mask[Math.floor(z/16)*width+Math.floor(x/16)]
}

// Geometry and materials are owned by AtlasAssets. Only visible sectors
// instantiate the hierarchies. Camera moves never pick different variants.
export class SourceDecor {
  blocks=new Map()
  items=[]
  constructor(root,assets,region,layout,wind){
    this.root=root
    this.assets=assets
    this.wind=wind
    const known=new Map(),room=equipmentRoom(layout.anchors,assets)
    for(const anchor of layout.anchors){
      const {id,x,z}=anchor
      if(!known.has(id))known.set(id,assets.has(id))
      if(!known.get(id)){layout.stats.unknown++;continue}
      const item=fit(anchor,assets,region,room.get(anchor))
      this.items.push(item)
      const left=Math.floor(x/sector)*sector,top=Math.floor(z/sector)*sector
      const key=left+','+top
      if(!this.blocks.has(key))this.blocks.set(key,{left,top,items:[],pad:0})
      const block=this.blocks.get(key)
      // A bridge end can still be visible long after its centre has left
      // the screen. Include the offset deck and its outer stone facing at
      // both levels of culling, without expanding unrelated sectors.
      if(item.bridge){
        const radius=Math.hypot(item.width/2+16+Math.abs(item.u),item.length/2+Math.abs(item.v))
        item.pad=Math.max(0,radius-110)
        block.pad=Math.max(block.pad,item.pad)
      }
      block.items.push(item)
    }
    layout.stats.props=this.items.length
    this.cover=coverMask(layout)
    this.rims=new SourceRims(root,layout,region,assets.uniforms,this.items)
  }
  locations(plants){
    if(this.index&&this.indexPlants===plants)return this.index
    this.indexPlants=plants
    const index=this.index=new Map()
    for(const item of this.items){
      if(item.plant&&!plants)continue
      if(!index.has(item.id))index.set(item.id,[])
      index.get(item.id).push(item.point)
    }
    return index
  }
  landmark(center,plants){
    let best=Infinity,focus
    for(const item of this.items){
      if(item.plant&&!plants)continue
      const score=Math.hypot(item.x-center.x,item.z-center.y)-Math.min(135,item.height)*4
      if(score<best){best=score;focus=item.point}
    }
    return focus
  }
  mountedOrder=[]
  drop(block){
    if(!block.root)return
    block.motion.dispose()
    block.root.removeFromParent()
    block.root.clear()
    block.root=block.motion=null
    const idx=this.mountedOrder.indexOf(block)
    if(idx>=0)this.mountedOrder.splice(idx,1)
  }
  update(time,camera,plants,creep=null){
    const {x,y,w,h}=camera.bounds()
    this.rims.update({x,y,w,h},camera.factor)
    for(const block of this.blocks.values()){
      const {left,top,pad}=block
      if(camera.factor<.35||left+sector<x-240-pad||left>x+w+240+pad||top+sector<y-240-pad||top>y+h+465+pad){
        if(block.root)block.root.visible=false
        continue
      }
      if(!block.root){
        block.root=new T.Group()
        for(const item of block.items)block.root.add(mount(item,this.assets))
        block.motion=new AmbientLayer(block.root,this.wind)
        const animated=new Set(block.motion.list.map(p=>p.object))
        this.root.add(block.root)
        block.root.updateMatrixWorld(true)
        for(const child of block.root.children){
          if(animated.has(child)||child===block.motion.particles?.mesh)continue
          child.matrixAutoUpdate=false
          child.matrixWorldAutoUpdate=false
        }
        this.mountedOrder.push(block)
        // Evict only the oldest off-screen sector when the cache grows beyond 24 sectors,
        // eliminating synchronous geometry/normal rebuild stutters during normal map panning.
        if(this.mountedOrder.length>24){
          for(let i=0;i<this.mountedOrder.length;i++){
            const candidate=this.mountedOrder[i]
            if(candidate!==block&&candidate.root&&!candidate.root.visible){
              this.drop(candidate)
              break
            }
          }
        }
      }
      block.root.visible=true
      for(const node of block.root.children){
        const p=node.position,extra=node.userData.pad
        const buried=!!(creep&&/^D0[67]-/.test(node.userData.id||'')&&creep.isCoveredAt(p.x,p.z,6))
        node.visible=(!node.userData.plant||plants)&&!buried&&p.x>=x-220-extra&&p.x<=x+w+220+extra&&
          p.z>=y-190-extra&&p.z<=y+h+445+extra
      }
      block.motion.update(time)
    }
  }
  buildPrewarmGroup(){
    const group=new T.Group()
    const seen=new Set()
    for(const mesh of this.rims.cache.values())if(mesh){group.add(mesh.clone());break}
    for(const item of this.items){
      if(seen.has(item.id))continue
      seen.add(item.id)
      group.add(mount(item,this.assets))
    }
    return group
  }
  reset(){this.rims.reset();for(const block of this.blocks.values())this.drop(block);this.mountedOrder.length=0}
  dispose(){this.reset();this.rims.dispose();this.blocks.clear();this.items.length=0}
}
