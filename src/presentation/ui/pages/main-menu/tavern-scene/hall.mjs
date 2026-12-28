import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {box,mesh,disk,rod,path,panel,lightPaint,lacquer,randomStream,painted} from './workshop.mjs'

const {PI,cos,sin}=Math
export function group(root,x,y,z,yaw=0){
  const g=new T.Group()
  root.add(g)
  g.position.set(x,y,z)
  g.rotation.y=yaw
  return g
}

export async function floor(k,root,{halfWidth=11.9,back=-7.5,length=20,compassZ=2.1,aisles}={},yieldIfBusy=async()=>{}){
  const front=back+length
  const rand=randomStream(408)
  const planks=[0x97573c,0xa96342,0x91553b,0x995f44,0xa16242,0x88543a,0xb3734c,0x965c45,0x956043].map(k.wood)
  const iron=k.metal(0x303746),brass=k.metal(0xcc9555),gun=k.metal(0x4e5a6c)
  const panels=[0x627083,0x596776,0x637082,0x556676].map(k.metal)
  const trim=k.metal(0x987047),pin=k.metal(0x392d2c),light=k.metal(0xe6ba7c)
  box(root,lacquer(0x1e1518),0,-.18,(back+front)/2,halfWidth*2+.2,.19,length+.25)
  // Continuous planks of different lengths. The slotted deck strips are set
  // into the wood, so the brass coaming catches light as the camera moves.
  const bays=aisles??[[-11.9,-9.85,'steel'],[-9.85,-1.34],[-1.34,1.34,'steel'],[1.34,9.85],[9.85,11.9,'steel']]
  for(const [lo,hi,steel] of bays){
    if(!steel){
      for(let row=0;row<Math.ceil(length/.415);row++){
        const z=back+(row+.5)*.415
        let x=lo
        while(x<hi-.001){
          let end=Math.min(hi,x+1.6+rand()*2.9)
          if(hi-end<.9)end=hi
          const b=mesh(root,new RoundedBoxGeometry(end-x-.012,.105,.406,1,.012),
            planks[Math.floor(rand()*planks.length)],(x+end)/2,-.054,z)
          const uv=b.geometry.attributes.uv
          const ox=rand(),oy=rand()
          for(let i=0;i<uv.count;i++)uv.setXY(i,ox+uv.getX(i)*(end-x)*.29,oy+uv.getY(i)*.46)
          for(const n of [x+.081,end-.081])
            if(rand()<.74)disk(root,pin,n,-.002,z+rand()*.18-.09,.018,.005,.016,6)
          x=end
        }
        if(row%12===11)await yieldIfBusy()
      }
    } else {
      const w=hi-lo,m=(lo+hi)/2
      for(let i=0;i<Math.ceil(length/1.6);i++){
        const z=back+(i+.5)*1.6
        box(root,panels[i%4],m,-.07,z,w-.14,.138,1.578,.026)
        for(const a of [-1,1])for(const b of [-1,1]){
          const x=m+a*(w*.5-.225)
          disk(root,iron,x,-.002,z+.627*b,.054,.009,.052,12)
          disk(root,trim,x,.003,z+.627*b,.026,.006,.026,6)
        }
        if(i%3===1){
          for(const d of [-1,1]){
            box(root,iron,m+d*.51,0,z,.62,.009,.45,.004)
            for(let a=-3;a<=3;a++)box(root,gun,m+d*.51+a*.077,.006,z,.035,.01,.4)
          }
        }else{
          for(const d of [-1,1]){
            box(root,trim,m+d*(w*.5-.16),0,z,.028,.005,.7)
            if(i%2===0)box(root,light,m+d*(w*.5-.16),.004,z,.032,.008,.18)
          }
        }
      }
      for(const side of [lo+.04,hi-.04]) {
        box(root,iron,side,-.038,(back+front)/2,.11,.075,length,.009)
        box(root,brass,side,.001,(back+front)/2,.022,.003,length)
      }
    }
    await yieldIfBusy()
  }
  // A compass rose inlaid in the central passage, shared by both cultures.
  const compass=group(root,0,.016,compassZ)
  disk(compass,iron,0,0,0,1.11,.026,1.11,80)
  disk(compass,gun,0,.014,0,.938,.013,.938,80)
  for(const r of [.32,.76,.94,1.075]){
    const ring=mesh(compass,new T.RingGeometry(r-.014,r,80),brass,0,.024,0)
    ring.rotation.x=-PI*.5
  }
  for(let i=0;i<32;i++){
    const a=i*PI/16
    box(compass,i%4?trim:brass,sin(a),.024,cos(a),.025,.006,i%4?.055:.115).rotation.y=a
    if(i%4)continue
    const f=group(compass,0,.029,0,a)
    for(const s of [-1,1]){
      const shape=new T.Shape()
      shape.moveTo(0,0);shape.lineTo(s*.115,.19);shape.lineTo(0,i%8?.58:.89);shape.closePath()
      mesh(f,new T.ShapeGeometry(shape),s<0?trim:brass).rotation.x=-PI*.5
    }
  }
  disk(compass,brass,0,.03,0,.112,.015)
  disk(compass,k.metal(0x477882),0,.041,0,.084,.009)
}

