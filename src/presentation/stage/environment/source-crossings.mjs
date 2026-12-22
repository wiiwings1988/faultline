import * as T from 'three'
import {tileProp} from './source-table.mjs'

const deckHeight=51.8,deckLift=1.5

// The full DD2 rectangle includes both banks. Recover the actual lane
// from walkable 16-unit cells belonging to this particular footprint.
function survey({x,z,w,h,code},region){
  const art=region.art,open=[],slope=[]
  const x0=x-w*32,z0=z-h*32
  for(let j=0;j<h*4;j++)for(let i=0;i<w*4;i++){
    const X=x0+i*16+8,Z=z0+j*16+8
    if(art?.tiles&&code>=0){
      const tile=art.tiles[Math.floor(Z/64)*art.width+Math.floor(X/64)]&32767
      const cell=tileProp(art.era,tile>>4,tile&15)
      if(!cell||cell.code!==code||cell.dx!==(i>>2)||cell.dz!==(j>>2))continue
    }
    const a=region.fieldAt(X,Z)
    if(!a.walk)continue
    const pt={x:X-x,z:Z-z}
    open.push(pt)
    if(a.ramp)slope.push(pt)
  }
  return {open,slope}
}

// The brush includes land beyond both abutments. Its centre need not
// coincide with the walkable strip. Survey the middle third across the
// channel, ignoring isolated bank cells, and cover the outer cell corners.
function fitDeck(region,x,z,c,s,points,width,length){
  const across=[]
  for(const p of points){
    const a=p.x*c-p.z*s,b=p.x*s+p.z*c
    if(Math.abs(b)<length/6&&Math.abs(a)<width*.75)across.push(a)
  }
  let u=0
  if(across.length>=16){
    across.sort((a,b)=>a-b)
    const trim=Math.floor(across.length*.02)
    const left=across[trim],right=across[across.length-1-trim]
    u=(left+right)*.5
    width=Math.min(256,Math.max(36,right-left+16*(Math.abs(c)+Math.abs(s))+12))
  }
  // A high bank may cover only one corner of the approach. Stop that
  // end on its dry landing. Never shear or elevate the walking surface.
  const level=region.heightAt(x+c*u,z-s*u)
  function reach(sign){
    const steps=Math.ceil(width/5)
    function landing(limit){
      // At tall abutments even a clear deck can be hidden behind the
      // foreground lip. Test along the fixed battlefield viewing angle,
      // in world space, stopping before the lane reaches the central span.
      if(length*.5-limit<16)return limit
      for(let t=limit;t>=length*.25;t-=4){
        let clear=true
        for(let i=0;i<=steps&&clear;i++){
          const a=u+width*(i/steps-.5)
          const X=x+c*a+s*sign*t,Z=z-s*a+c*sign*t
          for(let rise=4;rise<=80;rise+=4){
            if(region.heightAt(X,Z+rise/Math.tan(.7))>level+rise){
              clear=false
              break
            }
          }
        }
        if(clear)return Math.max(length*.25,t-6)
      }
      return length*.25
    }
    for(let t=length*.25;t<=length*.5+4;t+=4){
      const b=sign*Math.min(length*.5,t)
      for(let i=0;i<=steps;i++){
        const a=u+width*(i/steps-.5)
        if(region.heightAt(x+c*a+s*b,z-s*a+c*b)>level+.25)return landing(t-5)
      }
    }
    return length*.5
  }
  const left=reach(-1),right=reach(1)
  return {width,length:left+right,u,v:(right-left)*.5}
}

