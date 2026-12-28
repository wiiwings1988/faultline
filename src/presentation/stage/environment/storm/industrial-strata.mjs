import {seeded, smooth, wave} from '../terrain/surface.ts'
import {addTalus} from './talus.mjs'

const tau=2*Math.PI

function available(sample,footprints,x,z){
  // The thin south quay is not a circular seat. Keep its skirting, and
  // the fixed service-light footing on the east bank, clear of the ledge.
  if(Math.abs(x-1310)<118&&Math.abs(z-6780)<42)return null
  if((x-3136)**2+(z-7524)**2<19**2)return null
  if(footprints)for(const p of footprints){
    const dx=x-p.x,dz=z-p.z
    if(Math.abs(dx*p.c-dz*p.s)<p.rx+3&&Math.abs(dx*p.s+dz*p.c)<p.rz+3)return null
  }
  const q=sample(x,z)
  return q&&!q.ramp?q:null
}

// A bed keeps the same strike across a ridge, including its far side.
// The principal axis of neighbouring slopes is invariant to a reversal
// of the gradient. Only the direction of the exposed edge can reverse.
function strikeAt(bed,x,z){
  let xx=0,xz=0,zz=0,gx=0,gz=0
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
    const u=x+i*77,v=z+j*77
    const dx=bed(u-52,v)-bed(u+52,v),dz=bed(u,v-52)-bed(u,v+52)
    const weight=(i||j?1:2)/Math.max(18,Math.hypot(dx,dz))
    xx+=weight*dx*dx;xz+=weight*dx*dz;zz+=weight*dz*dz
    if(i===0&&j===0){gx=dx;gz=dz}
  }
  let normal=.5*Math.atan2(2*xz,xx-zz)
  // At the headland two slope fields meet. Follow the long axis of the
  // buttress rather than curling each exposed face around the factory pad.
  const bank=1-smooth(305,525,Math.hypot(x-3120,z-7280))
  const delta=.93-normal
  normal+=bank*.5*Math.atan2(Math.sin(2*delta),Math.cos(2*delta))
  const sign=gx*Math.cos(normal)+gz*Math.sin(normal)<0?-1:1
  const fold=(wave(218,x/413,z/371)-.5)*.28
  return {angle:normal+sign*Math.PI/2+fold,steep:smooth(9,69,Math.hypot(gx,gz))}
}

