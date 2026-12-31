import * as T from 'three'
import {tavernFloor} from '../../../../../application/contracts.ts'
import {box,mesh,disk,panel,rod,lightPaint,randomStream} from './workshop.mjs'
import {group,floor,chart,mapBoard,banner,dockView,porthole,lounge,cask,fern} from './hall.mjs'
import {buildGramophone} from './gramophone.mjs'
import {buildBar} from './bar.mjs'
import {buildTables} from './tables.mjs'
import {buildTableLens} from './dioramas.mjs'
import {buildAtlas} from './atlas.mjs'
import {buildSuites} from './suites.mjs'
import {buildUpper} from './upper.mjs'
import {buildCampaignTome} from './campaign-tome.mjs'

const {PI,cos,sin}=Math
export const level=4.85
export const {festival,exhibits,tables}=tavernFloor
// Single placement shared by the bookcase, its physical hit box and label.
export const campaignShelf={x:-.02,y:.03,z:-12.64,width:2.302,height:3.8,depth:.674}
const palette={duel:0xff9221, siege:0x38ceff, colony:0xaadd69}

function perimeter(k,g,x,y,z,yaw,count,span,height){
  const wall=group(g,x,y,z,yaw)
  const metal=k.metal(0x3d465c),black=k.metal(0x242331),oak=k.wood(0x673d2a)
  const brass=k.metal(0xc89150),base=k.stone(0x474556)
  const w=span/count
  box(wall,black,0,height/2,-.39,span+.22,height,.66)
  for(let i=0;i<count;i++){
    const bay=group(wall,(i+.5)*w-span/2,0,0)
    box(bay,base,0,height/2,-.051,w-.08,height-.16,.133)
    for(let j=0;j<8;j++)box(bay,oak,(j-3.5)*w/8,.62,.07,w/8-.012,1.18,.115)
    for(const d of [-1,1]){
      const beam=box(bay,metal,d*(w*.5-.46),height-.64,.156,.168,1.38,.28,.026)
      beam.rotation.z=d*.736
    }
    if(i===count-1)continue
    const post=group(bay,w/2,0,0)
    box(post,oak,0,height*.5,.146,.35,height,.43,.032)
    box(post,metal,0,height*.5,.34,.156,height,.09,.027)
    for(const h of [.22,1.14,height-.68]){
      box(post,metal,0,h,.206,.424,.23,.491,.021)
      box(post,brass,0,h-.073,.206,.438,.038,.51,.012)
    }
  }
  for(const h of [.16,1.16,height-.38]){
    box(wall,oak,0,h,.153,span,.244,.205,.024)
    box(wall,brass,0,h+.064,.266,span,.031,.042)
  }
  for(const h of [height-.21,height-.058])rod(wall,metal,[-span/2,h,.38],[span/2,h,.38],.10)
  return wall
}