export function fitCrossing(item,assets,region){
  const {x,z,w,h,id}=item,bridge=id==='D23-02'
  const {size,center}=assets.extent(id)
  const {open,slope}=survey(item,region)
  const points=!bridge&&slope.length>=8?slope:open
  let dx=0,dz=0,correlation=0
  for(const p of points){
    correlation+=p.x*p.z
    if(!bridge){
      dx+=region.heightAt(x+p.x-12,z+p.z)-region.heightAt(x+p.x+12,z+p.z)
      dz+=region.heightAt(x+p.x,z+p.z-12)-region.heightAt(x+p.x,z+p.z+12)
    }
  }
  // Isometric stone bridges advance one row every two columns.
  const lateral=correlation<0?-1:1
  const yaw=bridge?Math.atan2(2*lateral,1):slope.length>=8&&Math.hypot(dx,dz)>1?Math.atan2(dx,dz):Math.atan2(lateral,1)
  const s=Math.sin(yaw),c=Math.cos(yaw)
  const side=[],along=[]
  for(const p of points){
    side.push(p.x*c-p.z*s)
    along.push(p.x*s+p.z*c)
  }
  side.sort((a,b)=>a-b)
  along.sort((a,b)=>a-b)
  const span=(a,q)=>(a[Math.floor((a.length-1)*(1-q))]-a[Math.floor((a.length-1)*q)]+16)
  let width=points.length?Math.min(bridge?256:168,Math.max(36,span(side,bridge?.02:.08))):Math.min(w,h)*36
  let length=points.length?Math.min(bridge?Math.hypot(w,h)*60:slope.length>=8?204:136,Math.max(48,span(along,bridge?.008:.04))):Math.max(w,h)*42
  const onRamp=!bridge&&slope.length>=8
  const middle=a=>onRamp?(a[0]+a.at(-1))/2:0
  let u=middle(side),v=middle(along)
  if(bridge)({width,length,u,v}=fitDeck(region,x,z,c,s,points,width,length))
  const X=x+c*u+s*v,Z=z-s*u+c*v
  const ground=region.heightAt(X,Z)
  const y=bridge?ground-deckHeight+deckLift:ground
  return {id,x,z,y,height:bridge?size.y:12,plant:false,yaw,k:1,bridge,width,length,u,v,
    sx:bridge?width/size.x:1,sz:bridge?length/size.z:1,
    cx:bridge?center.x-u*size.x/width:0,cz:bridge?center.z-v*size.z/length:0,crossing:region,
    point:{x:X,y:Z-ground/Math.tan(.7),depth:Math.max(315,length*.85)}}
}

// A shoulder can span two different slopes in less than nine units.
// Cut its faces at the same 16-unit X, Z and diagonal edges as bedData.
// Interpolate only the authored relief and tint, then sample the terrain
// at every new corner so a straight edge never bridges a hollow.
function followBed(polygon,emit,axis=0){
  // Rise is linear across each face. A patch whose every corner lies
  // below the bed cannot break the surface, even after subdivision.
  if(polygon.every(p=>p[3]<-.1))return
  if(axis===3){
    for(let i=1;i<polygon.length-1;i++)emit(polygon[0],polygon[i],polygon[i+1])
    return
  }
  let lo=Infinity,hi=-Infinity
  for(const p of polygon){
    lo=Math.min(lo,p[axis])
    hi=Math.max(hi,p[axis])
  }
  const line=(Math.floor((lo+1e-6)/16)+1)*16
  if(line>=hi-1e-6)return followBed(polygon,emit,axis+1)
  const left=[],right=[]
  let a=polygon.at(-1)
  for(const b of polygon){
    const u=a[axis]-line,v=b[axis]-line
    if(u*v<0){
      const t=u/(u-v)
      const p=a.map((x,i)=>x+(b[i]-x)*t)
      left.push(p)
      right.push(p)
    }
    if(v<=0)left.push(b)
    if(v>=0)right.push(b)
    a=b
  }
  followBed(left,emit,axis+1)
  followBed(right,emit,axis)
}

