import * as T from 'three'
import {surfaceIds} from './atlas-materials.mjs'
import {sourceCells} from './source-ground.mjs'
import {originalWarcraft} from './storm/warcraft-water.mjs'

// All distances are world units. These are the same lattice and terrace
// heights as the local survey. This module never changes the survey itself.
const step=16,terrace=72
const dryPit=1,wet=2,foot=4
const kinds=surfaceIds.map(id=>/^G(08|14|15)-/.test(id)?dryPit:/^G(03|24)-/.test(id)?wet:0)
const byte=v=>Math.round(255*T.MathUtils.clamp(v,0,1))

// A painted water doodad replaces the original brush. The physical data
// marks those cells as blocked, not necessarily as water. Only join them
// back to an adjacent basin, never flood an isolated decoration or bridge.
function classes(layout,w,h){
  const {anchors,walk,water,waterBeds}=layout
  const slots=sourceCells(layout,surfaceIds)
  const mask=new Uint8Array(w*h)
  for(let i=0;i<mask.length;i++){
    if(!walk[i])mask[i]=water?.[i]?wet:(kinds[slots[i]]??0)
  }
  for(const {x,z,w:width,h:depth} of anchors){
    const left=Math.max(0,Math.floor(x/step-width*2)),right=Math.min(w,Math.ceil(x/step+width*2))
    const top=Math.max(0,Math.floor(z/step-depth*2)),bottom=Math.min(h,Math.ceil(z/step+depth*2))
    let shore=false
    if(waterBeds&&water){
      for(let j=Math.max(0,top-2);j<Math.min(h,bottom+2)&&!shore;j++){
        for(let i=Math.max(0,left-2);i<Math.min(w,right+2);i++){
          if(water[j*w+i]){shore=true;break}
        }
      }
    }
    for(let j=top;j<bottom;j++)for(let i=left;i<right;i++){
      const k=j*w+i
      if(walk[k])continue
      mask[k]|=foot
      if(!shore)continue
      const bed=waterBeds[(j>>2)*layout.width+(i>>2)]
      if(kinds[bed]===wet){
        mask[k]=foot|wet
        slots[k]=bed
      }
    }
  }
  return mask
}

// The existing bed can add a rocky boss to every entirely blocked corner.
// Keep the actual strata, including genuine drops between high and low
// ground, but remove the boss under a trunk, a building or a water sprite.
function survey(layout,region){
  const w=layout.width*4,h=layout.height*4,stride=w+1
  const {walk,elevation}=layout
  const mask=classes(layout,w,h)
  const level=region.fieldAt(0,0).water
  const bed=new Float32Array(stride*(h+1))
  const relief=new Uint8Array(bed.length)
  for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
    const k=j*stride+i
    const old=region.fieldAt(i*step,j*step).bed
    bed[k]=old
    let count=0,grade=0,water=0,pit=0,base=0,pinned=false
    for(let z=Math.max(0,j-1);z<=Math.min(j,h-1);z++)for(let x=Math.max(0,i-1);x<=Math.min(i,w-1);x++){
      const n=z*w+x
      if(walk[n])pinned=true
      if(mask[n]&wet)water++
      if(mask[n]&dryPit)pit++
      if(mask[n]&foot)base++
      if(elevation)grade+=elevation[n]
      count++
    }
    // Even one walkable cell owns all four vertices, including its ramps.
    if(pinned)continue
    const shelf=elevation?grade*terrace/count:Math.max(0,Math.round((old-31)/terrace)*terrace)
    if(water){
      // Keep an existing deep riverbed. Drowned ground needs a short
      // overlap under the moving surface so a wave trough cannot open it.
      bed[k]=Math.min(old,level-(water===count?13:3))
    }else if(pit){
      // Void and magma are shaded on the terrace itself. Stay above the
      // river's seven-unit overlap band, with one sloped rim at the lip.
      bed[k]=T.MathUtils.lerp(shelf,level+12,pit/count)
    }else if(base||elevation){
      bed[k]=shelf+(base?0:Math.min(2.5,Math.max(0,old-shelf)*.052))
    }else continue
    relief[k]=base||water||pit?2:1
  }
  if(elevation)roundCorners(bed,relief,w,h,level)
  return bedData(w,h,bed,relief,level)
}

