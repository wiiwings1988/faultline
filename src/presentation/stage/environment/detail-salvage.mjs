import {BufferAttribute,BufferGeometry,Color,Euler,InterleavedBuffer,InterleavedBufferAttribute,Matrix4,Vector3} from 'three'

// The two D35 salvage pieces are rigid. Append to their existing gunmetal
// primitive before AtlasAssets makes any instances or surveys their feet.
// Cell numbers follow the 3 × 3 material atlas in structures/patina.py.
const coats={
  steel:[0,0x83909a],gun:[0,0x484f57],plate:[1,0x899691],green:[2,0x768579],
  stripe:[3,0xe3a74d],chalk:[3,0xe1d7ba],nickel:[4,0xc2c9c4],rust:[5,0xac6039],
  red:[2,0xba4c31],seal:[7,0x20232a],wire:[8,0xd48e55],bronze:[8,0x956243],
}
for(const finish of Object.values(coats))finish[1]=new Color(finish[1])
const rad=Math.PI/180,tau=Math.PI*2
const v=(x,y,z)=>new Vector3(x,y,z)
const sides=[-1,1]
const circle=(x,y,z,r,a)=>v(x+r*Math.cos(a),y,z+r*Math.sin(a))

class Hardware {
  position=[]
  normal=[]
  color=[]
  uv=[]
  indices=[]
  frame=new Matrix4()
  face(points,paint){
    const [cell,rgb]=coats[paint]
    const p=points.map(q=>q.clone().applyMatrix4(this.frame))
    const n=p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).normalize()
    const first=this.position.length/3
    const x=Math.abs(n.x),y=Math.abs(n.y),z=Math.abs(n.z)
    // Project small fittings into the interior of the original steel,
    // paint, seal and copper tiles, leaving the mip gutters intact.
    for(const q of p){
      const u=(x>y&&x>z?q.z:q.x)/130+.5
      const w=(y>x&&y>z?q.z:25-q.y)/130+.5
      this.uv.push((cell%3+u)/3,(Math.floor(cell/3)+w)/3)
      this.position.push(q.x,q.y,q.z)
      this.normal.push(n.x,n.y,n.z)
      this.color.push(rgb.r,rgb.g,rgb.b,1)
    }
    for(let i=1;i+1<p.length;i++)this.indices.push(first,first+i,first+i+1)
  }
  bridge(a,b,paint){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length
      this.face([a[i],b[i],b[j],a[j]],paint)
    }
  }
  // Annular and recessed profiles are kept open down the centre.
  turn(x,z,profile,n=14){
    let last
    for(const [y,r,paint] of profile){
      const row=Array.from({length:n},(_,i)=>circle(x,y,z,r,i*tau/n))
      if(last)this.bridge(last,row,paint)
      last=row
    }
  }
  bolt(x,y,z,r,h,paint='nickel'){
    const ring=dy=>Array.from({length:6},(_,i)=>circle(x,y+dy,z,r,i*tau/6))
    const top=ring(h)
    if(h<0)this.bridge(top,ring(0),'steel')
    else this.bridge(ring(0),top,'gun')
    this.face(h<0?top:top.reverse(),paint)
  }
  block(x,y,z,width,h,depth,paint,bevel=0){
    const row=(a,d)=>{
      const u=width/2-d,w=depth/2-d
      return [v(x-u,a,z-w),v(x+u,a,z-w),v(x+u,a,z+w),v(x-u,a,z+w)]
    }
    const cap=row(y+h,bevel),rim=row(y+h-bevel,0)
    this.bridge(row(y,0),rim,paint)
    if(bevel)this.bridge(rim,cap,'steel')
    this.face(cap.reverse(),paint)
  }
  // Continuous cross sections keep the cable closed through every bend.
  cable(path,r,paint){
    const points=path.map(a=>v(...a))
    let last,axis=v(0,0,1)
    for(const [i,point] of points.entries()){
      const tangent=(points[i+1]??point).clone().sub(points[i-1]??point).normalize()
      if(Math.abs(axis.dot(tangent))>.96)axis=v(0,1,0)
      const right=tangent.clone().cross(axis).normalize()
      axis=right.clone().cross(tangent).normalize()
      const row=Array.from({length:6},(_,k)=>point.clone()
        .addScaledVector(right,r*Math.cos(k*tau/6)).addScaledVector(axis,r*Math.sin(k*tau/6)))
      if(last)this.bridge(last,row,paint)
      last=row
    }
  }
  append(mesh){
    const old=mesh.geometry,next=new BufferGeometry()
    const start=old.attributes.position.count
    for(const key of ['position','normal','color','uv']){
      const a=old.getAttribute(key),extra=this[key]
      const stride=a.isInterleavedBufferAttribute?a.data.stride:a.itemSize
      const array=new a.array.constructor(a.array.length+stride*extra.length/a.itemSize)
      array.set(a.array)
      // Match the packed GLB attributes without promoting all of them
      // to floats. The atlas stores snorm8 normals and unorm8/16 colours/UVs.
      // In particular GLTFLoader keeps the fourth padding byte on each
      // three-component normal. Retain that layout for WebGPU's snorm8x4.
      const attr=a.isInterleavedBufferAttribute
        ?new InterleavedBufferAttribute(new InterleavedBuffer(array,stride),a.itemSize,a.offset,a.normalized)
        :new BufferAttribute(array,a.itemSize,a.normalized)
      if(!a.normalized&&!a.isInterleavedBufferAttribute)array.set(extra,a.array.length)
      else for(let i=0;i<extra.length;i++)attr.setComponent(start+Math.floor(i/a.itemSize),i%a.itemSize,extra[i])
      next.setAttribute(key,attr)
    }
    const index=new Uint16Array(old.index.count+this.indices.length)
    index.set(old.index.array)
    for(let i=0;i<this.indices.length;i++)index[old.index.count+i]=start+this.indices[i]
    next.setIndex(new BufferAttribute(index,1))
    next.name=old.name
    // Only the original hull rests on the ground. The rolled seams can
    // reach the lower fifth of the barrel but are not extra support points.
    next.userData={...old.userData,contactIndexCount:old.index.count}
    next.computeBoundingBox()
    next.computeBoundingSphere()
    mesh.geometry=next
  }
}