// A slab is a broad dipping plane with a talus-facing edge and a buried
// uphill end. Shorten its footprint locally around the survey exclusions
// instead of rejecting the entire exposure when just one tip hits a ramp.
function plate(rock,r,at,bed,x,z,angle,length,depth,rise,coarse){
  const tx=Math.cos(angle),tz=Math.sin(angle),nx=tz,nz=-tx
  const X=(u,v)=>x+tx*u+nx*v,Z=(u,v)=>z+tz*u+nz*v
  const floor=(u,v)=>bed(X(u,v),Z(u,v))
  const clear=(px,pz)=>{
    // Leave the factory's southern lip to the underlying eroded terrace.
    if(pz>7542&&(px-2840)**2+(pz-7576)**2<167**2)return false
    const site=at(px,pz)
    return site&&!site.walk&&site.bed>site.water-11
  }
  const solid=(u,v)=>clear(X(u,v),Z(u,v))
  function reach(u,middle,edge){
    const steps=Math.ceil(Math.abs(edge-middle)/6)
    let last=middle
    for(let i=1;i<=steps;i++){
      const v=middle+(edge-middle)*i/steps
      if(!solid(u,v))break
      last=v
    }
    return last
  }

  const dip=.42+.26*r(),lean=(r()-.5)*.27
  const handed=r()<.5?-1:1
  const light=.93+.16*r(),stain=(r()-.61)*.19
  const phase=r()*tau,notch=(r()-.5)*1.16
  // Keep the secondary joints independent of the main slab's random
  // sequence, so the approved 04 outcrop and its clearances stay put.
  const faults=seeded(Math.imul(Math.round(x*11),0x729b51)^Math.imul(Math.round(z*7),0x15dc8f))
  const cuts=Math.max(6,Math.ceil(length/(coarse?12:6.8)))
  const stations=[]
  for(let i=0;i<=cuts;i++){
    const t=i===0?-1:i===cuts?1:2*(i+(r()-.5)*.46)/cuts-1
    const u=t*length
    const tail=t*handed
    // Two shears intersect the bed at a shallow angle. The uphill end
    // closes sharply while the other tapers along most of the exposure.
    const taper=Math.min(1,1.45-1.01*tail,2.12+1.72*tail)
    const split=Math.max(1-smooth(0,.13,Math.abs(t-notch)),.72*(1-smooth(0,.09,Math.abs(t+.61*handed))))
    const center=depth*(.12*Math.sin(phase)+.22*t-.21*Math.abs(t-notch)+.13*Math.sin(phase+5.1*t))
    const w=depth*taper
    const a=center+w*(.94+.1*tail-.35*split+(r()-.5)*.23)
    const b=center-w*(.90-.13*tail+(r()-.5)*.21)
    if(!solid(u,center)){stations.push(null);continue}
    const front=reach(u,center,a),rear=reach(u,center,b)
    if(front-rear<Math.max(8,depth*.28)){stations.push(null);continue}
    const mid=(front+rear)*.5
    const y=floor(u,mid)
    stations.push({u,front,rear,mid,y,tail,split})
  }

  // Bound each connecting section as well. A light footing or a thin
  // path can lie wholly between two successive cross sections.
  function joins(a,b){
    if(!a||!b)return false
    const n=Math.ceil((b.u-a.u)/7)
    for(let k=1;k<n;k++){
      const t=k/n,u=a.u*(1-t)+b.u*t
      const front=a.front*(1-t)+b.front*t,rear=a.rear*(1-t)+b.rear*t
      for(let v=front;;v=Math.max(rear,v-7)){
        if(!solid(u,v))return false
        if(v===rear)break
      }
    }
    return true
  }

  // Fit one plane over the whole surviving section. Only the contact
  // skirts follow the small variations of the 16-unit terrain lattice.
  // The cap dives into the hill at one end and splits at the other.
  function sheet(first,last){
    const run=stations.slice(first,last+1)
    const origin=(run[0].u+run.at(-1).u)*.5
    let h=0,du=0,dh=0
    for(const p of run)h+=p.y+dip*p.mid
    h/=run.length
    for(const p of run){
      du+=(p.u-origin)**2
      dh+=(p.y+dip*p.mid-h)*(p.u-origin)
    }
    const slope=Math.max(-.59,Math.min(.59,dh/du+lean))
    const halfSpan=(run.at(-1).u-run[0].u)/2
    const layered=!coarse&&halfSpan>40
    const draw=layered?cleavage(tx,tz,x,z,origin,halfSpan,handed,phase):join
    let prev
    for(let i=0;i<run.length;i++){
      const {u,front,rear,tail,split}=run[i]
      const span=front-rear,pt=(v,y)=>[X(u,v),y,Z(u,v)]
      const along=handed*(u-origin)/halfSpan
      const exposed=smooth(.015,.49,1-along)*smooth(.01,.29,1+along)
      const slip=wave(523,X(u,0)/49,Z(u,0)/31)-.5
      const top=h+slope*(u-origin)+rise*(.74-.23*tail-.25*split+.38*slip)-.024*Math.abs(u-origin)
      const tip=front-span*(.161+.11*split+.068*tail+.08*slip)
      const crown=rear+.122*span
      const frontY=floor(u,front),rearY=floor(u,rear)
      const tipBed=floor(u,tip),backBed=floor(u,crown)
      // Clipped ends always dive below their local ground. The scarps are
      // tallest at the fracture and nearly flush where they meet the slope.
      const face=Math.max(tipBed-5,Math.min(top-dip*tip,frontY+rise*1.01))
      const ridge=Math.min(backBed+rise*.77,face+(tip-crown)*dip+1.9)
      const lipY=tipBed-5+exposed*(face-tipBed+5)
      const crownY=backBed-5+exposed*(ridge-backBed+5)
      const toe=pt(front,frontY-Math.max(8,.46*rise))
      const edge=pt(tip,lipY)
      const back=pt(crown,crownY)
      const heel=pt(rear,rearY-Math.max(7,.47*rise))
      const knuckle=pt(tip+(front-tip)*(.31+.27*split+.23*slip),lipY-(lipY-toe[1])*(.29+.28*split))
      const row=coarse?[toe,edge,back,heel]:[toe,knuckle,edge,back,heel]
      const base=pt((front+rear)*.5,Math.min(toe[1],heel[1])-5)
      if(prev){
        const faceLight=light*(.92+.09*Math.sin(u*.126+phase)-.12*split)
        const capLight=light*(.96-.074*split+.075*slip)
        const joint=!coarse&&exposed>.05&&Math.max(lipY-tipBed,prev.exposed)>1.5&&faults()<.19+.53*split
        if(joint)fracture(rock,prev.row,row,faceLight,capLight,stain,faults,bed,clear,draw)
        else draw(rock,prev.row,row,faceLight,capLight,stain)
        for(let j=0;j<row.length-1;j++){
          if(i===1)rock.face([prev.base,prev.row[j+1],prev.row[j]],light*.82,stain)
          if(i===run.length-1)rock.face([base,row[j],row[j+1]],light*.81,stain)
        }
      }
      prev={row,base,exposed:lipY-tipBed}
    }
  }
  let count=0
  for(let i=0;i<stations.length;){
    if(!stations[i]){i++;continue}
    let last=i
    while(last<cuts&&joins(stations[last],stations[last+1]))last++
    if(stations[last].u-stations[i].u>=Math.max(44,length*.48)){
      sheet(i,last)
      count++
    }
    i=last+1
  }
  return count
}