// Project each side of the fitted masonry at uniform scale in its own
// plane. The stone atlas has two finishes across its top row. Leave the
// 12-texel gutters untouched and preserve the finish of each bridge block.
function stoneUV(g,sx=1,sz=1){
  g.computeBoundingBox()
  const size=g.boundingBox.getSize(new T.Vector3())
  const center=g.boundingBox.getCenter(new T.Vector3())
  const {position:p,uv}=g.attributes
  const chart=new Float32Array(p.count*2)
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
  const point=(v,i)=>{
    v.fromBufferAttribute(p,i).sub(center)
    v.x*=sx
    v.z*=sz
    return v
  }
  for(let i=0;i<p.count;i+=3){
    point(a,i)
    const n=point(b,i+1).sub(a).cross(point(c,i+2).sub(a))
    const x=Math.abs(n.x),y=Math.abs(n.y),z=Math.abs(n.z)
    const top=y>=x&&y>=z,side=!top&&x>z
    const k=.46/Math.max(214,side?size.z*sz:size.x*sx,top?size.z*sz:size.y)
    const offset=uv&&uv.getX(i)>.5?.75:.25
    for(let j=i;j<i+3;j++){
      point(a,j)
      chart[2*j]=offset+k*(side?a.z:a.x)
      chart[2*j+1]=.25+k*(top?a.z:-a.y)
    }
  }
  g.setAttribute('uv',new T.BufferAttribute(chart,2))
}

