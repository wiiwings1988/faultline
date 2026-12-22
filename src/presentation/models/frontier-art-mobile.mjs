// Frontier A0 mobile objects: original industrial shapes, local animated parts,
// world units, Y up / +Z forward. Game-state updates are supplied by the caller.
import {Vector3} from 'three'

const TAU = Math.PI * 2
const sides = [-1,1]

export function haulerArt(parts,root,team,kit) {
  // A six-wheel ore/utility transporter. The unobstructed rear load bed and
  // split cream/blue driving canopy remain distinct at the actual RTS zoom.
  parts.assembly(root,'hauler.armoured-chassis',team,m=>{
    m.plate('rubber',0,3.5,-.5,15,2.9,28,1.8,.5)
    m.plate('iron',0,5,-1,18,2.8,28.8,2,1)
    m.plate('steel',0,6.7,-5.4,17.5,1.7,17.6,1.2,.6)
    m.plate('void',0,8.2,-5.3,15.4,.45,15.8,.7)
    // Two low fork rails accept standard pallets without concealing the load.
    for(const s of sides){
      m.rail('edge',[s*7.35,9,-13.6],[s*7.35,9,2.7],.9,1.5)
      m.plate('iron',s*6.6,8,-13.6,3.2,1.7,1.7,.5,.2)
      m.plate('yellow',s*6.5,9.6,-13.6,2.6,.45,1.25,.25,.12)
      m.plate('steel',s*9,7.25,-5,3.2,2,17.9,.7,.5)
      m.plate('team',s*9.5,8.7,-4.8,1.4,1.3,16.6,.35,.3)
      m.plate('rubber',s*7.7,4.2,-.5,3.3,1.8,19,1,.45)
      m.plate('ivory',s*8.6,9.45,10.2,3.6,3.5,10.3,.7,.65,-.7)
      m.plate('dark',s*8.9,5.9,15.1,3.2,2.2,2.1,.6,.3)
      m.plate('white',s*8.9,7.25,15.8,2.1,.85,.6,.2,.13)
      m.plate('lamp',s*7.8,6.4,-15,2.15,1.15,.65,.15,.1)
    }
    m.plate('steel',0,3.7,14.3,19.5,2.7,2.95,1,.5)
    m.plate('rubber',0,5.2,15.1,11.5,2.3,1.4,.5,.2)
    m.plate('iron',0,4.1,-15,18.6,2.8,2,1,.4)
    m.plate('ivory',0,8.2,9.3,15.6,7.9,11.8,2.15,1.35,-.45)
    // A slanted windshield pod and pronounced blue roof identify the front.
    m.plate('dark',0,13.4,11.6,12.9,4.2,6.6,1.4,.45,-2.2)
    m.plate('glass',0,13.65,12.2,11.9,3.6,5.3,1.05,.25,-2)
    m.rail('edge',[0,14,15],[0,17,12.7],.52,.42)
    m.plate('team',0,17,8.45,15.7,1.45,8.6,1.8,.45)
    m.plate('pale',0,18.35,6,9.9,.35,3.2,.6,.1)
    for(const s of sides){
      m.rail('iron',[s*7.7,9.5,14.25],[s*7.7,15.7,10.7],.68,.68)
      m.plate('glass',s*7.45,11.8,8.4,.75,3.4,5.1,.18,.18)
      m.plate('edge',s*7.8,9.8,8.05,.6,.6,2,.12,.1)
      m.plate('steel',s*7.7,6.7,5.3,3.1,1.2,4.4,.4,.25)
    }
    m.grate(0,9,-.3,8,4.55,4)
    m.chevron(0,7.65,14.35,2.6)
  })
  const wheels=[]
  for(const s of sides) for(const z of [-10.25,.3,10.2]){
    const wheel=kit.group(root,'suspension-wheel',s*8.75,3.75,z)
    parts.assembly(wheel,'wheel.tyre-and-hub',team,m=>{
      m.pipe('rubber',[-1.6,0,0],[1.6,0,0],3.75,14)
      m.pipe('iron',[s*1.5,0,0],[s*1.9,0,0],2.65,10)
      m.pipe('edge',[s*1.9,0,0],[s*2.1,0,0],1.98,10)
      m.pipe('steel',[s*2.05,0,0],[s*2.25,0,0],1.02,8)
      // Four large hub marks make the turning wheel easy to read.
      for(let i=0;i<4;i++){
        const a=i*TAU/4,y=Math.cos(a)*1.45,z=Math.sin(a)*1.45
        m.pipe('void',[s*2.08,y,z],[s*2.17,y,z],.32,6)
      }
      for(let i=0;i<12;i++){
        const a=i*TAU/12,y=Math.cos(a)*3.69,z=Math.sin(a)*3.69
        m.rail('iron',[-1.5,y,z],[1.5,y,z],.52,.41)
      }
    })
    wheels.push(wheel)
  }
  const cargoSlots=[]
  for(const x of [-4.1,4.1]) for(const z of [-10.4,-2.7]){
    const slot=kit.group(root,'haulage-payload-slot',x,8.6,z)
    slot.scale.setScalar(.74)
    cargoSlots.push(kit.cargoDisplay(parts,slot,0,0,0,1))
  }
  parts.assembly(root,'haulage.beacon-foot',team,m=>{
    m.drum('dark',-5.25,18.3,6.1,1.05,.65,.95,8)
  })
  const beacon=parts.drum(root,'haulage-working-beacon',-5.25,19.65,6.1,.9,1.2,.95,'amberLit')
  let previous,wheelAngle=0
  return (e,t)=>{
    const moving=e.state==='toPickup'||e.state==='toDelivery'||e.moving
    const dt=Math.max(0,Math.min(.15,t-(previous??t)))
    previous=t
    if(moving)wheelAngle+=dt*13.5
    for(const wheel of wheels) wheel.rotation.x=wheelAngle

    const amount=Math.max(0,Math.min(4,Math.ceil(Number(e.cargo?.amount??e.cargo)||0)))
    const kind=e.cargo?.kind??e.cargoType??'rock'
    cargoSlots.forEach((show,i)=>show(kind,i<amount?1:0))
    beacon.visible=e.state==='loading'||e.state==='unloading'||(moving&&Math.floor(t*4)%2===0)
  }
}