function between(a,b,t){
  return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
}

function join(rock,A,B,face,cap,stain){
  for(let j=0;j<A.length-1;j++){
    rock.face([A[j],A[j+1],B[j+1],B[j]],j===A.length-3?cap:face,stain)
  }
}

// A flake separates from a small part of the bedding plane. It dies into
// the host on either side of that patch, leaving long unbroken surfaces.
function cleavage(tx,tz,x,z,origin,halfSpan,handed,phase){
  const drift=(u,v)=>((u-x)*tx+(v-z)*tz-origin)*handed/halfSpan
  function section(row){
    const [toe,knee,edge,back,heel]=row
    const t=drift(edge[0],edge[2])
    const span=Math.hypot(edge[0]-back[0],edge[2]-back[2])
    const cut=.43+.19*t+.105*Math.sin(t*5.1+phase)
    const split=smooth(.14,.47,1-Math.abs(t))*smooth(.27,.78,wave(717,edge[0]/33,edge[2]/27))
    const height=Math.min(4.1,span*.086)*split
    const flank=between(edge,back,cut-.056)
    const crest=between(edge,back,cut+.067)
    const bevel=between(knee,edge,.82)
    flank[1]-=height*.46
    crest[1]+=height
    bevel[1]-=Math.min(1.9,.09*Math.abs(edge[1]-knee[1]))*split
    return [toe,knee,bevel,edge,flank,crest,back,heel]
  }
  const tones=[.92,1.02,.94,1,.965,1.025,.91]
  return (rock,A,B,face,cap,stain)=>{
    const a=section(A),b=section(B)
    for(let i=0;i<tones.length;i++){
      const tone=i<3||i===6?face:cap
      rock.face([a[i],a[i+1],b[i+1],b[i]],tone*tones[i],stain)
    }
  }
}

// The broken piece stays inside the original footprint. Its lower edge
// follows the bed under the missing part of the lip, not the top of the
// old mesh. One end slips further down the face than the other.
function spall(rock,A,B,bed,clear,light,stain,r){
  const thickness=1.7+3.7*r(),tilt=r()-.5
  const rows=[]
  for(const t of [0,.27+.3*r(),1]){
    const toe=between(A[0],B[0],t),rim=between(A[2],B[2],t)
    const a=between(toe,rim,.08+.23*r()),b=between(toe,rim,.68+.24*r())
    const floor=bed(a[0],a[2]),back=bed(b[0],b[2])
    if(!clear(a[0],a[2])||!clear(b[0],b[2])||rim[1]<floor+4)return
    const sink=t===0||t===1?thickness*(.75+tilt*(t*2-1)):0
    const edge=between(a,b,.21),heel=between(a,b,.9)
    edge[1]=floor+thickness-sink
    heel[1]=Math.min(back+thickness*1.26-sink,rim[1]-1.5)
    a[1]=floor-4
    b[1]=back-4
    rows.push([a,edge,heel,b])
  }
  join(rock,rows[0],rows[1],light*.68,light*1.04,stain)
  join(rock,rows[1],rows[2],light*.74,light*.93,stain)
  for(let j=1;j<3;j++){
    const L=rows[0],R=rows[2]
    rock.face([L[0],L[j+1],L[j]],light*.69,stain)
    rock.face([R[0],R[j],R[j+1]],light*.79,stain)
  }
}