// Diagonal height steps otherwise alternate between two axis-aligned
// walls every 16 units. Round only the inside and outside corners of a
// blocked cliff. Keep both landings, the waterline, bridges, anchored
// pieces and every vertex incident to a walkable cell at its exact height.
function roundCorners(bed,relief,w,h,level){
  const stride=w+1,src=bed.slice()
  for(let j=1;j<h;j++)for(let i=1;i<w;i++){
    const k=j*stride+i
    if(relief[k]!==1)continue
    const y=src[k],a=src[k-1],b=src[k+1],c=src[k-stride],d=src[k+stride]
    if(Math.min(y,a,b,c,d)<=level+12)continue
    const dx=Math.max(Math.abs(y-a),Math.abs(y-b))
    const dz=Math.max(Math.abs(y-c),Math.abs(y-d))
    const turn=T.MathUtils.smoothstep(Math.min(dx,dz),terrace*.15,terrace*.75)
    if(turn>0)bed[k]=y+turn*T.MathUtils.clamp((a+b+c+d-4*y)*.19,-24,24)
  }
}

function bedData(w,h,bed,relief,level,region){
  const stride=w+1
  const index=(i,j)=>T.MathUtils.clamp(j,0,h)*stride+T.MathUtils.clamp(i,0,w)
  function heightAt(x,z){
    const u=T.MathUtils.clamp(x/step,0,w),v=T.MathUtils.clamp(z/step,0,h)
    const i=Math.min(w-1,Math.floor(u)),j=Math.min(h-1,Math.floor(v)),k=j*stride+i
    // Manual seats only copy the rendered terraces. Preserve the survey
    // for the rest of the map, including water-only chunks.
    if(region&&!(relief[k]||relief[k+1]||relief[k+stride]||relief[k+stride+1]))return region.heightAt(x,z)
    const a=u-i,b=v-j
    const y=a+b<=1?bed[k]*(1-a-b)+bed[k+1]*a+bed[k+stride]*b:
      bed[k+stride+1]*(a+b-1)+bed[k+1]*(1-b)+bed[k+stride]*(1-a)
    return Math.max(y,level)
  }
  return {w,h,level,bed,relief,index,heightAt,local:!!region}
}

// The ground shaders also use the field's packed rock coefficient. A
// flattened triangle with the old 100% rock flag still paints a dark disk.
// True walls remain shaded by their slope. Keep the shared texture handles
// so depth, wet film, river, rain impacts and snow see the same geometry.
function charts(ground,data,undo){
  const {bed,relief,level}=data
  const field=ground.uniforms.stormField.value,shore=ground.shoreMask
  function edit(texture){
    const bytes=texture.image.data
    texture.image.data=bytes.slice()
    texture.needsUpdate=true
    undo.push(()=>{texture.image.data=bytes;texture.needsUpdate=true})
    return texture.image.data
  }
  const f=edit(field),s=edit(shore)
  const edits=data.edits
  for(let n=0;n<(edits?.length??bed.length);n++){
    const k=edits?edits[n]:n
    if(!relief[k])continue
    const p=k*4,y=bed[k]
    f[p+1]=0
    f[p+2]=byte((y+64)/320)
    s[p]=y>=level?255:0
    s[p+1]=byte(1-T.MathUtils.smoothstep(Math.abs(y-level),0,23))
    s[p+2]=byte((Math.max(level,y)+64)/320)
  }
}

// storm/ground.mjs emits regular terraces in row-major order. A seat changes
// its own vertices and the four neighbours used by the finite differences.
// Intersect each block separately so both copies of a seam are refreshed.
// Irregular border strips and authored surveys keep the general mesh path.
function fitTerrace(mesh,data,undo){
  const source=mesh.geometry,p=source.attributes.position,last=p.count-1
  const x0=p.getX(0)/step,z0=p.getZ(0)/step
  const x1=p.getX(last)/step,z1=p.getZ(last)/step
  const width=x1-x0+1
  if(width<1||width*(z1-z0+1)!==p.count||x0<0||z0<0||x1>data.w||z1>data.h)return false
  const {bed,relief,index,rows}=data
  let copy
  for(let j=z0;j<=z1;j++){
    const row=rows[j]
    if(!row)continue
    for(const i of row){
      if(i<x0||i>x1)continue
      if(!copy){
        copy=source.clone()
        mesh.geometry=copy
        undo.push(()=>{mesh.geometry=source;copy.dispose()})
      }
      const a=(j-z0)*width+i-x0,k=index(i,j)
      const {position,normal,driftRoom}=copy.attributes
      position.setY(a,bed[k])
      if(relief[k]===2)driftRoom.setX(a,0)
      const dx=bed[index(i-1,j)]-bed[index(i+1,j)]
      const dz=bed[index(i,j-1)]-bed[index(i,j+1)]
      const len=Math.hypot(dx,step*2,dz)
      normal.setXYZ(a,dx/len,step*2/len,dz/len)
    }
  }
  if(copy){
    copy.computeBoundingSphere()
    copy.boundingSphere.radius+=30
  }
  return true
}