function workroom(k,g,terrace){
  // Modular mapmaker's bench, with an orrery, ink and hand-drawn plans.
  const desk=group(g,-5.39,0,-10.03)
  const oak=k.wood(0x975633),black=k.metal(0x3d3c48),strap=k.metal(0xbf8642), gold=k.metal(0xe4c589)
  box(desk,oak,0,1.065,0,5.75,.18,1.84,.053)
  box(desk,strap,0,1.021,0,5.79,.048,1.87,.018)
  for(const side of [-1,1]){
    const legs=group(desk,side*2.05,0,0)
    box(legs,k.wood(0x673923),0,.5,0,1.24,.982,1.57,.044)
    for(let i=0;i<3;i++){
      box(legs,oak,0,.241+i*.272,.8,1.12,.225,.065,.017)
      box(legs,strap,0,.24+i*.272,.852,.243,.042,.08,.016)
    }
    k.shade(legs,0,.005,0,2.03,2.26,.75)
    for(const d of [-1,1])box(legs,black,.572*d,.5,.82,.076,.95,.068)
  }
  const paper=new T.MeshStandardMaterial({map:chart(14),roughness:.73})
  const plan=group(desk,.04,1.169,0,.1)
  panel(plan,paper,0,0,0,2.17,1.35).rotation.x=-PI/2
  for(const d of [-1,1])rod(plan,k.wood(0xffdb9c),[d*1.06,.047,-.71],[d*1.06,.047,.71],.079,18)
  for(const i of [0,1,2]){
    const pin=group(plan,.32*i-.33,0,.3*sin(i*4))
    disk(pin,strap,0,.015,0,.107,.027,.09)
    disk(pin,black,0,.084,0,.067,.128,.057,8)
    disk(pin,lightPaint(i?0x64efff:0xff7433,1.7),0,.2,0,.091,.118,.001,7)
  }
  const sphere=group(desk,-2,1.67,.013)
  disk(sphere,black,0,-.425,0,.424,.16,.273)
  disk(sphere,strap,0,-.371,0,.351,.074,.351)
  mesh(sphere,new T.SphereGeometry(.245,28,18),k.metal(0x4684a2))
  for(let i=0;i<4;i++){
    const orbit=mesh(sphere,new T.TorusGeometry(.303+.053*i,.016,6,48),i%2?gold:strap)
    orbit.rotation.set(i*.5-1,i*.91,i*.38)
  }
  for(let i=0;i<4;i++)box(desk,i%2?oak:k.leather(0x5c2726),1.85,1.218+i*.107,.11,.728,.104,.517,.017).rotation.y=i*.26
  disk(desk,black,2.38,1.228,.42,.094,.16,.068)
  for(let i=0;i<5;i++)rod(desk,i%2?gold:oak,[2.38,1.285,.42],[2.38+.11*cos(i*2),1.64+.17*sin(i),.42+.129*sin(i)],.019)
  for(const side of [-1,1]){
    const s=group(desk,.816*side,0,1.48)
    disk(s,black,0,.29,0,.216,.54,.144,12)
    disk(s,strap,0,.074,0,.363,.089,.311)
    disk(s,strap,0,.56,0,.362,.071)
    disk(s,k.leather(0x863634),0,.654,0,.374,.134,.361)
    k.shade(s,0,.008,0,1.21,1.12)
  }
  // Shelves flank the illuminated display of pinned maps.
  const random=randomStream(719)
  const bindings=[0xa55736,0x4c7480,0x994533,0xa27f45,0x724139,0x4f403f].map(k.leather)
  for(const x of terrace?[campaignShelf.x]:[-10.37,campaignShelf.x]){
    const shelf=group(g,x,campaignShelf.y,campaignShelf.z)
    for(const d of [-1,1])box(shelf,oak,d*1.07,1.89,0,.162,3.81,.674,.016)
    for(let i=0;i<=5;i++){
      const y=.134+i*.696
      box(shelf,oak,0,y,0,2.2,.13,.627,.022)
      box(shelf,strap,0,y,.324,2.2,.04,.033)
      if(i===5)continue
      let u=-.91
      while(u<.86){
        const h=.27+.273*random(),w=.09+.086*random()
        box(shelf,bindings[Math.floor(random()*6)],u,y+.056+h/2,.055,w,h,.432)
        box(shelf,strap,u,y+.168,.278,w*.93,.022,.018)
        u+=w+.01
      }
    }
  }
}
function skyRoom(k,g,sky){
  const bay=group(g,-15.48,0,-13.09)
  porthole(k,bay,7.96,sky)
  lounge(k,bay)
  for(const x of [-3.34,3.34])fern(k,bay,x,1.11,1.03)
  for(const side of [-1,1]){
    const booth=group(bay,side*3.56,0,4.7,-side*PI/2)
    lounge(k,booth)
  }
  const counter=group(bay,0,0,4.15)
  const bronze=k.metal(0xce9251)
  box(counter,k.wood(0x6a3726),0,.52,0,2.74,.19,1.47,.056)
  box(counter,bronze,0,.515,0,2.75,.035,1.492,.012)
  for(const d of [-1,1])disk(counter,k.metal(0x424555),d*.923,.24,0,.359,.46,.232,10)
  k.shade(counter,0,.005,0,4.17,2.58,.6)
  for(const [x,z] of [[.72,.46],[-.91,-.29],[-.43,.18]]){
    disk(counter,bronze,x,.708,z,.11,.189,.123)
    disk(counter,k.wood(0x48271a),x,.802,z,.109,.009)
  }
  for(let i=0;i<5;i++){
    const piece=group(counter,.2+.421*cos(i*1.24),.628,.31*sin(1.26*i),i*1.91)
    box(piece,k.wood(0xffdfab),0,.009,0,.211,.013,.33)
    box(piece,i%2?bronze:k.leather(0x902635),0,.017,0,.082,.007,.082).rotation.y=.785
  }
}
function rail(k,g,x,z,n){
  const span=n*1.84
  const rail=group(g,x,0,z)
  const iron=k.metal(0x404253),oak=k.wood(0x833a26),gold=k.metal(0xd29a55)
  for(const y of [.22,.86]){
    box(rail,oak,0,y,0,span+.2,.18,.216,.029)
    box(rail,gold,0,y+.085,0,span+.23,.044,.187)
  }
  for(let i=0;i<=n*5;i++){
    const dx=i*.368-span*.5
    if(i%5){
      box(rail,iron,dx,.52,0,.081,.56,.081)
      box(rail,gold,dx,.52,0,.117,.12,.128).rotation.z=PI/4
    }else{
      box(rail,iron,dx,.51,0,.224,1.04,.224,.033)
      for(const y of [.14,.94])box(rail,gold,dx,y,0,.282,.128,.282,.026)
      disk(rail,gold,dx,1.09,0,.105,.125,.065,8)
    }
  }
}
async function shell(k,main,up,terrace,yieldIfBusy){
  const gallery=group(up,0,0,0)
  const ground=group(main,0,0,0)
  await floor(k,ground,{halfWidth:20,back:-13.6,length:26.4,compassZ:8.89,
    aisles:[[-20,-18,'steel'],[-18,-10.9],[-10.9,-9.02,'steel'],[-9.02,-1.42],[-1.42,1.42,'steel'],[1.42,9.02],[9.02,10.9,'steel'],[10.9,18],[18,20,'steel']]},yieldIfBusy)
  // Extra dark decking outside the front rail catches the corners of
  // the oblique view. Navigation still ends inside the physical railing.
  const planks=[0x382421,0x472e26,0x31201e].map(k.wood)
  const trim=k.metal(0x594634)
  for(let i=0;i<13;i++){
    const z=13.01+i*.415
    box(ground,planks[i%3],0,-.139,z,40,.12,.404,.009)
    if(i%5===0)box(ground,trim,0,-.079,z-.20,40,.018,.032)
  }
  k.batch(ground)
  await yieldIfBusy()
  const wall=group(main,0,0,0)
  const sky=k.ports?null:new T.MeshBasicMaterial({map:dockView(),color:new T.Color(1.35,1.52,1.9)})
  if(terrace){
    // Break the wall at the top landing. Neither the old shelf nor the copper
    // pipe above it may project through the final steps of the stair.
    perimeter(k,wall,-15.85,0,-13.6,0,2,8.3,4.85)
    perimeter(k,wall,5.37,0,-13.6,0,7,29.26,4.85)
    box(wall,k.wood(0x532c25),-10.48,2,-13.76,2.45,4,.29)
  }else perimeter(k,wall,0,0,-13.6,0,10,40,4.85)
  perimeter(k,gallery,0,0,-13.6,0,10,40,5.64)
  for(const side of [-1,1]){
    const flank=perimeter(k,wall,side*20,0,-.4,-side*PI/2,7,26.4,4.85)
    perimeter(k,gallery,side*20,0,-8.8,-side*PI/2,3,9.6,5.64)
    // With the angled camera the top of the side wall is visible in
    // the near corner. Finish the cut edge with the same brass coping.
    box(flank,k.wood(0x563326),0,4.87,-.35,26.4,.099,.75,.035)
    for(const lip of [-.65,-.033])box(flank,k.metal(0x935c2d),0,4.932,lip,26.4,.031,.052)
    const look=group(flank,-side*3.52,0,.398)
    porthole(k,look,7.19,sky)
    if(k.ports){
      // Preserve the pinboards on the forward bulkheads now that the two
      // back walls hold the faction displays. The boards face into the hall.
      const board=group(flank,-side*8.56,0,.327)
      const scale=.77
      board.scale.setScalar(scale)
      const frame=group(board,5.37,.71,7.12)
      mapBoard(k,frame)
    }
    for(const z of [-4,0,5.48,10.53]){
      const s=group(wall,side*19.37,0,z,-side*PI/2)
      box(s,k.metal(0x42516a),0,1.035,.23,.42,2.076,.54,.059)
      box(s,k.metal(0x8c6040),0,2.1,.23,.48,.08,.59,.032)
    }
    rail(k,wall,10.85*side,12.56,9)
    const room=group(gallery,side*6.02,0,-13.05)
    porthole(k,room,8.84,sky)
    for(const x of [side*1.15,side*11.15]){
      fern(k,gallery,x,-11.93,.96)

    }
    for(const z of [-2.16,7.07]){
      const x=18.24*side
      fern(k,wall,x,z,.89)
      cask(k,wall,x-.59*side,z+1.08,.82)
      cask(k,wall,x+.262*side,z+1.15,.645)
    }
    await yieldIfBusy()
  }
  // A thin mounting frame lets the back bar sit against the main bulkhead.
  const rear=group(wall,0,0,-5.72)
  if(!k.ports)mapBoard(k,rear)
  if(!terrace)banner(k,rear,-8.74,false)
  if(!k.ports)banner(k,rear,-1.9,true)
  workroom(k,wall,terrace); skyRoom(k,wall,sky)
  const east=group(wall,21.13,0,-5.72)
  if(!k.ports)mapBoard(k,east)
  cask(k,wall,12.63,-11.89,.93)
  fern(k,wall,18.46,-12.27,1.13)
  const face=group(gallery,0,0,-5.75)
  if(!k.collection){
    banner(k,face,0,false)
    for(const x of [-11.39,11.39])banner(k,face,x,true)
  }
  await yieldIfBusy()
  k.batch(wall)
  await yieldIfBusy()
  k.batch(gallery)
}