// Oblique joints start at different distances along the crest. The split
// widens towards the air, cuts into the cap and sometimes runs down to the
// talus. Unequal left and right breaks give the two faces different dips.
function fracture(rock,A,B,face,cap,stain,r,bed,clear,draw=join){
  const middle=.30+.4*r(),left=.065+.18*r(),right=.05+.15*r()
  const shear=(r()-.5)*.89,deep=r()<.17
  const setback=deep?.23+.19*r():.06+.15*r()
  const width=deep?.54:.19+.28*r()
  const rows=[]
  for(const [t,cut] of [[middle-left,0],[middle-left*width,1],[middle+right*width,.48+.41*r()],[middle+right,0]]){
    const row=A.map((point,i)=>between(point,B[i],t+shear*(i-2)*t*(1-t)))
    const lip=row[2],rear=row[3]
    const height=lip[1]-bed(lip[0],lip[2])
    if(cut){
      const inset=between(lip,rear,setback*cut)
      const depth=Math.max(1.1,height)*(deep?.61:.18)*cut
      inset[1]=lip[1]-depth
      const cleft=between(row[1],inset,.32+.36*cut)
      cleft[1]=Math.min(inset[1]-1.2,cleft[1]-depth*.37)
      row[1]=cleft
      row[2]=inset
      if(!clear(inset[0],inset[2])||!clear(cleft[0],cleft[2])){
        draw(rock,A,B,face,cap,stain)
        return
      }
    }
    rows.push(row)
  }
  const crossSections=[A,...rows,B],tones=[1,.91,.76,1.05,.98]
  for(let i=0;i<5;i++){
    draw(rock,crossSections[i],crossSections[i+1],face*tones[i],cap*(.76+.24*tones[i]),stain)
  }
  if(deep)spall(rock,rows[0],rows[3],bed,clear,cap,stain,r)
}