export function civilianArt(parts,root,team,kit) {
  // Unarmed colonists share one simple joint layout. Role silhouettes stay
  // civilian: ordinary clothes, work harness and helmet, or travel pack.
  const body=kit.group(root,'colonist')
  const torso=kit.group(body,'torso-variant')
  parts.assembly(body,'colonist.pelvis-and-neck',team,m=>{
    m.plate(0x354650,0,6.7,0,4.7,2,3.7,.7,.35)
    m.plate(0x202c32,0,8.25,0,5.15,.6,4,.4,.18)
    m.plate('steel',0,8.35,2.05,1.4,.42,.45,.13,.08)
    m.drum(0xbb947c,0,13.5,0,1.05,1.25,.98,8)
  })
  const ordinary=parts.assembly(torso,'colonist.civic-jacket',team,m=>{
    m.plate(0x83908a,0,8.7,0,5.25,4.8,3.4,1.05,.65)
    m.plate(0x4c6261,0,12.7,.05,4.6,1.23,3.35,.85,.35)
    m.plate(0x576c6a,0,9.4,1.62,.58,3.6,.3,.1,.07)
    m.plate(0xb8bcb0,1.33,11.6,1.5,1.2,.63,.35,.2,.12)
  })
  const crew=parts.assembly(torso,'colonist.work-suit',team,m=>{
    m.plate(0x687c87,0,8.7,0,5.25,4.8,3.5,.9,.6)
    m.plate('team',0,12.55,-.05,4.9,1.35,3.35,.9,.35)
    for (const s of sides) {
      m.rail('yellow',[s*1.1,13.3,1.1],[s*1.5,9.4,1.9],.68,.45)
      m.plate('iron',s*1.44,9.2,1.77,1.4,1.25,.48,.23,.17)
    }
    m.plate('pale',0,12.4,1.68,1.05,.85,.38,.15,.12)
    m.rail('edge',[-1.7,10.2,1.85],[1.7,10.2,1.85],.4,.36)
  })
  const traveller=parts.assembly(torso,'colonist.travel-jacket',team,m=>{
    m.plate('ivory',0,8.7,0,5.25,4.8,3.5,1,.55)
    m.plate('team',0,13.05,-.1,4.5,.84,3.35,.8,.2)
    m.rail('dark',[0,9.3,1.83],[0,12.6,1.56],.44,.35)
    for(const s of sides) {
      m.rail('iron',[s*1.58,13.2,1.2],[s*1.75,9.6,1.75],.55,.4)
    }
  })
  const travelPack=parts.assembly(body,'colonist.travel-pack',team,m=>{
    m.plate('dark',0,9,-2.5,4.2,4.6,2.5,.7,.4)
    m.plate('team',0,12.9,-2.6,3.5,1.2,2.1,.6,.35)
    m.rail('edge',[-1.72,10.1,-3.55],[-1.72,12.9,-3.55],.52,.5)
    m.rail('edge',[1.72,10.1,-3.55],[1.72,12.9,-3.55],.52,.5)
  })
  parts.sphere(body,'head',0,15.6,.12,3.0,3.35,3,'skin')
  const hair=parts.assembly(body,'colonist.hair',team,m=>{
    m.plate(0x4b4037,0,16.25,-.25,2.8,.98,2.6,.54,.4,.14)
    m.plate(0x4b4037,0,15.45,-1.14,2.5,.9,.6,.2,.17)
  })
  const helmet=parts.assembly(body,'colonist.hard-hat',team,m=>{
    m.drum('iron',0,16.4,0,1.81,.48,1.78,10)
    m.drum('yellow',0,16.76,0,1.62,1.05,1.18,10)
    m.plate('yellow',0,16.48,1.18,3.35,.35,1.9,.45,.13)
    m.plate('edge',0,17.25,.29,1.0,.5,.84,.2,.18)
  })
  const legs=[],arms=[]
  for(const s of sides) {
    const leg=kit.group(body,'leg',s*1.25,7.25,0)
    parts.assembly(leg,'colonist.trouser-and-boot',team,m=>{
      m.plate(0x374650,0,-6.25,-.1,1.8,6.55,2.15,.3,.36)
      m.plate(0x4c5e65,0,-3.35,.65,1.76,1.5,.82,.24,.22)
      m.plate('rubber',0,-7.25,.48,2.15,1.48,3.16,.42,.45)
      m.plate('iron',0,-6.1,.81,1.9,.49,2.65,.34,.22)
    })
    legs.push(leg)
    const arm=kit.group(body,'arm',s*2.74,12.6,0)
    parts.assembly(arm,'colonist.sleeve-glove',team,m=>{
      m.plate(0x687b80,0,-3.15,0,1.6,3.9,1.83,.42,.45)
      m.plate(0x46585c,0,-4.15,.15,1.48,1.45,1.62,.24,.25)
      m.plate('rubber',0,-4.4,.23,1.62,.67,1.75,.18,.15)
      m.plate(0xbe9479,0,-5.35,.18,1.2,1.09,1.34,.28,.2)
    })
    arms.push(arm)
  }
  let phase=0,previous,walkBlend=0
  return(e,t)=>{
    const worker=e.kind==='worker'
    const arrival=e.kind==='arriving'||e.boarding
    ordinary.visible=!worker&&!arrival
    crew.visible=worker&&!arrival
    traveller.visible=arrival
    helmet.visible=worker&&!arrival
    hair.visible=!helmet.visible
    travelPack.visible=arrival
    const walking=e.moving??(e.kind==='arriving')
    const dt=Math.max(0,Math.min(.15,t-(previous??t)))
    previous=t
    walkBlend+=(Number(Boolean(walking))-walkBlend)*Math.min(1,dt*9)
    phase+=dt*8.2
    const stride=phase+(e.id||0)*.8
    body.position.y=walkBlend*(1-Math.cos(stride*2))*.12
    for(let i=0;i<2;i++){
      const swing=Math.sin(stride+i*Math.PI)*.48*walkBlend
      legs[i].rotation.x=swing
      arms[i].rotation.x=-swing*.68
    }
  }
}