function switchgear(g){
  // D35-01 uses the tilted deck's own coordinates and the same recentering
  // as build35 in tools/art/environment/atlas/structures/settlements.py.
  g.frame.makeRotationZ(9*rad).setPosition(.76222646,9,-4.70351089)
  for(const sign of sides){
    const x=32*sign
    // Access panel, stepped grille, latch bolts and the worn enamel number.
    g.block(x,37.92,-5,11,.34,16,'seal')
    for(let i=0;i<6;i++)g.block(x,38.24,-11+2.3*i,8.6,.29,1.12,i===4?'rust':'steel',.12)
    g.block(x,37.93,6,11,.35,3.2,'stripe',.12)
    for(const dx of [-4,-2,2])g.block(x+dx,38.2,6,1.03,.17,2.5,'gun')
    for(const dx of sides){
      for(const z of [-15,7.4])g.bolt(x+dx*6,37.83,z,.79,.36)
      g.block(x+dx*7,8,20.8,1.6,24,1.38,'plate',.26)
      g.block(x+dx*6,5.12,17,3.2,2.4,8.5,'gun',.47)
    }
    // Inset feed sockets and a ceramic collar on each inward-facing ledge.
    g.block(x,35.83,14,12,.6,6.2,'green',.26)
    g.block(x,36.35,14,8.4,.24,3.6,'seal')
    for(const dx of [-2.6,0,2.6])g.bolt(x+dx,36.55,14,.92,.82,dx===0?'red':'wire')
    g.block(x,35.82,-19,13,.52,3.2,'rust',.24)
    g.block(x,4.85,22.18,15,.95,.85,'steel',.16)
  }
  for(const x of [-14,0,14]){
    // Windings sit proud of the surviving copper cores. Leave the original
    // cylinder visible through the grooves between turns.
    g.turn(x,-3,[[4.95,6.3],[6.4,6.3,'seal'],[6.9,5,'steel']],12)
    for(let i=0;i<7;i++){
      const y=7.4+i*1.91
      g.turn(x,-3,[[y,4.95],[y+.54,5.56,'bronze'],[y+1.34,5.48,i===4?'rust':'wire'],[y+1.5,4.96,'bronze']],12)
    }
    g.turn(x,-3,[[20.6,5.18],[21.36,5.72,'nickel'],[22.1,5.72,'gun'],[22.47,5.1,'steel']],12)
    g.turn(x,-3,[[24.77,2.46],[26,2.46,'chalk'],[26.52,1.35,'bronze']],10)
    g.bolt(x,26.2,-3,1.34,1.35,'wire')
    g.block(x,5,8,8.1,1.32,3.4,'steel',.42)
    g.block(x,6.28,8,4,.3,2,'stripe')
  }
  g.cable([[-14,27,-3],[-15,30,-6],[-18,31,-8],[-22,29,-9],[-25,27,-9]],.92,'seal')
  g.cable([[0,27,-3],[3,29,0],[8,28.2,2],[12.6,28,1],[14,26.8,-3]],.76,'wire')
  g.cable([[29.4,36.7,14],[27,39,13.8],[23.5,37,13],[20,29,12],[15.5,15,10],[9,8,13],[0,6,19]],.91,'red')
  g.cable([[0,6,19],[-3,5.5,18],[-5,5.4,18.5]],.37,'wire')
  g.cable([[0,6,19],[-2.3,5.3,20],[-4,5.35,21.3]],.34,'wire')
  // Chipped deck-edge paint, split around the latch and cable.
  for(const x of [-14,-6,11,19])g.block(x,3.96,22.43,5.4,.8,.36,'stripe')
  for(const x of [-19,-6,5,17])g.bolt(x,4.93,20,1,.7)
}

