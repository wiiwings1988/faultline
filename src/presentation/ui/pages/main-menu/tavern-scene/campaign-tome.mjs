import * as T from 'three'
import {box,mesh,painted} from './workshop.mjs'

// The spread is about 55 pixels across in the hall. Keep the two illuminated
// initials large enough to read as a castle and a ringed planet at that scale.
function illuminatedPages(){
  return painted(512,320,c=>{
    const paper=c.createLinearGradient(0,0,512,0)
    for(const [u,tint] of [[0,'#dba450'],[.09,'#ffdc91'],[.31,'#fff0be'],
      [.47,'#f1bf74'],[.5,'#86502a'],[.53,'#ecbc74'],[.69,'#fff1c1'],
      [.91,'#ffdc91'],[1,'#dba450']])paper.addColorStop(u,tint)
    c.fillStyle=paper
    c.fillRect(0,0,512,320)
    for(const x of [16,280]){
      c.lineWidth=5
      c.strokeStyle='#ac6730'
      c.strokeRect(x,15,216,289)
      c.fillStyle='#824324'
      for(let i=0;i<3;i++)c.fillRect(x+26,222+22*i,[164,150,107][i],8)
    }
    const ink='#773d21'
    for(const [x,y] of [[76,144],[126,96],[176,144]]){
      c.fillStyle=ink
      c.fillRect(x-21,y,42,197-y)
      c.beginPath()
      c.moveTo(x-30,y)
      c.lineTo(x,y-47)
      c.lineTo(x+30,y)
      c.fill()
      c.fillStyle='#ffdf9b'
      c.fillRect(x-6,y+10,12,18)
    }
    c.fillStyle=ink
    c.fillRect(79,163,95,34)
    c.fillStyle='#ffdc99'
    c.beginPath();c.arc(126,194,16,Math.PI,2*Math.PI);c.fill()
    c.fillRect(110,194,32,4)
    c.fillStyle='#b32c16'
    c.fillRect(123,28,6,31)
    c.fillRect(128,28,42,15)
    c.translate(388,125)
    c.rotate(-.46)
    c.fillStyle='#225167'
    c.beginPath();c.arc(0,0,61,0,2*Math.PI);c.fill()
    c.beginPath();c.ellipse(0,0,98,21,0,0,Math.PI)
    c.strokeStyle='#ffe5a3';c.lineWidth=23;c.stroke()
    c.strokeStyle='#315972';c.lineWidth=9;c.stroke()
    c.fillStyle='#92602a'
    for(const [x,y] of [[-40,-82],[44,76],[76,-43]]){
      c.fillRect(x-14,y-3,28,6);c.fillRect(x-3,y-14,6,28)
    }
  })
}

export function buildCampaignTome(kit,shelf){
  const brass=kit.metal(0xe4aa52),leather=kit.leather(0x712820)
  const stand=kit.wood(0x562b20)
  box(shelf,stand,0,1.51,.685,1.83,.112,.82,.026)
  box(shelf,brass,0,1.53,1.096,1.83,.04,.042,.009)
  for(const side of [-1,1]){
    box(shelf,brass,side*.62,1.40,.618,.07,.075,.78,.01).rotation.x=-.33
    box(shelf,brass,side*1.073,1.91,.347,.044,3.51,.033)
  }
  const book=new T.Group()
  book.position.set(0,2.08,.78)
  book.rotation.x=-.53
  shelf.add(book)
  for(const side of [-1,1]){
    box(book,leather,side*.393,0,0,.796,1.03,.095,.032)
    box(book,brass,side*.389,0,.055,.762,.964,.046,.021)
    for(const edge of [-1,1])
      box(book,brass,side*.735,.457*edge,.056,.098,.11,.072,.012)
  }
  const page=new T.PlaneGeometry(1.456,.91,32,1)
  const pos=page.attributes.position
  for(let i=0;i<pos.count;i++){
    const t=Math.abs(pos.getX(i))/.728
    const arch=Math.sin(Math.PI*t)
    pos.setY(i,pos.getY(i)+.069*arch)
    pos.setZ(i,.087+.111*arch)
  }
  // Only this book's pages change brightness when the pointer moves over it.
  const vellum=new T.MeshBasicMaterial({map:illuminatedPages()})
  mesh(book,page,vellum)
  const ribbon=new T.Shape()
  ribbon.moveTo(-.06,-.4)
  ribbon.lineTo(.06,-.4)
  ribbon.lineTo(.067,-.73)
  ribbon.lineTo(0,-.66)
  ribbon.lineTo(-.067,-.73)
  const silk=new T.MeshBasicMaterial({color:0xd12a17})
  mesh(book,new T.ShapeGeometry(ribbon),silk,0,0,.132)
  const radiance=kit.glow(book,0,0,.20,2.28,0xffae37,.18)
  kit.batch(shelf)
  return (time,hovered)=>{
    const pulse=.5+.5*Math.sin(time*2.1)
    vellum.color.setScalar(hovered ? 1.46 : .91+.09*pulse)
    radiance.material.opacity=hovered ? .43 : .13+.08*pulse
  }
}