// Backlit mission drawings on parchment. Each sheet carries its own little
// archipelago, camp locations and trade route, visible when zooming in.
function chart(seed){
  return painted(384,272,(c,w,h)=>{
    const random=randomStream(seed*897+21)
    c.fillStyle=['#cbb381','#d8c49a','#ddb786'][seed%3];c.fillRect(0,0,w,h)
    c.strokeStyle='#675440';c.lineWidth=2;c.strokeRect(10,10,w-20,h-20)
    const palettes=[['#466880','#7f9c93','#98804c'],['#946145','#8f904e','#7c6c4a'],['#54788b','#62647a','#546c57']]
    const pal=palettes[seed%3]
    c.fillStyle=pal[0];c.globalAlpha=.72;c.fillRect(19,19,w-38,h-38);c.globalAlpha=1
    c.save();c.beginPath();c.rect(19,19,w-38,h-38);c.clip()
    for(let i=0;i<6;i++){
      const x=random()*w,y=random()*h,r=36+random()*95
      c.beginPath()
      for(let a=0;a<32;a++){
        const size=r*(.58+random()*.5)
        c.lineTo(x+cos(a*PI/16)*size,y+sin(a*PI/16)*size*.83)
      }
      c.closePath();c.fillStyle=pal[i%2+1];c.fill();c.lineWidth=4;c.strokeStyle='#e1c795';c.stroke()
      for(let j=0;j<12;j++){
        const xx=x+random()*54-27,yy=y+random()*44-22
        c.beginPath();c.moveTo(xx-6,yy);c.lineTo(xx,yy-9);c.lineTo(xx+7,yy);c.strokeStyle='#382a27aa';c.lineWidth=2;c.stroke()
      }
    }
    c.strokeStyle='#ffefc3';c.lineWidth=3;c.setLineDash([6,6])
    c.beginPath();c.moveTo(30,206);c.bezierCurveTo(92,-114,248,320,336,46);c.stroke()
    c.setLineDash([])
    for(const [x,y] of [[31,207],[327,61],[147,122]]){
      c.fillStyle='#bb3825';c.beginPath();c.arc(x,y,9,0,2*PI);c.fill();c.stroke()
    }
    c.restore()
    for(let i=0;i<1700;i++){
      c.fillStyle=i%2?'#42170022':'#ffe59c16';c.fillRect(random()*w,random()*h,2,2)
    }
  })
}
function mapBoard(k,root){
  const stand=group(root,-5.37,2.49,-7.12)
  const bronze=k.metal(0xd3974c), oak=k.wood(0x603523),steel=k.metal(0x40404b)
  box(stand,oak,0,0,0,5.35,2.53,.22,.06)
  box(stand,k.wood(0x94623f),0,0,.117,5.03,2.22,.04)
  for(const side of [-1,1]){
    box(stand,bronze,0,side*1.14,.14,5.13,.044,.06)
    box(stand,bronze,side*2.54,0,.14,.05,2.33,.06)
  }
  for(let i=0;i<6;i++){
    const x=(i%3-1)*1.55,y=i<3?.49:-.49
    const card=group(stand,x,y,.17+i*.012)
    card.rotation.z=sin(i*3.5+.42)*.16
    const sheet=new T.MeshStandardMaterial({map:chart(i),roughness:.86})
    panel(card,sheet,0,0,0,1.35,.92)
    rod(card,bronze,[0,.39,0],[0,.39,.06],.043)
    box(card,k.metal(0x882c1b),0,.39,.063,.055,.055,.03,.01)
  }
  for(const x of [-1.72,0,1.72]){
    rod(stand,steel,[x,1.32,0],[x,1.32,.52],.04)
    disk(stand,steel,x,1.24,.52,.25,.16,.095)
    disk(stand,lightPaint(0xffbc62,4),x,1.145,.52,.21,.05)
    k.glow(stand,x,1.12,.54,1.1,0xff9c36,.36)
  }
}
function crestTexture(red){
  return painted(256,512,c=>{
    const random=randomStream(3318)
    c.fillStyle=red?'#b43120':'#1e4ca0';c.fillRect(0,0,256,512)
    c.strokeStyle='#eac178';c.lineWidth=5;c.strokeRect(13,9,230,490)
    c.lineWidth=1.8;c.strokeRect(20,12,216,477)
    c.translate(128,197);c.fillStyle='#f9c866';c.lineJoin='round';c.lineWidth=8
    if(red){
      for(let i=0;i<3;i++){
        c.beginPath();c.moveTo(-55,-22);c.lineTo(-93,-121);c.lineTo(-29,-80)
        c.lineTo(0,-142);c.lineTo(29,-80);c.lineTo(93,-121);c.lineTo(50,-17)
        c.lineTo(56,-66);c.lineTo(0,-32);c.lineTo(-56,-66);c.fill()
        c.scale(.67,.67);c.translate(0,96)
      }
    }else{
      c.save();c.scale(1,1.32)
      for(let i=0;i<8;i++){
        c.beginPath();c.moveTo(0,-109);c.lineTo(18,-25);c.lineTo(-18,-25);c.fill()
        c.rotate(PI*.25)
      }
      c.beginPath();c.arc(0,0,60,0,PI*2);c.stroke()
      c.rotate(.72);c.beginPath();c.ellipse(0,0,122,35,0,0,2*PI);c.stroke();c.restore()
    }
    c.resetTransform()
    for(let j=0;j<512;j+=3){c.fillStyle='#1d0a2922';c.fillRect(0,j,256,1)}
    for(let j=0;j<2200;j++){c.fillStyle='#38182433';c.fillRect(random()*256,random()*512,3,2)}
  })
}
function banner(k,root,x,red){
  const g=group(root,x,4.07,-6.79)
  const brass=k.metal(0xd89949)
  rod(g,brass,[-1,0,0],[1,0,0],.056)
  for(const dx of [-.84,.84]){
    rod(g,brass,[dx,0,-.68],[dx,0,0],.053)
    mesh(g,new T.SphereGeometry(.098,12,8),brass,dx*1.05,0,0)
  }
  const geom=new T.PlaneGeometry(1.45,2.87,28,20)
  const p=geom.attributes.position,uv=geom.attributes.uv
  for(let i=0;i<p.count;i++){
    const u=uv.getX(i),t=1-uv.getY(i)
    p.setY(i,-t*2.83-.06-t**8*(.48-Math.abs(u-.5)*.96))
    p.setZ(i,(.066+.065*t)*sin(u*18+t)+.06*t)
  }
  geom.computeVertexNormals()
  mesh(g,geom,new T.MeshStandardMaterial({map:crestTexture(red),side:T.DoubleSide,roughness:.89}))
}
function dockView(){
  return painted(1536,512,(c,w,h)=>{
    const rng=randomStream(254)
    const sky=c.createLinearGradient(0,0,0,h)
    sky.addColorStop(0,'#090d24');sky.addColorStop(.58,'#343b71');sky.addColorStop(1,'#aa7e8f')
    c.fillStyle=sky;c.fillRect(0,0,w,h)
    for(let i=0;i<1200;i++){
      const r=rng()**6*2+.28
      c.fillStyle=i%4?'#a0ccff':'#fff7e7';c.fillRect(rng()*w,rng()*h,r,r)
    }
    c.save()
    c.translate(713,427);c.rotate(-.24)
    c.shadowColor='#9ddfff';c.shadowBlur=32
    const p=c.createRadialGradient(57,174,78,0,0,339)
    p.addColorStop(0,'#192349'); p.addColorStop(.76,'#435ca1'); p.addColorStop(.96,'#80bcef');p.addColorStop(1,'#fff7e8')
    c.fillStyle=p;c.beginPath();c.arc(0,0,339,0,PI*2);c.fill();c.clip()
    c.shadowBlur=0
    for(let i=0;i<400;i++){
      c.fillStyle=i%2?'#fff0ee18':'#27144416'
      c.beginPath();c.ellipse(rng()*660-330,rng()*650-300,rng()*97,rng()*4,.07,0,PI*2);c.fill()
    }
    c.restore()
    for(let i=0;i<58;i++){
      const x=rng()*w,y=362+rng()*140
      c.fillStyle='#162035';c.fillRect(x,y,40+rng()*65,h-y)
      c.fillRect(x+6,y-rng()*110,4,115)
      for(let j=0;j<6;j++){c.fillStyle=j%3?'#f7985b':'#adcfff'; c.fillRect(x+6+j*6,y+8,4,3)}
    }
    for(const [x,y,s] of [[1100,114,1],[304,232,.66],[1295,289,.34]]){
      c.save();c.translate(x,y);c.scale(s,s);c.rotate(-.11)
      c.fillStyle='#17243c'
      c.beginPath();c.moveTo(0,0);c.lineTo(44,0);c.lineTo(64,-16);c.lineTo(132,3);c.lineTo(174,14)
      c.lineTo(145,28);c.lineTo(63,39);c.lineTo(41,23);c.lineTo(0,22);c.fill()
      c.shadowBlur=14;c.shadowColor='#6ac9ff';c.fillStyle='#b0e3ff';c.fillRect(-23,5,29,5)
      c.fillStyle='#ffc393';for(let j=0;j<9;j++)c.fillRect(44+j*10,12,6,3)
      c.restore()
    }
  })
}