function annulus(m,x,z,inner,outer,bottom,top) {
  const segments=16
  for(let i=0;i<segments;i++){
    const a=i*TAU/segments,b=(i+1)*TAU/segments
    const p=(radius,v,y)=>new Vector3(x+radius*Math.cos(v),y,z+radius*Math.sin(v))
    // Top faces point up, interior faces toward the fan, exterior faces out.
    m.face('steel',[p(outer,a,top),p(inner,a,top),p(inner,b,top),p(outer,b,top)])
    m.face('iron',[p(inner,a,bottom),p(inner,b,bottom),p(inner,b,top),p(inner,a,top)],.83)
    m.face('ivory',[p(outer,b,bottom),p(outer,a,bottom),p(outer,a,top),p(outer,b,top)],1,.83)
    m.face('rubber',[p(inner,a,bottom),p(outer,a,bottom),p(outer,b,bottom),p(inner,b,bottom)],.72)
    // Segmented roof paint marks survive even a very distant camera.
    if(i%4===0||i%4===1){
      m.face('team',[p(outer-.15,a,top+.055),p(inner+.48,a,top+.055),p(inner+.48,b,top+.055),p(outer-.15,b,top+.055)])
    }
  }
}

export function landerArt(parts,root,team,kit) {
  // A compact shuttle with two practical lift ducts and a rear cargo ramp.
  // The low landing gear physically meets the terrain in the landed state.
  const hull=kit.group(root,'lander.flight-hull')
  const turbines=[]
  parts.assembly(hull,'lander.crew-fuselage',team,m=>{
    m.plate('iron',0,5.7,1.7,28.4,8.6,37.4,4.1,1.5)
    m.plate('ivory',0,12.2,.9,32,12.8,39,3.8,2.2,-.9)
    m.plate('team',0,22.6,-2.8,20.6,3.1,27.2,3.7,1.1)
    m.plate('pale',0,25.05,-5.9,15.3,.8,15.1,2.2,.3)
    m.grate(0,25.11,-7.8,8.6,8.6,5)
    m.plate('steel',0,9.45,18.2,23.7,4.1,11.9,3.2,1.15,-1)
    m.plate('dark',0,14.6,20.4,23,8.7,14.9,3.6,1.6,-3.2)
    m.plate('glass',0,17.8,22.3,20.6,5.8,12,2.9,.85,-3.15)
    m.rail('edge',[0,18.9,28],[0,23.2,22],.8,.6)
    m.plate('ivory',0,23.6,17.9,18,1.35,8.1,2.5,.52,-.85)
    m.plate('dark',0,6.1,-19.25,20.2,16.1,2.2,1.1,.75)
    for(const s of sides){
      m.plate('edge',s*10.1,5.7,-19.9,2.5,16.85,2.75,.5,.38)
      m.plate('yellow',s*10.15,19.2,-21.1,1.75,2.3,.7,.25,.12)
      // Cabin windows and removable exterior service panels.
      for(const z of [-13,-5,3])m.plate('glass',s*16,16.85,z,1.1,3.9,5.2,.35,.22)
      m.rail('team',[s*15.7,21.35,-16],[s*15.7,21.35,11],1.3,2.25)
      m.plate('iron',s*15.45,9.4,-6,3.25,2.5,13.2,.55,.65)
      m.plate('dark',s*17.5,12.1,-7.6,6.8,6.7,15.7,1.5,.85)
      m.pipe('edge',[s*15.8,14.5,-4],[s*26.3,19.9,-2.5],3.3,8,.8)
      m.plate('team',s*19.5,20.3,-1.1,11.3,1.8,13.9,2.4,.6)
      m.plate('ivory',s*23.5,13.8,-3.9,6.3,4.9,13.8,1.1,.9)
      annulus(m,s*24.0,-.9,6.7,9.0,18.8,23.1)
      m.plate('white',s*9.1,10.45,25.6,3.1,1.1,1,.35,.22)
      // Fixed struts and contacts meet the ground when the hull lands.
      for(const z of [-12,11.3]){
        m.rail('iron',[s*11.25,1.6,z],[s*12.7,8.5,z],2.9,2.8)
        m.rail('edge',[s*10.3,2.5,z+.9],[s*12.25,7.1,z+.9],1.35,1.35)
        m.plate('rubber',s*11.4,0,z,6.4,.79,7.7,1,.27)
        m.plate('steel',s*11.4,.65,z,5.9,1.1,7.05,1,.38)
      }
      m.plate('light',s*32.2,22.65,2.1,1.5,.9,2.35,.25,.12)
      m.rail('iron',[s*8.3,13.75,-18.4],[s*8.8,13.75,-20.5],2.1,2.1)
    }
  })
  // The two physical fans use hollow ducts; blades rotate within.
  for(const s of sides){
    const rotor=kit.group(hull,'lander.lift-fan',s*24,21.5,-.9)
    parts.assembly(rotor,'lander.fan-blades',team,m=>{
      m.drum('dark',0,-.85,0,2.5,1.8,2.35,10)
      m.drum('edge',0,.85,0,1.38,.46,1.15,8)
      for(let i=0;i<6;i++){
        const a=i*TAU/6,b=a+.27
        m.rail('steel',[Math.cos(a)*2.1,-.2,Math.sin(a)*2.1],[Math.cos(b)*6.2,-.25,Math.sin(b)*6.2],1.85,.68)
        m.rail('edge',[Math.cos(b)*5.15,.15,Math.sin(b)*5.15],[Math.cos(b+.04)*6.25,.15,Math.sin(b+.04)*6.25],1.55,.24)
      }
    })
    turbines.push({rotor,sign:s})
  }

  const ramp=kit.group(hull,'lander.hinged-boarding-ramp',0,5.55,-20.7)
  parts.assembly(ramp,'lander.ramp-deck',team,m=>{
    m.plate('steel',0,-.65,-4.9,17.4,1.3,9.8,1.25,.4)
    m.plate('iron',0,.57,-4.9,14.9,.18,9.1,.65,.08)
    for(const s of sides){
      m.rail('yellow',[s*8.25,.8,-.5],[s*8.25,.8,-8.8],.7,.64)
    }
    for(let i=0;i<4;i++)m.plate('edge',0,.77,-1.5-i*2.0,14.25,.29,.65,.16,.1)
  })
  const beacon=parts.drum(hull,'lander.flight-beacon',-.8,26.5,4.8,1.05,1.0,1.05,'amberLit')
  // Show the real passenger flight's incoming materials only at approach and
  // the start of a delivery. The residents are already separate scene objects.
  const cargoBay=kit.group(hull,'lander.freight-manifest',0,6.2,-16.5)
  cargoBay.scale.setScalar(.72)
  const showCargo=kit.cargoDisplay(parts,cargoBay,0,0,0,2)
  let previous,fanAngle=0
  return(e,t)=>{
    const state=e.state
    const progress=kit.clamp(e.progress||0,0,1)
    const dt=Math.max(0,Math.min(.15,t-(previous??t)))
    previous=t
    hull.visible=state!=='away'
    hull.position.y=Number.isFinite(e.altitude)?e.altitude:
      state==='approach'?(1-progress)*62+2:state==='depart'?progress*72+2:0
    // The ramp slopes down from the threshold to the pad.
    ramp.rotation.x=state==='landed'?-.55:Math.PI/2
    const power=state==='landed'?2.5:21
    fanAngle+=dt*power
    for(const {rotor,sign} of turbines) rotor.rotation.y=sign*fanAngle
    beacon.visible=state!=='landed'&&Math.floor(t*3)%2===0
    showCargo('material',state==='approach'||(state==='landed'&&progress<.18)?Math.min(2,e.materials??0):0)
  }
}