// Beneath a handful of ends the softer beds have been stripped away.
// Expose the subvertical joints of ONE inclined face with a common back.
// Each fracture pinches the front locally; there are no standalone posts.
function jointedFace(rock,at,bed,x,z,angle,span,lift){
  const r=seeded(Math.imul(x,0x31ab17)^Math.imul(z,0x519ab3))
  const c=Math.cos(angle),s=Math.sin(angle)
  const point=(u,v,y=0)=>[x+c*u-s*v,y,z+s*u+c*v]
  const clear=p=>{
    const q=at(p[0],p[2])
    return q&&!q.walk&&q.bed>q.water+1
  }
  const height=p=>bed(p[0],p[2])
  const base=bed(x,z)
  const lean=.14+.18*r(),drift=(r()-.42)*.34
  const reach=Math.min(15,span*.23)
  // The roots splay below the joint. A short notch cuts the bright
  // sky-facing ledge and runs down one side at a steeper angle.
  function section(u,loss,slip){
    const t=u/span
    const pinch=Math.min(1,(1+t)*1.65,(1-t)*4.2)
    const mid=drift*u+reach*.172*Math.sin(.059*u)
    const face=mid+reach*(.84+.23*pinch+.43*slip)
    const front=face-reach*(.19+.44*loss)
    const ridge=mid-reach*(.23+.23*pinch)
    const toe=point(u,face),heel=point(u,mid-reach*.84)
    const ground=height(toe)
    const ceiling=base+lift*(.83+.226*slip)+lean*u
    const cap=Math.min(ceiling,ground+lift*(.84+.14*slip))
    const erosion=.18*(wave(511,u/18,z/49)-.5)
    const tipY=ground-3+pinch*(cap-ground+3-lift*(.30*loss+.11*t+erosion))
    const crownY=tipY+pinch*(.22*(front-ridge)+lift*.09*loss)
    const chip=Math.max(0,tipY-ground)
    const lower=point(u,front+reach*(.18+.27*loss),ground+chip*(.16+.14*slip))
    const upper=point(u,front+reach*(.04+.08*slip),tipY-chip*(.08+.10*loss))
    const tip=point(u,front,tipY)
    const crown=point(u,ridge,crownY)
    toe[1]=ground-10
    heel[1]=height(heel)-9
    return [toe,lower,upper,tip,crown,heel]
  }
  function fits(a,b){
    const segments=Math.max(1,Math.ceil(Math.hypot(a[0][0]-b[0][0],a[0][2]-b[0][2])/6))
    for(let j=0;j<=segments;j++){
      const p=between(a[0],b[0],j/segments),q=between(a[5],b[5],j/segments)
      const n=Math.max(1,Math.ceil(Math.hypot(p[0]-q[0],p[2]-q[2])/5))
      for(let i=0;i<=n;i++)if(!clear(between(p,q,i/n)))return false
    }
    return true
  }
  function seal(row,first){
    for(let j=1;j<row.length-1;j++){
      const face=first?[row[0],row[j+1],row[j]]:[row[0],row[j],row[j+1]]
      rock.face(face,first?.75:.91,.04)
    }
  }
  const tones=[.79,.98,.88,1.16,.84]
  let count=0,open=false,prev=section(span,0,0)
  function connect(row,shade){
    if(fits(prev,row)){
      if(!open)seal(prev,true)
      for(let i=0;i<tones.length;i++){
        const gain=i===3?.65+.35*shade:shade
        rock.face([prev[i],prev[i+1],row[i+1],row[i]],tones[i]*gain,.01)
      }
      open=true
      count++
    }else if(open){
      seal(prev,false)
      open=false
    }
    prev=row
  }
  let u=span
  while(u>-span){
    const next=Math.max(-span,u-(3+18*r()**1.5))
    const slip=r()*1.44-.69,shade=.9+.2*r()
    if(next>-span){
      const width=Math.min((u-next)*.31,1.18+r()*2.16)
      connect(section(next+width,0,slip),shade)
      connect(section(next+width*.39,.62+.38*r(),slip),.63)
      connect(section(next,.08,-slip*.59),1.06)
    }else connect(section(next,0,0),shade)
    u=next
  }
  if(open)seal(prev,false)
  return count
}

function* beds(rock,tile,at,bed,coarse){
  const {x,z,width,height}=tile
  let count=0
  for(const [u,v,a,len,lift] of [
    [3077,7424,-.67,64,49], [2938,7333,-.72,43,41],
    [3191,7304,-.58,30,32], [3227,7460,-.67,29,19],
  ])if(u>=x&&u<x+width&&v>=z&&v<z+height)count+=jointedFace(rock,at,bed,u,v,a,len,lift)
  // The headland has one exposed fault with a shifted lower bed. Give its
  // main breaks a consistent strike along the SW–NE ridge. As everywhere
  // else, the survey limits and seats determine the final visible spans.
  for(const [u,v,angle,len,halfWidth,lift] of [
    [2968,7313,-.65,153,49,33], [3166,7183,-.54,154,52,23],
    [3054,7390,-.56,149,56,33], [3233,7278,-.60,155,54,38],
    [3201,7411,-.71,128,31,18], [2971,7446,-.75,77,24,12],
  ]){
    if(u<x||u>=x+width||v<z||v>=z+height)continue
    const r=seeded(Math.imul(u,0x1b873593)^Math.imul(v,0x85ebca6b))
    count+=plate(rock,r,at,bed,u,v,Math.PI+angle,len,halfWidth,lift,coarse)
  }
  // A single seed owns a whole set of displaced sheets. Each cluster
  // stays within the sector's 178-unit exclusion-query margin.
  for(let i=x;i<x+width;i+=64)for(let j=z;j<z+height;j+=64){
    if(j===z)yield
    const seed=Math.imul(i+27,0x4f9939f5)^Math.imul(j-39,0x1ef1565b)
    const r=seeded(seed)
    const X=i+64*r(),Z=j+64*r(),q=at(X,Z)
    if((X-3059)**2+(Z-7545)**2<98**2)continue
    if(!q||q.walk||q.rock<.24||q.bed<q.water-5)continue
    const {angle,steep}=strikeAt(bed,X,Z)
    const flank=smooth(245,408,Math.hypot(X-3120,Z-7280))
    if(r()>(.23+.50*steep)*(.68+.5*wave(312,X/202,Z/205))*q.rock*flank)continue
    const coast=smooth(q.water-5,q.water+27,q.bed)
    const scale=.70+.30*coast
    const length=(109+47*r())*scale
    const depth=(16+18*r())*scale
    const rise=(12+23*r())*(.64+.45*steep)*scale
    const strike=angle+(r()-.5)*.13
    count+=plate(rock,seeded(seed^0x1842acb),at,bed,X,Z,strike,length,depth,rise,coarse)
    // A broken companion slips down along the same fracture field.
    if(r()>.45)continue
    const shift=length*(r()-.5)*.46,slip=depth*(.91+.41*r())
    const u=X+shift*Math.cos(strike)+slip*Math.sin(strike)
    const v=Z+shift*Math.sin(strike)-slip*Math.cos(strike)
    count+=plate(rock,seeded(seed^0x686ed3d),at,bed,u,v,strike+.14*(r()-.5),
      length*(.48+.20*r()),depth*.57,rise*.62,coarse)
  }
  return count
}

