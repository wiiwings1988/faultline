import * as T from 'three'
import {coastalWalkable} from '../../../domain/shared.ts'
import {coastalReliefHeight,coastalSeaLevel} from './coastal/relief.mjs'
import {lump,smooth,wave} from './terrain/surface.ts'

import {marginGroups as groups,marginPalette} from './atlas-biomes.mjs'
const {grass,talus,cliff,shore:bank}=groups.jungle
const {fold}=groups.desert,lava=groups.volcanic.shore,ice=groups.glacier.shore

// Coordinates are local to the cross-section. The high bank lies at -Z,
// the water (or lower landing) at +Z, and X runs along the contour.
function heading(field,x,z,key,step){
  const dx=field(x-step,z)[key]-field(x+step,z)[key]
  const dz=field(x,z-step)[key]-field(x,z+step)[key]
  const drop=Math.hypot(dx,dz)
  if(drop<.01)return
  const s=dx/drop,c=dz/drop
  return {
    x,z,s,c,drop,
    at:(u,v)=>field(x+u*c+v*s,z-u*s+v*c),
  }
}

function rampAt(field,x,z){
  const line=heading(field,x,z,'bed',16)
  if(!line||line.drop<2)return
  // Trace the actual walkable width, not the nominal slope paint. An open
  // flank or a single transition cell must never manufacture a pass.
  const flank=sign=>{
    for(let u=4;u<=236;u+=8){
      const q=line.at(u*sign,0)
      if(!q.walk)return !q.flooded&&!line.at((u+24)*sign,0).walk?u:0
    }
    return 0
  }
  const left=flank(-1),right=flank(1)
  if(!left||!right||left+right<48||left+right>264)return
  const shift=(right-left)*.5
  const middle=line.at(shift,0),high=line.at(shift,-48),low=line.at(shift,48)
  if(!middle.ramp||!middle.walk||!high.walk||!low.walk||high.bed-low.bed<10)return
  return {...line,x:x+line.c*shift,z:z-line.s*shift,half:(left+right)*.5,
    base:middle.bed,width:left+right+120,id:cliff[3],rise:28}
}

function shoreAt(field,x,z,options){
  const line=heading(field,x,z,'bed',36)
  if(!line)return
  let a=-40,b=40
  const wet=q=>!q.walk&&q.flooded!==false&&q.bed<q.water
  if(wet(line.at(0,a))||!wet(line.at(0,b)))return
  for(let i=0;i<6;i++){
    const middle=(a+b)/2
    if(wet(line.at(0,middle)))b=middle
    else a=middle
  }
  // Reject narrow channels and crossing decks. A fragment sits on a
  // continuous shoreline and follows its tangent, never across the water.
  for(const u of [-36,0,36]){
    if(wet(line.at(u,b-25))||!wet(line.at(u,b+26)))return
  }
  const level=line.at(0,b).water
  const rise=line.at(0,b-30).bed-level
  if(rise<2)return
  const pick=options===bank?(rise>=24?0:1):Number(lump(72,x,z)>.5)
  const id=options[pick]??options[0]
  return {...line,x:x+line.s*b,z:z+line.c*b,base:level,rise:Math.min(rise,57),
    width:85+32*lump(318,x,z),id,shore:true}
}

function dryAt(field,x,z,point,palette){
  if(palette.fold){
    // Distinguish the recessed bowl from a raised mound by the heights of
    // opposing neighbours. A hillside alone is neither.
    const dx=(field(x-38,z).bed+field(x+38,z).bed)*.5-point.bed
    const dz=(field(x,z-38).bed+field(x,z+38).bed)*.5-point.bed
    if(dx*dz<=0||Math.abs(dx+dz)<9)return
    const a=6.28*lump(415,x,z)
    return {x,z,s:Math.sin(a),c:Math.cos(a),width:92,base:point.bed,id:fold[dx>0?0:1]}
  }
  const line=heading(field,x,z,'bed',32)
  if(!line)return
  const bottom=line.at(0,34),top=line.at(0,-30)
  if(bottom.flooded||bottom.ramp||top.ramp)return
  // Snow tongues and cooled crust also cling to the dry slopes of
  // obstructed ridges. Broken ice and molten rims require a flooded side.
  if((palette.shore===ice||palette.shore===lava)&&line.drop>=7&&line.drop<24&&point.rock>.4){
    return {...line,width:86,base:point.bed,id:palette.shore[1]}
  }
  if(!palette.cliff||line.drop<24||top.bed-bottom.bed<22)return
  const a=line.at(-40,0),b=line.at(40,0)
  const turn=point.bed-(a.bed+b.bed)*.5
  const id=Math.abs(turn)<6?cliff[0]:turn>0?cliff[1]:cliff[2]
  return {...line,width:100,base:bottom.bed,rise:Math.min(100,top.bed-bottom.bed),id}
}

