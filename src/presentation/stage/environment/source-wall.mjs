import * as T from 'three'

// Source anchors identify the whole tile motif, including both sides of a
// step. Find its actual tangent and the clear interval inside the cliff.
function wallAt({x,z,w,h},region){
  const height=(a,b)=>region.heightAt(x+a,z+b)
  const reach=Math.min(80,32*Math.max(w,h))
  const levels=[]
  let dx=0,dz=0
  for(let r=16;r<=reach;r+=16)for(let j=-32;j<=32;j+=16){
    const a=height(-r,j),b=height(r,j),c=height(j,-r),d=height(j,r)
    levels.push(a,b,c,d)
    dx+=a-b
    dz+=c-d
  }
  levels.sort((a,b)=>a-b)
  const low=levels[3],high=levels.at(-4),rise=high-low
  if(rise<35||low< -2)return
  const yaw=Math.atan2(dx,dz),s=Math.sin(yaw),c=Math.cos(yaw)
  const point=(u,v)=>({x:x+u*c+v*s,y:z-u*s+v*c})
  const at=(u,v)=>height(u*c+v*s,-u*s+v*c)
  const free=(u,v)=>region.walkable(point(u,v))
  return {low,high,rise,yaw,at,free}
}

// Measure the lip at several stations. Irregular corners of a recessed
// door can leave much less room than the authored rectangular footprint.
function section(site,width){
  const {at,free,low,rise}=site
  let lip=Infinity,outer=Infinity,inner=-Infinity,mid=0,n=0
  const half=width/2
  for(let i=-8;i<=8;i++){
    const u=half*i/8
    let edge
    for(let v=-96;v<=96;v+=2){
      if(at(u,v)>=low+.5*rise||at(u,v-2)<low+.5*rise)continue
      edge=v
      break
    }
    if(edge===undefined)return
    mid+=edge
    n++
    let back=edge,front=edge,crest=edge
    while(front<112&&!free(u,front))front+=2
    while(back> -112&&!free(u,back-2))back-=2
    while(crest> -112&&at(u,crest)<low+rise-2)crest-=2
    lip=Math.min(lip,crest)
    outer=Math.min(outer,front-2)
    inner=Math.max(inner,back+2)
  }
  return {lip,outer,inner,mid:mid/n}
}

// Sample the wall's silhouette in horizontal slices. The ground between
// two survey vertices is a slanted triangle rather than a vertical drop.
// Fit one rigid plane outside these triangles, leaving the casing behind it.
function mountPlane(site,width,height,u0){
  const {low,rise,at}=site
  const span=height*.8
  const edge=(u,y)=>{
    for(let d=-88;d<96;d+=2){
      const high=at(u,d),next=at(u,d+2)
      if(high>=y&&next<y)return d+2*(high-y)/(high-next)
    }
  }
  const y=low+(rise-span)*.5
  const stations=[]
  const slopes=[]
  for(let j=-8;j<=8;j++){
    const u=u0+(width*.5+2)*j/8
    const a=edge(u,y),b=edge(u,y+span)
    if(a==null||b==null)return
    slopes.push((a-b)/span)
    stations.push(u)
  }
  const tangent=T.MathUtils.clamp(slopes.sort((a,b)=>a-b)[8],.18,.58)
  const angle=Math.atan(tangent)
  const base=low+Math.max(21,(rise-height*Math.cos(angle))*.6)
  let front=-Infinity,back=Infinity
  for(const u of stations)for(let i=0;i<=6;i++){
    const h=height*Math.cos(angle)*i/6
    const d=edge(u,base+h)
    if(d==null)return
    const z=d+tangent*h
    front=Math.max(z,front)
    back=Math.min(z,back)
  }
  return {angle,u:u0,y:base,v:front+.75,seat:(front-back)*Math.cos(angle)+4}
}