function adjust(mesh,ground,data,waterMaterial,undo){
  const {w,h,bed,relief,level,index}=data
  const source=mesh.geometry,water=!!source.attributes.current
  if(data.local&&water)return
  const ready=data.local&&data.pending?.get(mesh)
  if(ready&&ready.source===source){
    data.pending.delete(mesh)
    if(ready.geometry!==source){
      mesh.geometry=ready.geometry
      undo.push(()=>{mesh.geometry=source;ready.geometry.dispose()})
    }
    return
  }
  if(data.local&&mesh.name==='storm.terrace'&&fitTerrace(mesh,data,undo))return
  const src=source.attributes.position
  const at=a=>index(src.getX(a)/step,src.getZ(a)/step)
  const inside=a=>src.getX(a)>=0&&src.getX(a)<=w*step&&src.getZ(a)>=0&&src.getZ(a)<=h*step
  let dirty=false
  for(let a=0;a<src.count&&!dirty;a++){
    const i=src.getX(a)/step,j=src.getZ(a)/step
    if(!inside(a))continue
    dirty=relief[index(i,j)]||relief[index(i-1,j)]||relief[index(i+1,j)]||
      relief[index(i,j-1)]||relief[index(i,j+1)]
  }
  if(!dirty)return
  const copy=source.clone()
  mesh.geometry=copy
  undo.push(()=>{mesh.geometry=source;copy.dispose()})
  const {position,normal,current,driftRoom}=copy.attributes
  for(let a=0;a<position.count;a++){
    if(!inside(a))continue
    const k=at(a),i=position.getX(a)/step,j=position.getZ(a)/step
    if(data.local&&!relief[k]&&!relief[index(i-1,j)]&&!relief[index(i+1,j)]&&
        !relief[index(i,j-1)]&&!relief[index(i,j+1)])continue
    if(water){
      const depth=level-bed[k]
      current.setZ(a,depth)
      current.setW(a,T.MathUtils.smoothstep(depth,0,34))
      continue
    }
    position.setY(a,bed[k])
    if(relief[k]===2)driftRoom.setX(a,0)
    const dx=bed[index(i-1,j)]-bed[index(i+1,j)]
    const dz=bed[index(i,j-1)]-bed[index(i,j+1)]
    const len=Math.hypot(dx,step*2,dz)
    normal.setXYZ(a,dx/len,step*2/len,dz/len)
  }
  if(water)return
  copy.computeBoundingSphere()
  copy.boundingSphere.radius+=30
  if(data.local)return

  // StormGround only emits river triangles where the old bed passed
  // below the waterline + 7. Add exactly the missing quads of submerged
  // footprints, using the same flow attributes, winding and wave shader.
  const indices=source.index.array,extra=[],points=[],up=[],flow=[]
  const vertices=new Map()
  const vertex=a=>{
    if(vertices.has(a))return vertices.get(a)
    const x=src.getX(a),z=src.getZ(a),p=ground.region.fieldAt(x,z)
    const depth=level-position.getY(a),n=points.length/3
    points.push(x,level,z)
    up.push(0,1,0)
    flow.push(p.flowX,p.flowZ,depth,T.MathUtils.smoothstep(depth,0,34))
    vertices.set(a,n)
    return n
  }
  for(let i=0;i<indices.length;i+=6){
    const a=indices[i],b=indices[i+1]
    if(Math.min(src.getY(a),src.getY(b),src.getY(a+1),src.getY(b+1))<=level+7)continue
    if(Math.min(position.getY(a),position.getY(b),position.getY(a+1),position.getY(b+1))>level+7)continue
    for(let j=0;j<6;j++)extra.push(vertex(indices[i+j]))
  }
  if(!extra.length)return
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geometry.setAttribute('normal',new T.Float32BufferAttribute(up,3))
  geometry.setAttribute('current',new T.Float32BufferAttribute(flow,4))
  geometry.setIndex(extra)
  geometry.computeBoundingSphere()
  geometry.boundingSphere.radius+=7
  const patch=new T.Mesh(geometry,waterMaterial)
  patch.name='source.river-extension'
  patch.receiveShadow=true
  ground.root.add(patch)
  undo.push(()=>{patch.removeFromParent();geometry.dispose()})
}