function fringeAt(field,x,z,point,palette){
  const leaves=palette.grass&&(!palette.talus||point.grass>.08&&point.rock<.21)
  const line=heading(field,x,z,leaves?'grass':'rock',46)
  if(!line||line.drop<.21)return
  const id=leaves?grass[Number(line.drop<.76)]:talus[Number(line.drop>.61)]
  for(const u of [-39,0,39])for(const v of [-19,19]){
    const q=line.at(u,v)
    if(q.ramp||!q.walk||q.flooded||Math.abs(q.bed-point.bed)>3)return
  }
  return {...line,base:point.bed,width:68+lump(131,x,z)*20,id,fringe:true}
}

// Fit the whole profile on a common support instead of dropping individual
// vertices at a mask boundary. A ceiling over the route and the outer skirt
// propagates inward, with bounded slope in both axes. The whole column of
// material then moves as one, preserving the original rock/leaf thickness.
function support(region,site,size,peak,wall){
  const {x,z,s,c,base,width,half,shore}=site
  const elevation=region?.heightAt??coastalReliefHeight
  const open=region?.walkable??coastalWalkable
  const step=4
  const rx=Math.ceil((half?half+size.x/2-17:width/2)/step)+1
  const rz=Math.ceil((half?size.z:size.z*width/size.x)/2/step)+1
  const stride=2*rx+1,bed=new Float32Array(stride*(2*rz+1))
  for(let j=-rz;j<=rz;j++)for(let i=-rx;i<=rx;i++){
    const u=i*step,v=j*step
    const wx=x+c*u+s*v,wz=z-s*u+c*v
    const floor=elevation(wx,wz)-base
    const ground=shore?Math.max(0,floor):floor
    const edge=Math.abs(i)>=rx-1||Math.abs(j)>=rz-1
    const route=(half&&Math.abs(u)<=half)||open({x:wx,y:wz})||
      open({x:wx-3,y:wz-3})||open({x:wx-3,y:wz+3})||
      open({x:wx+3,y:wz-3})||open({x:wx+3,y:wz+3})
    const top=wall&&!half?Math.min(peak,ground+28):ground+peak
    bed[(j+rz)*stride+i+rx]=route||edge?ground-10:top
  }
  // Express the maximum tilt in model units. An edge retains the same
  // texel density allowance even when a shore segment has been resized.
  const climb=step*1.5/(half?1:width/size.x)
  for(let i=0;i<bed.length;i++){
    if(i%stride)bed[i]=Math.min(bed[i],bed[i-1]+climb)
    if(i>=stride)bed[i]=Math.min(bed[i],bed[i-stride]+climb)
  }
  for(let i=bed.length-1;i>=0;i--){
    if((i+1)%stride)bed[i]=Math.min(bed[i],bed[i+1]+climb)
    if(i+stride<bed.length)bed[i]=Math.min(bed[i],bed[i+stride]+climb)
  }
  return (u,v)=>{
    const a=u/step+rx,b=v/step+rz
    const k=Math.floor(a)+stride*Math.floor(b)
    return T.MathUtils.lerp(T.MathUtils.lerp(bed[k],bed[k+1],a%1),
      T.MathUtils.lerp(bed[k+stride],bed[k+stride+1],a%1),b%1)-peak
  }
}

function fit(root,assets,context,site){
  const {x,z,s,c,base,id,width,half,rise,fringe,shore}=site
  const {region}=context
  const object=assets.copy(id)
  const {size,center}=assets.extent(id)
  const scale=width/size.x
  const wall=cliff.includes(id)||id===bank[0]
  const yScale=half?rise/65:wall?(rise+6)/(shore?47:65):scale
  const lift=half?-12:wall?-2:shore?.34:-.22
  const surface=fringe?null:support(region,site,size,(center.y+size.y*.5)*yScale+lift,wall)
  const part=new T.Group()
  part.name='atlas.margin.'+id
  part.position.set(x,base,z)
  part.rotation.y=Math.atan2(s,c)
  part.userData={id,plant:grass.includes(id),height:rise??size.y*scale}
  part.add(object)

  // Only this placement owns the fitted buffers. Normals and bounds must
  // follow the deformation in both the colour and the shadow passes.
  const owned=[]
  part.userData.dispose=()=>{for(const g of owned)g.dispose();owned.length=0}
  let exposed=0
  object.traverse(node=>{
    if(!node.isMesh)return
    const g=node.geometry=node.geometry.clone()
    owned.push(g)
    const p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const a=p.getX(i)-center.x,b=p.getZ(i)-center.z,y=p.getY(i)
      let u=a*scale,v=b*scale
      if(half){
        // The source has a central ramp and two shoulders starting at ±17.
        // Keep the original terrain exposed throughout the measured cut.
        u=Math.sign(a)*(Math.min(1,Math.abs(a)/17)*half+Math.max(0,Math.abs(a)-17))
        v=b
      }
      let h
      if(fringe){
        const ground=(region?.heightAt(x+c*u+s*v,z-s*u+c*v)??0)-base
        const envelope=Math.max(Math.abs(a)*2/size.x,Math.abs(b)*2/size.z)
        h=ground+T.MathUtils.lerp(Math.min(4,y*scale)-.32,-3,smooth(.66,1,envelope))
      }else h=surface(u,v)+y*yScale+lift
      if(!fringe&&!shore&&exposed<8&&i%4===0&&h+base>region.heightAt(x+c*u+s*v,z-s*u+c*v)+1){
        exposed++
      }
      p.setXYZ(i,u,h,v)
    }
  })
  // A cliff squeezed between two roads sometimes has no usable shoulder.
  // Try another surveyed site instead of recording a buried landmark.
  if(!fringe&&!shore&&exposed<8){
    part.userData.dispose()
    return false
  }
  for(const g of owned){
    g.computeVertexNormals()
    g.computeBoundingBox()
    g.computeBoundingSphere()
  }
  root.add(part)
  return true
}