// A cliff or shore motif can be several tiles wide but contain only a
// narrow bench. Choose a rigid footprint within that motif. The backing
// of a cave may enter the cliff, its mouth and scree must reach the foot.
// Buildings and grilles instead need a level slab under the whole base.
export function fitBench(item,region,size,k,yaw,room){
  const {id,x,z,w,h}=item
  if(!/^D(10|20|21|22|26|27|30|34|38|39|40|42|45)-/.test(id)&&id!=='D37-02'&&id!=='D49-02')return
  if(region.art?.era===2)return
  const natural=/^D(10|2[01])-/.test(id),grate=id==='D37-02',kiosk=id.startsWith('D30-')
  const at=(u,v)=>region.heightAt(x+u,z+v)
  const ground=at(0,0)
  if(ground< -1)return
  const radius=Math.min(96,Math.max(size.x,size.z)*k*.5)
  let dx=0,dz=0,range=0,rim=ground
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
    const d=ground-at(i*radius*.5,j*radius*.5)
    range=Math.max(range,Math.abs(d))
    rim=Math.max(rim,ground-d)
    dx+=d*i
    dz+=d*j
  }
  if(range<6)return
  // A stall or machinery deck can be wider than the lip. Keep its
  // original proportions and orientation. A sill and piers carry the
  // overhanging wall back to the bed.
  if(kiosk||id==='D39-01'||id==='D45-02'){
    const width=size.x*k,depth=size.z*k,height=size.y*k
    let high=ground
    const nx=Math.ceil(width/8),nz=Math.ceil(depth/8)
    for(let i=0;i<=nx;i++)for(let j=0;j<=nz;j++){
      high=Math.max(high,at(width*(i/nx-.5),depth*(j/nz-.5)))
    }
    const y=high-.65,piers=[],drop=Math.min(.29*width,range+2)
    for(const a of [-.36,.36])for(const b of [-.33,.33]){
      const u=a*width,v=b*depth,gap=y-at(u,v)
      if(gap>6&&!region.walkable({x:x+u,y:z+v}))piers.push({u,v,gap})
    }
    // At a narrow point all four corners can project over walkable
    // terrain. Carry the load through the blocked anchor in the middle.
    if(!piers.length&&y-ground>drop&&!region.walkable({x,y:z})){
      piers.push({u:0,v:0,gap:y-ground})
    }
    return {id,x,y,z,k:1,cx:0,cz:0,yaw:0,height,plant:false,
      wall:{kind:'support',width,depth,v:0,size,piers,drop},
      point:{x,y:z-(y+height*.45)/Math.tan(.70),depth:335}}
  }
  if(!grate&&Math.hypot(dx,dz)>20)yaw=Math.atan2(dx,dz)
  const c=Math.cos(yaw),s=Math.sin(yaw)
  const maxWidth=Math.min(k*size.x,natural?144:grate?96:116)
  let best,score=0
  const offsets=grate?[0]:natural?[0,16,32,48,64,-16,-32,-48,-64]:[0,-12,12,-24,24,-36,36,-48,48]
  for(let width=maxWidth;width>22&&width>score;width*=.83){
    const height=width*size.y/size.x,depth=width*size.z/size.x
    const across=Math.ceil(width/8),along=Math.ceil(depth/8)
    next:for(const v of offsets){
      if(width-.38*Math.abs(v)<=score||Math.hypot(width,depth+2*Math.abs(v))>2*room+.01)continue
      let low=Infinity,high=-Infinity
      for(let j=along;j>=0;j--)for(let i=0;i<=across;i++){
        const u=width*(i/across-.5),d=depth*(j/along-.5)
        const a=u*c+(v+d)*s,b=(v+d)*c-u*s
        if(Math.abs(a)>32*w||Math.abs(b)>32*h)continue next
        const bed=at(a,b)
        if(region.walkable({x:x+a,y:z+b}))continue next
        low=Math.min(low,bed)
        if(!natural||d>=-depth*.08)high=Math.max(high,bed)
        if(low< -2||high-low>(grate?.1:natural?2:Math.min(45,width*.65)))continue next
      }
      const merit=width-.38*Math.abs(v)-(high-low)*.65
      if(merit<=score)continue
      score=merit
      // A recessed square vent needs a matching shaft. Keep the grate
      // just inside the rim instead of hiding it behind the front wall.
      const y=grate?Math.max(high-.13,rim-height-3):high-(natural?1.5:.4)
      best={id,x,y,z,k:1,cx:0,cz:0,yaw,height,plant:false,
        wall:{kind:'bench',width,depth,low,v,size},
        point:{x:x+s*v,y:z+c*v-(y+height*.45)/Math.tan(.70),depth:335}}
    }
  }
  return best
}