function porthole(k,g,w,sky){
  const steel=k.metal(0x42556c),bronze=k.metal(0xb4834b)
  if(k.ports)k.ports.add(g,w,3.15,2.59,.1)
  else panel(g,sky,0,2.59,.1,w,3.15)
  for(const h of [1.10,4.08]){
    box(g,steel,0,h,.14,w+.28,.26,.56,.07)
    box(g,bronze,0,h+.086,.43,w+.22,.036,.044)
  }
  for(const dx of [-.5,-.19,.19,.5]){
    box(g,steel,w*dx,2.59,.24,.146,3.04,.38,.03)
    for(const d of [-1,1]){
      box(g,bronze,w*dx,2.59+1.21*d,.28,.228,.26,.39,.03)
      if(Math.abs(dx)===.5)box(g,steel,w*dx*.91,2.59+d*1.16,.27,.185,.97,.38,.025).rotation.z=Math.sign(dx)*d*-.83
    }
  }
  for(const d of [-1,1]){
    box(g,lightPaint(0x7ab3d3,.68),d*w*.39,1.11,.44,.28,.075,.04)
    k.glow(g,d*w*.39,1.1,.46,.85,0x6fc6ff,.12)
  }
}
function lounge(k,g){
  const burgundy=k.leather(0x903731),oxblood=k.leather(0x631e28),bronze=k.metal(0xb98647)
  box(g,k.wood(0x512c24),0,.28,1.02,5.04,.53,1.23,.072)
  box(g,bronze,0,.33,1.64,4.97,.036,.05)
  for(let i=-2;i<=2;i++){
    box(g,burgundy,.955*i,.59,1.13,.941,.29,.97,.098)
    const back=box(g,i%2===0?burgundy:oxblood,.955*i,1.03,.575,.949,.97,.285,.112)
    back.rotation.x=-.16
    for(const d of [-1,1])mesh(g,new T.SphereGeometry(.039,8,5),bronze,.955*i+d*.212,1.11,.706)
  }
  for(const d of [-1,1])box(g,oxblood,2.51*d,.669,1.02,.27,.76,1.2,.09)
  k.shade(g,0,.01,1,7,2.55,.79)
}
function cask(k,parent,x,z,s){
  const g=group(parent,x,0,z)
  g.scale.setScalar(s)
  const oak=k.wood(0xab6534), iron=k.metal(0x51474b), brass=k.metal(0xd9964e)
  disk(g,oak,0,.34,0,.49,.65,.58,16)
  disk(g,oak,0,.97,0,.58,.63,.49,16)
  for(let i=0;i<16;i++){
    const e=group(g,0,0,0,PI*(i+.5)/8)
    for(const d of [-1,1])box(e,k.wood(0x4d3124),0,.65+d*.31,.529,.012,.628,.012).rotation.x=-d*.142
  }
  for(const [y,r] of [[.11,.52],[.48,.57],[.8,.57],[1.2,.52]])disk(g,iron,0,y,0,r,.093,r,16)
  disk(g,brass,0,1.31,0,.505,.04)
  disk(g,k.wood(0x744026),0,1.335,0,.462,.026)
  disk(g,brass,.28,1.361,0,.07,.033)
  k.shade(g,0,.009,0,1.66,1.61,.83)
}
function fern(k,parent,x,z,s){
  const r=randomStream(7392),g=group(parent,x,0,z)
  g.scale.setScalar(s)
  const bronze=k.metal(0xac723e)
  disk(g,k.metal(0x356668),0,.32,0,.29,.62,.46,10)
  disk(g,bronze,0,.585,0,.48,.08,.47,10)
  disk(g,k.wood(0x30251d),0,.631,0,.417,.02,.41,10)
  k.shade(g,0,.008,0,1.24,1.2)
  const dyes=[0x428963,0x2c7666,0x78a954,0x347761].map(color=>new T.MeshStandardMaterial({color,side:T.DoubleSide}))
  for(let i=0;i<29;i++){
    const a=r()*PI*2,len=.49+r()*.48,dy=.56+r()*.95,w=.063+.085*r()
    const leaf=group(g,0,.63,0,a)
    const geom=new T.PlaneGeometry(1,1,2,9)
    const p=geom.attributes.position
    for(let j=0;j<p.count;j++){
      const t=.5-p.getY(j),u=p.getX(j)*2
      p.setXYZ(j,u*w*(.04+sin(PI*t)**.7), t*dy*(1.97-1.29*t)-.051*Math.abs(u),.026+len*(t**1.6))
    }
    geom.computeVertexNormals()
    mesh(leaf,geom,dyes[i%4])
  }
}
export {chart,mapBoard,banner,dockView,porthole,lounge,cask,fern}