// A few broken prisms at the feet of the larger beds. Loose fragments
// reaching a walkable triangle are always below boot height.
function shard(batch,r,at,bed,x,z,rad,yaw){
  const q=at(x,z)
  if(!q||q.bed<q.water-3||q.walk&&rad>2.6)return false
  const n=rad>3?5:3
  const ca=Math.cos(yaw),sa=Math.sin(yaw),aspect=.38+r()*.42
  const rise=rad*(n===5?.52+r()*.73:.14+r()*.24)
  const top=bed(x,z)+rise,foot=[],cap=[]
  for(let j=0;j<n;j++){
    const a=tau*(j+.25*r())/n,u=rad*Math.cos(a),v=aspect*rad*Math.sin(a)
    const dx=u*ca-v*sa,dz=u*sa+v*ca
    const site=at(x+dx,z+dz)
    if(!site||site.walk&&n===5)return false
    foot.push([x+dx,bed(x+dx,z+dz)-rad*.2,z+dz])
    cap.push([x+dx*.61,top-rise*(.07+.27*r()),z+dz*.61])
  }
  const crest=[x,top,z],light=.80+.33*r(),rust=-.17+r()**3*.44
  for(let j=0;j<n;j++){
    const k=(j+1)%n
    if(n===5)batch.face([foot[j],cap[j],cap[k],foot[k]],.8*light,rust)
    const rim=n===5?cap:foot
    batch.face([crest,rim[k],rim[j]],Math.min(light,1.3/(1+.23*rust*.74)),rust*.74)
  }
  return true
}

export function* industrialStrata(rock,chips,tile,sample){
  const {x,z,width,height,industrialFloor,seed,footprints,budget}=tile
  const at=(u,v)=>available(sample,footprints,u,v)
  const coarse=budget<1
  const outcrops=yield* beds(rock,tile,at,industrialFloor,coarse)
  let scree=0
  if(!coarse){
    yield
    scree+=addTalus(rock,chips,tile,at,industrialFloor)
    const r=seeded(seed^0x1acce4)
    for(let i=0;i<width*height/742;i++){
      if(i%128===0)yield
      const X=x+r()*width,Z=z+r()*height,q=at(X,Z)
      if(!q||q.rock<.068||q.bed<q.water-5||r()>.105+.68*q.rock)continue
      const yaw=wave(23,X/91,Z/94)*tau
      const largest=(q.walk?1.8:3+7*r())*(.54+.46*q.rock)
      const n=4+Math.floor(7*r())
      for(let j=0;j<n;j++){
        const a=yaw+(r()-.5)*2.4,d=j?largest*.54+r()*21:0
        const rad=j===0?largest:.63+Math.min(4.8,largest)*r()**2*(1-.56*j/n)
        if(shard(rad>5?rock:chips,r,at,industrialFloor,X+d*Math.cos(a),Z+d*Math.sin(a),rad,a+.43*r()))scree++
      }
    }
  }
  return {outcrops,scree}
}