export function fitWall(item,assets,region){
  const {id,x,z,w,h}=item
  if(!/^D(25-0[12]|37-0[123]|43-01|44-01|49-0[123])$/.test(id))return
  const site=wallAt(item,region)
  if(!site)return
  const {high,low,rise,at,free}=site
  const {size}=assets.extent(id)
  const fan=id.startsWith('D37-')
  // Round exhausts on an exposed ledge sit on a collar. A grille or
  // impeller originally painted on an indoor wall faces out of that wall.
  const upright=fan&&region.art?.era===2
  const rail=id==='D49-01'
  const top=rail||id==='D44-01'
  const kind=fan&&!upright?'collar':upright?'fan':top?'shelf':'panel'
  let width,depth,height,y,v,mount
  if(kind==='collar'){
    let diameter=Math.min(62,w*58,h*58)
    for(let i=0;i<32;i++){
      const t=Math.PI*i/16
      for(let r=4;r<=diameter*.53;r+=2)if(free(r*Math.sin(t),r*Math.cos(t))){
        diameter=Math.min(diameter,(r-2)*1.9)
        break
      }
    }
    if(diameter<24)return
    const d=Math.min(62,w*58,h*58)*.5
    // Do not raise a low-floor vent just because a distant cliff is near.
    let floor=at(0,0),bottom=floor
    for(let i=0;i<24;i++){
      const t=Math.PI*i/12
      const alt=region.heightAt(x+d*Math.cos(t),z+d*Math.sin(t))
      floor=Math.max(floor,alt)
      bottom=Math.min(bottom,alt)
    }
    if(floor-bottom<24||free(0,0))return
    width=depth=diameter
    height=width*size.y/size.x
    y=floor+1.3
    v=0
  }else if(kind==='shelf'){
    width=Math.min(64*Math.min(w,h)*.84,rail?90:id==='D44-01'?64:106)
    let edge
    for(let i=0;i<5;i++){
      edge=section(site,width)
      if(edge&&edge.outer-edge.inner>=18&&Math.abs(edge.mid)<Math.min(94,32*Math.max(w,h)))break
      width*=.84
      edge=null
    }
    if(!edge)return
    const {inner,lip,outer}=edge
    const front=Math.min(Math.max(lip-1,inner+10),outer-2)
    depth=Math.min(width*size.z/size.x,front-inner)
    if(depth<5)return
    height=width*size.y/size.x
    v=front-depth*.5
    y=high+.55
  }else{
    const target=upright?rise*.63:id.startsWith('D25-')?111:id==='D43-01'?66:104
    width=Math.min(64*Math.min(w,h)*.82,target)
    // A concave entrance may be much narrower than its original motif.
    for(let i=0;i<7;i++){
      height=Math.min(rise*.64,upright?width:width*size.y/size.x)
      const offsets=id.startsWith('D25-')?[0,4,-4,8,-8,16,-16,24,-24]:[0]
      for(const u of offsets){
        const plane=mountPlane(site,width,height,u)
        if(plane&&plane.seat<=19&&Math.abs(plane.v)<=Math.max(w,h)*32){
          mount=plane
          break
        }
      }
      if(mount)break
      width*=.83
    }
    if(!mount)return
    depth=upright?Math.min(5,width*size.y/size.x):Math.min(8.5,width*size.z/size.x)
    v=mount.v
    y=mount.y
  }
  const yaw=kind==='collar'?0:site.yaw
  return {id,x,y,z,k:1,cx:0,cz:0,yaw,height,plant:false,
    wall:{kind,width,depth,low,v,size,mount},
    point:{x:x+Math.sin(yaw)*v,y:z+Math.cos(yaw)*v-(y+height*.5)/Math.tan(.70),depth:335}}
}