function projector(k,table,i){
  const {x,z,r}=table
  // 'empty' describes the original furniture, not whether someone is seated.
  const kind=table.kind==='empty'?'siege':table.kind
  const edge=new T.Mesh(new T.RingGeometry(r-.056,r-.014,88),
    new T.MeshBasicMaterial({color:0xffc167,transparent:true,depthWrite:false}))
  edge.rotation.x=-PI/2
  edge.position.set(x,1.046,z)
  k.stage.add(edge)
  const node=group(k.stage,x,1.034,z)
  edge.visible=node.visible=false
  node.scale.setScalar(.77*r)
  const glow=k.glow(node,0,.25,0,2.43,palette[kind],.079)
  const tick=buildTableLens(node,kind)
  return {
    node,color:palette[kind],
    update(t,hover,room){
      node.visible=!!room
      edge.visible=hover&&!node.visible
      if(edge.visible)edge.material.opacity=.65+.15*sin(4*t)
      if(!node.visible)return
      const map=room.mapId==='local'?(room.region??room.preview):room.mapId
      tick(t+i*1.46,map,room.status==='playing')
      glow.material.opacity=.066+.017*sin(2.67*t+i)
    }
  }
}

// Keep the primary sources tied to the fixtures even when the camera
// follows a guest. Secondary tables share a fixed number of light slots.
function practicals(stage,offset,stairLamp,desks) {
  const fixed=(color,power,reach,x,y,z)=>{
    const lamp=new T.PointLight(color,power,reach,2)
    lamp.position.set(x,y,z)
    stage.add(lamp)
    return lamp
  }
  const stair=fixed(0xff9337,10,6.9,stairLamp.x,stairLamp.y,stairLamp.z)
  stair.name='Stair lantern'
  // Bounced light from the shelf, map case and the upper fireplace.
  fixed(0xffad4e,7.18,6.8,-5.32,2.94,-11.26).name='Map case'
  fixed(0xffad4c,3.64,4.67,0,2.27,-11.36).name='Campaign shelf'
  fixed(0xffa751,9.2,6.6,6.85,3.38,-11.72)
  fixed(0xff862c,5.1,6.7,15.95,5.98,-11.86+offset)
  const emitters=tables.map((t,i)=>({
    point:new T.Vector3(t.x,level*t.storey+1.8,t.z+(t.storey?offset:0)),
    lens:desks[i].node,color:desks[i].color,power:t.r*t.r*(t.storey ? .17 : .30),radius:t.r*2.09,upper:t.storey
  }))
  // The two exhibits beside the compass share the secondary table pool.
  emitters.push({point:new T.Vector3(-3.52,2.11,8.61),color:0xffb457,power:2.65,radius:3.27})
  emitters.push({point:new T.Vector3(3.25,1.33,7.82),color:0x35bfff,power:2.32,radius:3.4})
  const lights=Array.from({length:4},()=>fixed(0xffffff,0,1,0,0,0))
  const p=new T.Vector3()
  return (camera,open,t)=>{
    stair.intensity=10.8+.45*sin(5.37*t)+.28*sin(t*9.1+.4)
    for(const f of emitters){
      if(f.lens&&!f.lens.visible){f.weight=0;continue}
      p.copy(f.point).project(camera)
      f.weight=f.upper&&open?0:(.6+.4*f.power)/(.52+p.x*p.x+p.y*p.y)
    }
    emitters.sort((a,b)=>b.weight-a.weight)
    const cutoff=emitters[lights.length].weight
    lights.forEach((light,i)=>{
      const e=emitters[i]
      light.position.copy(e.point)
      light.color.set(e.color)
      light.intensity=e.power*T.MathUtils.smoothstep(e.weight-cutoff,0,.21)
      light.distance=e.radius
    })
  }
}