function conduit(g){
  for(const sign of sides){
    // The two torn barrels point away from the central flanges. The local
    // Y axis is the bore, so each ring follows the actual 13° bend.
    g.frame.makeRotationFromEuler(new Euler(Math.PI/2,sign*13*rad,Math.PI/2,'YXZ'))
      .setPosition(sign*23-.55873558,16.57377451,-7.22013278)
    const y=sign*11
    for(const side of sides){
      const plane=y+side*2
      const ring=[[0,11.81],[.56,11.40],[1.09,11.55],[1.09,12.97],[.58,13.4],[.58,16.23],[0,16.6]]
      if(side>0)ring.reverse()
      g.turn(0,0,ring.map(([d,r],i)=>[plane+side*d,r,['gun','seal','rust','steel','bronze','gun','nickel'][i]]))
      for(let i=0;i<12;i++){
        const a=(i+.5)*tau/12
        g.bolt(14.9*Math.cos(a),plane+side*.5,14.9*Math.sin(a),1.23,side*1.32,i%5===0?'rust':'nickel')
      }
    }
    // Paint fragments and two rolled circumferential seams. Vary the chips
    // deterministically without introducing a random stream into the match.
    for(let i=0;i<14;i++){
      const a=i*tau/14,b=(i+1)*tau/14
      const p=(angle,h,r=14.16)=>circle(0,h,0,r,angle)
      if((i+sign+2)%5!==0){
        const h=sign*2+Math.sin(i*7.2)*.47
        g.face([p(a,h),p(a,h+2.66),p(b,h+2.2),p(b,h-.32)],i%4?'stripe':'chalk')
      }
      // A split lip has an oxidised skin, a dark return down the inside,
      // and a fresh edge where the wall has torn away.
      const tear=(k,t)=>15.15+Math.min(3.25*(1+Math.cos(t)),.4+1.4*(1+Math.sin(k%14*7.93+sign)))
      const h0=-sign*tear(i,a),h1=-sign*tear(i+1,b)
      const rim=[p(a,h0,13.66),p(b,h1,13.66),p(b,h1,11.94),p(a,h0,11.94)]
      const start=-sign*14.6
      const skin=[p(a,start,14),rim[0],rim[1],p(b,start,14)]
      const lining=[p(a,start,11.92),p(b,start,11.92),rim[2],rim[3]]
      if(sign>0){skin.reverse();lining.reverse()}
      else rim.reverse()
      g.face(skin,i%3?'rust':'bronze')
      g.face(lining,'seal')
      g.face(rim,i%4?'bronze':'nickel')
    }
    for(const h of [-9.8,6])g.turn(0,0,[[h,13.9],[h+.4,14.64,'gun'],[h+1.4,14.64,'steel'],[h+1.73,13.88,'rust']])
    // Retain an open through-bore, with a recessed liner and a dark gasket.
    g.turn(0,0,[[14.8,11.83],[-14.8,11.83,'seal']])
    g.turn(0,0,[[1.2,11.9],[.76,11.03,'rust'],[-.55,11.03,'gun'],[-1.1,11.91,'nickel']])
  }
}

const prepared=new WeakSet()
export function detailSalvage(root){
  for(const [id,build] of [['D35-01',switchgear],['D35-03',conduit]]){
    const model=root.getObjectByName(id)
    if(!model)continue
    model.traverse(mesh=>{
      if(!mesh.isMesh||mesh.material.name!=='Gunmetal & enamel'||prepared.has(mesh.geometry))return
      const batch=new Hardware()
      build(batch)
      batch.append(mesh)
      prepared.add(mesh.geometry)
    })
  }
  return root
}