export function mountWall(item,part,model){
  if(!item.wall)return
  const {kind,width,depth,low,v,size,mount}=item.wall
  const {height}=item
  const holder=mount?new T.Group():part
  if(mount){
    holder.rotation.x=-mount.angle
    holder.position.set(mount.u,0,v)
    holder.add(model)
    part.add(holder)
  }
  if(kind==='fan'){
    // Local +Y is the fan's spindle. Rotate the entire assembly, including
    // the nozzle and pivots. Never rebase an animated child individually.
    model.rotation.x=Math.PI/2
    model.scale.set(width/size.x,depth/size.y,height/size.z)
    model.position.set(0,height/2,-.58)
  }else{
    model.scale.set(width/size.x,height/size.y,depth/size.z)
    model.position.set(0,0,mount?depth*.5-.74:v)
  }
  // Copy neither the weather material nor its atlas. The source contains
  // no separate mounting accessories in the catalog.
  let material
  model.traverse(node=>{
    if(node.isMesh&&!material&&node.material.name.startsWith('Gunmetal'))material=node.material
  })
  if(!material)return
  const own=[]
  function attach(geometry,x,y,z,tone,slot=0){
    // Same nine iron/paint regions and 12px gutters as structures/patina.py.
    const {position,uv}=geometry.attributes
    const colors=new Float32Array(position.count*3)
    const color=new T.Color(tone)
    for(let i=0;i<position.count;i++){
      color.toArray(colors,i*3)
      uv.setXY(i,(slot%3+(12.5+423*uv.getX(i))/448)/3,
        (Math.floor(slot/3)+(12.5+423*uv.getY(i))/448)/3)
    }
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    const mesh=new T.Mesh(geometry,material)
    mesh.name='mount.'+kind
    mesh.castShadow=mesh.receiveShadow=true
    mesh.position.set(x,y,z)
    holder.add(mesh)
    own.push(geometry)
  }
  function casing(w,h,d,y,z,tone,slot,left=0){
    const x=w/2,r=h/2,b=Math.min(2,w*.08,h*.16,d*.22)
    const contour=new T.Shape([[b-x,-r],[x-b,-r],[x,b-r],[x,r-b],
      [x-b,r],[b-x,r],[-x,r-b],[-x,b-r]].map(([a,b])=>new T.Vector2(a,b)))
    const bevel=b*.29
    const geo=new T.ExtrudeGeometry(contour,{depth:d-2*bevel,bevelSegments:1,
      bevelSize:bevel,bevelThickness:bevel}).translate(0,0,bevel-d*.5)
    const {position,normal,uv}=geo.attributes
    for(let i=0;i<position.count;i++){
      const nx=Math.abs(normal.getX(i)),ny=Math.abs(normal.getY(i))
      const nz=Math.abs(normal.getZ(i)),span=Math.max(w+2*bevel,h+2*bevel,d)
      const a=position.getX(i)/span,b=position.getY(i)/span,c=position.getZ(i)/span
      // A 45 degree chamfer must not read the same axis for both UVs.
      if(nz>=nx&&nz>=ny)uv.setXY(i,.5+a,.5-b)
      else if(nx>=ny)uv.setXY(i,.5+c,.5-b)
      else uv.setXY(i,.5+a,.5-c)
    }
    attach(geo,left,y,z,tone,slot)
  }
  if(kind==='support'){
    const {piers,drop}=item.wall
    const post=width*.105
    casing(width*.96,4,depth*.91,-1.8,0,0x819099,1)
    casing(width*.83,drop,depth*.71,-drop*.5,0,0x41505e,0)
    casing(width*.85,3.2,depth*.74,-drop+1,0,0x697780,1)
    for(const {u,v,gap} of piers){
      casing(post,gap+3,post,-gap*.5,v,0x61717b,0,u)
      casing(post*1.12,4,post*1.12,-gap+1,v,0x35393d,1,u)
    }
  }else if(kind==='bench'){
    const gap=item.y-low
    if(gap<=1)return
    casing(width*.96,gap+2,depth*.96,-gap*.5,v,0x475259,0)
    casing(width*.98,2.4,depth*.98,-1.1,v,0x6e777c,1)
  }else if(kind==='collar'){
    const gap=item.y-low+2
    attach(new T.CylinderGeometry(width*.489,width*.48,gap,24),0,-gap/2,0,0x445565)
    attach(new T.CylinderGeometry(width*.506,width*.502,1.8,24),0,-.82,0,0x8b979c,1)
  }else if(kind==='shelf'){
    casing(width*.98,4,depth*.98,-1.89,v,0x485459,0)
    casing(width*.99,2.9,depth,-1.36,v,0x869098,1)
  }else{
    // A bevelled face plate masks the jagged rear seam; both side ribs,
    // the mounting screws and the actual mechanism follow the same tilt.
    const d=mount.seat
    casing(width+5,height+5,d,height*.5,-d*.5,0x3f4e59,7)
    casing(width+6,2.6,d+1.6,height+1.6,-d*.5,0x8b959e,1)
    casing(width+6,2.6,d+1.6,-1.6,-d*.5,0x667584,1)
    for(const side of [-1,1]){
      attach(new T.BoxGeometry(2.8,height+.4,1.9),side*(width*.5+1.34),height*.5,.3,0x82909b,1)
      for(const h of [2,height-2]){
        const bolt=new T.CylinderGeometry(.91,.96,.72,6).rotateX(Math.PI*.5)
        attach(bolt,side*(width*.5+1.34),h,1.56,0x41454c,0)
      }
    }
  }
  part.addEventListener('removed',()=>{for(const g of own)g.dispose()})
}