export async function buildVenue(kit,renderer,terrace=false,yieldIfBusy=async()=>{}){
  const {stage}=kit
  await kit.prepareSurfaces(yieldIfBusy)
  await yieldIfBusy()
  // The upper room has a single local frame including tables, chairs, visitors
  // and their walking lanes. Its front edge follows the physical stair landing.
  const {deck,stairs,supports,stairPath,stairLamp}=buildUpper(kit,terrace)
  await yieldIfBusy()
  const galleryOffset=deck.position.z
  const main=group(stage,0,0,0), up=group(stage,0,level,galleryOffset)
  await shell(kit,main,up,terrace,yieldIfBusy)
  await yieldIfBusy()
  const hearth=buildSuites({...kit,stage:up})
  await yieldIfBusy()
  const atlas=buildAtlas({...kit,stage:group(main,festival.x,0,festival.z)})
  // Keep the moving pages and light separate from the merged wall meshes.
  const book=buildCampaignTome(kit,group(main,campaignShelf.x,campaignShelf.y,campaignShelf.z))
  const gramophone=buildGramophone(kit,main)
  let shelfHover=false
  await yieldIfBusy()
  const updates=[
    atlas.update,gramophone.update,
    time=>book(time,shelfHover),
    buildBar({...kit,stage:group(main,0,0,-5.72)})
  ]
  await yieldIfBusy()
  // Batch adjacent tables together. Distant wings and the upstairs interiors
  // can be culled as a unit without accidentally swallowing a projected scene.
  const desks=[]
  for(const [storey,parent] of [main,up].entries()){
    const local={...kit,stage:parent}
    const row=tables.filter(t=>t.storey===storey)
    for(const side of [-1,1]){
      await buildTables(local,row.filter(t=>Math.sign(t.x)===side),yieldIfBusy)
      await yieldIfBusy()
    }
    for(const table of row){
      const index=tables.indexOf(table)
      desks[index]=projector(local,table,index)
    }
    await yieldIfBusy()
  }
  const illuminate=practicals(stage,galleryOffset,stairLamp,desks)
  let last=''
  return {atlas,gramophone,stairs,stairPath,terrace,galleryOffset,port:!!kit.ports,floors:[main,up],
    highlightShelf(active){shelfHover=active},
    hasProjection(index){return !!desks[index]?.node.visible},
    updateDesks(time,hover,occupied,local){
      for(let i=0;i<desks.length;i++){
        const own=i===local?.index ? local : null
        const room=own?.mapId && (own.mapId!=='local'||own.region) ? own : occupied.get(i)??own
        desks[i].update(time,i===hover,room)
      }
    },
    update(t,camera,cut,overlook){
    const state=cut?'lower':overlook?'lookout':'both'
    if(state!==last){
      deck.visible=supports.visible=stairs.visible=!cut
      up.visible=!cut&&!overlook
      renderer.shadowMap.needsUpdate=true
      last=state
    }
    if(up.visible)hearth(t)
    illuminate(camera,cut||overlook,t)
    for(const tick of updates)tick(t)
  }}
}