// The original walkable cells underneath the deck descend into the water
// in a sawtooth profile. Face that edge with battered stone courses. The
// first row tucks inside the bed and the last row ends below wave troughs.
function bridgeFacing(item){
  const {width,length,sx,sz}=item
  const positions=[],colors=[],uv=[]
  const stone=new T.Color(item.crossing.art?.era===7?0x3f476f:0x696358)
  const courses=[[-4,-5,.48],[-2,-9,.85],[0,-10,1.07],[.6,-13,.88],
    [4,-21,.78],[3.5,-22,.42],[5,-23,.72],[10,-33,.51],[16,-45,.29]]
  const blocks=Math.ceil(length/50),pitch=(length-2)/blocks
  for(const sign of [-1,1])for(let block=0;block<blocks;block++){
    const shade=.92+.1*Math.sin(7.15*block+1.1*sign)
    const start=(block-blocks*.5)*pitch
    function vertex(row,j){
      const [run,y,light]=courses[row]
      const bevel=j===0||j===3
      const z=start+[0,1.6,pitch-1.6,pitch][j]
      const scale=shade*light*(bevel?.53:1)
      positions.push(sign*(width*.5+run-(bevel?1:0))/sx,deckHeight-deckLift+y,z/sz)
      colors.push(stone.r*scale,stone.g*scale,stone.b*scale)
      uv.push(.25+.002*(z-start+60*Math.sin(block*6.87)),.20-.002*y)
    }
    for(let i=0;i<courses.length-1;i++)for(let j=0;j<3;j++){
      const a=sign>0?j:j+1,b=sign>0?j+1:j
      vertex(i,a);vertex(i,b);vertex(i+1,a)
      vertex(i,b);vertex(i+1,b);vertex(i+1,a)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.computeVertexNormals()
  return g
}

// On the original natural maps the stair marker denotes a worn pass.
// Leave the actual ground exposed in the lane, with two fractured shoulders
// following the height field. A rigid flight of steps can cut across the lip.
function passEdges(item){
  const {crossing:region,u,v,x,y,z,yaw,width,length}=item
  const s=Math.sin(yaw),c=Math.cos(yaw)
  const n=Math.max(10,Math.ceil(length/9))
  const stone=region.art?.era===6?0x7a8496:region.art?.era===7?0x49486c:
    region.art?.era===5?0x99512d:region.art?.era===3?0x443539:0x70604d
  const tint=new T.Color(stone)
  const positions=[],colors=[]
  // Do not subdivide a triangle if the surrounding terrain lattice is
  // already flat. The two shoulders often continue onto level landings.
  function face(a,b,d){
    if(a[3]<-.1&&b[3]<-.1&&d[3]<-.1)return
    const x0=Math.floor(Math.min(a[0],b[0],d[0])/16)*16
    const z0=Math.floor(Math.min(a[1],b[1],d[1])/16)*16
    const x1=Math.ceil(Math.max(a[0],b[0],d[0])/16)*16
    const z1=Math.ceil(Math.max(a[1],b[1],d[1])/16)*16
    const level=region.heightAt(x0,z0)
    for(let X=x0;X<=x1;X+=16)for(let Z=z0;Z<=z1;Z+=16){
      if(region.heightAt(X,Z)!==level)return followBed([a,b,d],emit)
    }
    emit(a,b,d)
  }
  function emit(a,b,d){
    if(a[3]<-.1&&b[3]<-.1&&d[3]<-.1)return
    const area=(b[0]-a[0])*(d[1]-a[1])-(b[1]-a[1])*(d[0]-a[0])
    if(Math.abs(area)<1e-5)return
    for(const [X,Z,,rise,grain] of [a,b,d]){
      const h=region.heightAt(X,Z)
      positions.push((X-x)*c-(Z-z)*s,h-y+rise,(X-x)*s+(Z-z)*c)
      colors.push(tint.r*grain,tint.g*grain,tint.b*grain)
    }
  }
  const section=[[-.54,-4,.56],[-.31,.54,.79],[-.14,3.1,1.13],[.11,5.4,1],[.35,1.5,.74],[.57,-5,.54]]
  for(const sign of [-1,1]){
    const strip=[]
    for(let i=0;i<=n;i++){
      const t=i/n,phase=i*1.72+x*.073+sign*z*.037
      const fade=Math.min(1,5*Math.min(t,1-t))
      const lip=width*(.5+Math.sin(phase*.47)*.034)
      const depth=Math.min(45,width*.31)*(.79+.25*Math.sin(phase))
      for(const [lateral,raise,shade] of section){
        const a=u+sign*(lip+depth*lateral)
        const b=v+length*(t-.5)+Math.sin(phase+3*lateral)*2
        const X=x+a*c+b*s,Z=z-a*s+b*c
        const k=region.fieldAt(X,Z).walk?.53:1
        const rise=raise*(.98+.38*Math.cos(phase*3.6+lateral))*k*fade-5*(1-fade)
        const grain=shade*(.96+.18*Math.sin(phase*3.1+lateral))
        strip.push([X,Z,X+Z,rise,grain])
      }
    }
    const stride=section.length
    for(let i=0;i<n;i++)for(let j=0;j<stride-1;j++){
      const a=i*stride+j,b=a+stride
      const left=strip[sign>0?b:a+1],right=strip[sign>0?a+1:b]
      face(strip[a],left,right)
      face(strip[b+1],right,left)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

export function seatCrossing(item,part){
  if(!item.crossing)return
  const own=[]
  let deck
  part.traverse(node=>{
    if(!node.isMesh)return
    if(!item.bridge){
      node.geometry=passEdges(item)
    }else{
      deck=node
      node.geometry=node.geometry.index?node.geometry.toNonIndexed():node.geometry.clone()
      // The full-length slate bed below the individual stones is the
      // only box reaching both ends of D23-02. Lift its top into the
      // joints, below the paving, so grass doesn't show between blocks.
      const p=node.geometry.attributes.position
      const end=item.length/item.sz*.5
      for(let i=0;i<p.count;i++){
        if(Math.abs(p.getZ(i))>=end-.001&&p.getY(i)>deckHeight-8){
          p.setY(i,deckHeight-deckLift+.4)
        }
      }
      const pigment=node.geometry.attributes.color
      if(pigment&&item.crossing.art?.era===7){
        for(let i=0;i<pigment.count;i++){
          pigment.setXYZ(i,pigment.getX(i)*.36,pigment.getY(i)*.52,pigment.getZ(i)*1.03)
        }
      }
    }
    stoneUV(node.geometry,item.sx,item.sz)
    own.push(node.geometry)
  })
  if(deck){
    const g=bridgeFacing(item)
    const liner=new T.Mesh(g,deck.material)
    liner.name='bridge.stone-facing'
    liner.castShadow=deck.castShadow
    liner.receiveShadow=deck.receiveShadow
    own.push(g)
    deck.add(liner)
  }
  part.addEventListener('removed',()=>{for(const g of own)g.dispose()})
}