export function sourceRelief(layout,region){
  if(layout.warcraft)return originalWarcraft(layout,region)
  return fittedSurface(survey(layout,region))
}

// A manual theme has no authored cut under a prop. Form a small ledge
// entirely inside each surveyed blocker. Adjacent walkable vertices, ramps
// and water keep the unmodified world heights.
export function landmarkRelief(region,seats){
  let active
  return {
    heightAt:(x,z)=>active?.heightAt(x,z)??region.heightAt(x,z),
    restore(){active?.restore();active=null},
    // A pending style must sample its own seats before replacing the live
    // terrain. Inputs refer to the unmodified render lattice.
    prepare(terraces){
      if(!seats.length)return null
      const w=region.size.width/step,h=region.size.height/step
      const bed=new Float32Array((w+1)*(h+1)),relief=new Uint8Array(bed.length)
      const level=region.fieldAt(0,0).water
      const edits=[],rows=[]
      function touch(i,j){
        if(i<0||j<0||i>w||j>h)return
        const row=rows[j]??=new Set()
        row.add(i)
      }
      function dry(x,z){
        const q=region.fieldAt(x,z)
        return !q.walk&&!q.flooded&&!q.ramp&&q.bed>q.water+2
      }
      // Copy the existing render lattice. No map-wide reseeding or
      // duplicate calls into the pathfinding survey on a style change.
      for(const {geometry} of terraces){
        const p=geometry.attributes.position
        for(let i=0;i<p.count;i++)bed[p.getZ(i)/step*(w+1)+p.getX(i)/step]=p.getY(i)
      }
      for(const {x,z,radius,top} of seats){
        const reach=radius+step*2
        for(let j=Math.max(0,Math.floor((z-reach)/step));j<=Math.min(h,(z+reach)/step);j++){
          for(let i=Math.max(0,Math.floor((x-reach)/step));i<=Math.min(w,(x+reach)/step);i++){
            const X=i*step,Z=j*step,k=j*(w+1)+i,d=Math.hypot(X-x,Z-z)
            if(d>=reach||region.walkable({x:X,y:Z},24))continue
            if(relief[k]!==2){
              if(!dry(X-8,Z-8)||!dry(X-8,Z+8)||!dry(X+8,Z-8)||!dry(X+8,Z+8))continue
              edits.push(k)
              touch(i,j);touch(i-1,j);touch(i+1,j);touch(i,j-1);touch(i,j+1)
            }
            bed[k]=T.MathUtils.lerp(top-.45,bed[k],T.MathUtils.smoothstep(d,radius+step,reach))
            relief[k]=2
          }
        }
      }
      if(!edits.length)return null
      const data={...bedData(w,h,bed,relief,level,region),edits,rows}
      const fit=fittedSurface(data)
      return {
        heightAt:fit.heightAt,restore:fit.restore,
        async prepareGeometry(yieldFrame,shouldYield){
          // Never clone the outgoing seat-adjusted mesh. The original
          // geometry handle is checked again during the atomic handover.
          data.pending=new Map()
          for(const {mesh,geometry:source} of terraces){
            if(shouldYield())await yieldFrame()
            const part={source,geometry:source},undo=[]
            try{
              if(fitTerrace(part,data,undo))data.pending.set(mesh,part)
            }catch(error){
              undo.pop()?.()
              throw error
            }
          }
        },
        disposePending(){
          if(!data.pending)return
          for(const {source,geometry} of data.pending.values())if(geometry!==source)geometry.dispose()
          data.pending=null
        },
        apply(ground){
          fit.apply(ground)
          edits.length=0
          rows.length=0
        },
      }
    },
    apply(ground,prepared){
      if(active||!seats.length)return
      active=prepared===undefined
        ?this.prepare(ground.root.children.filter(n=>n.name==='storm.terrace'))
        :prepared
      active?.apply(ground)
    }
  }
}

function fittedSurface(data){
  const undo=[]
  function restore(){
    while(undo.length)undo.pop()()
  }
  function apply(ground){
    if(undo.length)return
    try{
      charts(ground,data,undo)
      const meshes=ground.root.children.slice()
      const waterMaterial=meshes.find(n=>n.name==='storm.river')?.material??ground.river.material
      for(const mesh of meshes){
        if(mesh.isMesh&&(mesh.geometry.attributes.driftRoom||mesh.geometry.attributes.current)){
          adjust(mesh,ground,data,waterMaterial,undo)
        }
      }
    }catch(error){
      restore()
      throw error
    }
  }
  return {heightAt:data.heightAt,apply,restore}
}