export function survey({region,map}){
  if(region)return region.fieldAt
  return (x,z)=>{
    const coast=map==='coastal'
    const walk=!coast||coastalWalkable({x,y:z})
    return {walk,bed:walk?0:coastalReliefHeight(x,z),water:coast?coastalSeaLevel:-Infinity,
      grass:wave(923,x/294,z/341),rock:wave(453,x/161,z/179)}
  }
}

export async function populateMargins(root,assets,style,context,yieldFrame,shouldYield){
  const palette=groups[style]
  if(!palette||!marginPalette[style].length)return
  const {layout,region,size:{width,height}}=context
  const field=survey(context)
  const walk=region?.walkable??(context.map==='coastal'?coastalWalkable:null)
  const reserved=[]
  for(const p of [...layout.ores,...layout.homes,...layout.bays,...layout.starts,...(region?.vents??[])]){
    reserved.push({x:p.x,z:p.y,r:70})
  }
  for(const {x,y,r} of layout.rocks)reserved.push({x,z:y,r})
  for(const node of root.children){
    const {x,z}=node.position
    reserved.push({x,z,r:node.userData.landmark?92:22})
  }

  const bins={ramp:[],shore:[],relief:[],fringe:[]}
  const step=Math.max(44,Math.ceil(Math.sqrt(width*height/31000)))
  for(let i=0;i*step<width-80;i++)for(let j=0;j*step<height-80;j++){
    if(j===0&&shouldYield?.())await yieldFrame()
    const x=72+i*step+Math.floor(lump(31,i,j)*step)
    const z=72+j*step+Math.floor(lump(73,i,j)*step)
    if(x>=width-72||z>=height-72)continue
    const q=field(x,z)
    if(q.ramp){
      if(q.walk&&palette.cliff)bins.ramp.push({x,z,q})
      continue
    }
    // A low shelf can also be a dry bank. Let the shoreline search
    // confirm a crossing instead of excluding the whole lowland.
    if(palette.shore&&Math.abs(q.bed-q.water)<35)bins.shore.push({x,z,q})
    if(region&&!q.walk&&q.bed>q.water+9&&(palette.cliff||palette.fold||palette.shore===lava)){
      bins.relief.push({x,z,q})
    }else if(q.walk&&(palette.grass||palette.talus))bins.fringe.push({x,z,q})
  }

  const limits={ramp:8,shore:14,relief:10,fringe:8}
  const near=(x,z,r)=>reserved.some(p=>(p.x-x)**2+(p.z-z)**2<(p.r+r)**2)
  for(const [kind,points] of Object.entries(bins)){
    let remaining=limits[kind]
    // Deterministic shuffle gives every map quadrant a chance before the cap.
    for(let i=points.length-1;i>=0&&remaining;i--){
      if((i&31)===0&&shouldYield?.())await yieldFrame()
      const j=Math.min(i,Math.floor(lump(167,i,17)*(i+1)))
      const {x,z,q}=points[j]
      points[j]=points[i]
      const site=kind==='ramp'?rampAt(field,x,z):
        kind==='shore'?shoreAt(field,x,z,palette.shore):
        kind==='relief'?dryAt(field,x,z,q,palette):
        fringeAt(field,x,z,q,palette)
      if(!site)continue
      const r=site.width*.55
      if(Math.min(site.x,site.z,width-site.x,height-site.z)<r)continue
      if(site.half){
        // Reserve the two real shoulders. The exposed ramp between them
        // stays clear even when there is a ground tuft on the landing.
        const d=site.half+28
        if(near(site.x+d*site.c,site.z-d*site.s,58)||near(site.x-d*site.c,site.z+d*site.s,58))continue
      }else if(near(site.x,site.z,r))continue
      if(site.fringe&&walk&&!walk({x,y:z},r))continue
      // Fitting samples the entire cross-section and bends a private mesh.
      // Keep the original trial order and cap even across frame boundaries.
      if(shouldYield?.())await yieldFrame()
      if(!fit(root,assets,context,site))continue
      reserved.push({x:site.x,z:site.z,r:r+86})
      remaining--
    }
  }
}
