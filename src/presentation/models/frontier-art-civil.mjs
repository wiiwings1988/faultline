// Civilian production art for the A0 prototype. The existing settlement
// footprints remain authoritative; the baked assemblies follow that space.
const TAU = Math.PI*2
const coolant = 0x377982
const tankBand = 0x577477

function foundation(m,w,d) {
  m.plate('rubber',0,0,0,w,1.25,d,4,.35)
  m.plate('iron',0,1.05,0,w-1.6,2.5,d-1.6,4,1)
  m.plate('steel',0,3.35,0,w-5.5,.95,d-5.5,3,.35)
  for(const x of [-w/2+4,w/2-4]) {
    m.plate('edge',x,3.5,0,3,.7,d-15,1,.25)
    for(const z of [-d/2+8,d/2-8])m.plate('yellow',x,4,z,4,.6,5,.6)
  }
  for(const x of [-w/2+8,w/2-8]) {
    m.plate('void',x,3.65,-d/2+6,5,.4,4,.6)
    m.drum('edge',x,4,-d/2+6,1,.6,.82,6)
  }
}

function accessApron(m,x,z,width,depth) {
  m.plate('iron',x,3.6,z,width,1.1,depth,1,.35)
  for(let j=-1;j<=1;j++){
    m.plate('edge',x,4.65,z+j*(depth*.25),width*.72,.4,.65,.15)
  }
  for(const s of [-1,1])m.plate('yellow',x+s*(width/2-1.1),4.65,z,.85,.38,depth*.87,.2)
}

function doorway(m,x,y,z,w,h) {
  // +Z is the work face and every shutter is framed as a recessed opening.
  m.plate('iron',x,y,z,w+3.8,h+2.8,2.4,1.15,.6)
  m.plate('void',x,y+.62,z+1.45,w,h,1.35,.6,.25)
  for(const s of [-1,1]){
    m.plate('edge',x+s*(w/2+.7),y,z+1.8,1.5,h+1.2,1.5,.35,.25)
    m.plate('yellow',x+s*(w/2+.7),y+1.1,z+2.4,.7,2.3,.45)
  }
  m.plate('yellow',x,y+h+1.1,z+1.8,w+2.25,.85,1.4,.2)
}

function window(m,x,y,z,w,h) {
  m.plate('iron',x,y-.5,z,w+1.9,h+1.4,1.8,.55,.55)
  m.plate('glass',x,y,z+.96,w,h,1.25,.35,.5)
  for(const s of [-1,1])m.plate('steel',x+s*(w*.28),y+.2,z+1.66,.75,h-.1,.52,.1)
  m.plate('edge',x,y-.35,z+1.4,w+1,.45,1.3,.25)
}

function windowLights(m,x,y,z,w) {
  for(const k of [-1,0,1]){
    m.plate('lamp',x+k*w/3.2,y,z,w/3.8,2.3,.32,.12)
    m.plate('spark',x+k*w/3.2,y+2.25,z+.08,w/3.8,.35,.18,.04)
  }
}

function openableShutter(parts,root,team,kit,x,y,z,w,h) {
  const shutter=kit.group(root,'residence-airlock',x,y,z)
  parts.assembly(shutter,'sliding-armoured-shutter',team,m=>{
    m.plate('steel',0,0,0,w,h,.75,.32,.24)
    for(let row=1;row<5;row++)m.plate('iron',0,row*h/5,.48,w-.8,.45,.55,.17)
    m.plate('edge',0,h*.5,.75,1.15,2.5,.45,.2)
  })
  return amount=>{shutter.position.y=y+h*.86*amount}
}

function fanRim(m,x,y,z,r) {
  m.drum('iron',x,y,z,r+.7,1.45,r+.7,16)
  m.drum('void',x,y+1.45,z,r-.9,.45,r-.9,16)
  for(let i=0;i<16;i++){
    const a=i*TAU/16,b=(i+1)*TAU/16
    m.rail('edge',[x+r*Math.cos(a),y+2.15,z+r*Math.sin(a)],
      [x+r*Math.cos(b),y+2.15,z+r*Math.sin(b)],1.6,1.4)
  }
  for(let i=0;i<4;i++){
    const a=i*TAU/4+TAU/16
    m.drum('ivory',x+r*Math.cos(a),y+3,z+r*Math.sin(a),.75,.45,.65,6)
  }
}

function rotor(parts,root,team,kit,x,y,z,r,label) {
  const turning=kit.group(root,label,x,y,z)
  parts.assembly(turning,label+'-blades',team,m=>{
    for(let i=0;i<6;i++){
      const a=i*TAU/6,b=a+.42
      m.rail('steel',[Math.cos(a)*2.1,.2,Math.sin(a)*2.1],
        [Math.cos(b)*r*.91,.2,Math.sin(b)*r*.91],r*.33,.7)
      m.rail('edge',[Math.cos(b)*r*.74,.57,Math.sin(b)*r*.74],
        [Math.cos(b)*r*.90,.57,Math.sin(b)*r*.90],r*.25,.28)
    }
    m.drum('iron',0,-.1,0,r*.28,1.1,r*.24,10)
    m.drum('ivory',0,1,0,r*.19,.65,r*.16,8)
  })
  return turning
}

function tank(m,x,base,z,r,h,bandY) {
  // Pressure-shell silhouette, bolted base, darker line mounts and a broad
  // readable paint band. The raw steel and enclosure stay neutral.
  m.drum('iron',x,base,z,r+1.15,1.8,r+1.1,12)
  m.drum('steel',x,base+1.8,z,r,.95,r,12)
  m.drum('ivory',x,base+2.75,z,r,h-5.7,r,14)
  m.drum('steel',x,base+h-2.95,z,r,2.2,r*.74,12)
  m.drum('edge',x,base+h-.75,z,r*.74,.75,r*.7,12)
  m.drum('void',x,base+h,z,r*.42,.9,r*.4,8)
  m.drum('edge',x,base+h+.9,z,r*.33,.65,r*.27,8)
  m.drum('team',x,bandY,z,r+.12,2.9,r+.12,14)
  for(const dz of [-1,1]){
    m.plate('iron',x,base+.68,z+dz*(r+.15),r*.85,2.25,1.9,.4,.55)
    m.plate('steel',x,base+3.2,z+dz*(r+.12),r*.68,.5,1.1,.2)
  }
}

export function habitatArt(parts,root,team,kit) {
  parts.assembly(root,'habitat-pressure-pods',team,m=>{
    foundation(m,70,56)
    // Two staggered habitation modules leave an identifiable shared airlock
    // and boarding walk at screen-bottom. Broad roof facets carry team paint.
    for(const s of [-1,1]){
      const x=s*16.1,z=-2+(s===1?2:0)
      m.plate('iron',x,4,z,29.5,4.1,37,4,1.3)
      m.plate('ivory',x,7.75,z,30.2,13.8,36,4.7,3.1)
      m.plate('steel',x,21.3,z,24.8,.8,30.8,3.7,.3)
      m.plate('team',x,22.05,z-5,25.2,2.9,17.8,3.5,1.4)
      m.plate('ivory',x,22.15,z+6.6,22.4,2,8.7,2.6,.7)
      // External structural exoskeleton and maintenance straps.
      for(const q of [-1,1]){
        m.plate('steel',x+q*12.3,6.5,z-9,3.7,12.2,15.2,1,1.15)
        m.plate('team',x+q*12.6,16.5,z-8,3.25,3.9,12.4,.6,.8)
        m.plate('edge',x+q*11.6,4.25,z+14.9,3,2.5,4.2,.6,1)
      }
      // Long day-room windows on the public face, inset into dark frames.
      window(m,x,11.4,z+18.05,19.6,5.5)
      for(const front of [-1,1]){
        m.plate('steel',x+s*15.2,10.25,z+front*9,1.65,5.6,8,.35,.45)
        m.plate('glass',x+s*16.05,11.1,z+front*9,.65,3.85,6.6,.25,.2)
      }
      m.plate('iron',x,24.45,z-8,10.5,2.3,9,1.4,.85)
      m.grate(x,26.65,z-8,8.2,7.2,4)
      m.plate('edge',x+s*9.8,24.35,z-10.5,2.1,.85,7,.35)
      // Short fixed service pipe and its clamped elbow near the outer support.
      m.pipe('steel',[x+s*14,9,z-12],[x+s*14,17.5,z-12],1.05)
      m.pipe('iron',[x+s*14,17.5,z-12],[x+s*10.5,19,z-12],1.05)
      m.pipe('edge',[x+s*14,11.1,z-12],[x+s*14,12.8,z-12],1.5)
    }
    m.plate('iron',0,4,2,13.6,9,30.8,2.1,1.35)
    m.plate('ivory',0,12.3,2,12.9,7.4,29.6,2,1.65)
    m.plate('team',0,19.5,-3.5,12.2,2.4,16.3,2,1.1)
    m.plate('steel',0,19.25,6.2,10.4,2.1,5.6,.75,.8)
    m.plate('glass',0,21.12,6.2,8.1,.55,4.3,.4,.2)
    m.plate('ivory',0,4.3,18.5,13.8,13.4,12.2,1.8,1.8)
    doorway(m,0,4.3,24.55,8.9,9.35)
    accessApron(m,0,23.4,17,6.4)
    for(const x of [-11.5,11.5]){
      m.plate('steel',x,3.85,23,3.5,.7,5.2,.4)
      m.plate('lamp',x,4.75,24,1.3,.95,1.8,.2)
    }
    m.mast(-26.5,24.1,-10.4,10.1)
    m.plate('edge',0,22.55,-3.5,2.2,.65,12.6,.35)
  })
  const lights=kit.group(root,'inhabited-window-lights')
  parts.assembly(lights,'warm-interior-lights',team,m=>{
    windowLights(m,-16.1,12.55,18.05,18.4)
    windowLights(m,16.1,12.55,20.05,18.4)
    m.plate('spark',0,15.0,25.7,4.8,.48,.34,.03)
  })
  const door=openableShutter(parts,root,team,kit,0,4.8,26.25,8.6,9.1)
  return (e,t)=>{
    const active=e.state==='running'
    lights.visible=active
    const phase=(t+(e.id||0)*.83)%12
    const amount=active?kit.clamp(Math.min(phase-.6,4.0-phase)/.55,0,1):0
    door(amount)
  }
}

export function circulationArt(parts,root,team,kit) {
  parts.assembly(root,'circulation-pressure-plant',team,m=>{
    foundation(m,72,60)
    m.plate('iron',-10.5,4,-4,39,6.6,41,5,1.3)
    m.plate('ivory',-10.5,10.15,-4,39.8,15.7,41.8,5.1,3.2)
    m.plate('team',-10.5,25.5,-4,34.8,3.6,37.5,4.1,1.5)
    m.plate('iron',-10.5,28.8,-4,29.5,.8,32.8,3.0,.3)
    for(const s of [-1,1]){
      m.plate('steel',-10.5+s*16.65,7.1,-14,3.4,14,14,1,1.1)
      m.plate('edge',-10.5+s*16.5,20.5,-14,3.7,2.1,12.6,.7,.75)
      m.plate('iron',-10.5+s*18.6,10.4,1,1.4,10,12.8,.5,.42)
      for(let i=0;i<4;i++)m.plate('edge',-10.5+s*19.6,10.8+i*2.2,1,.5,.65,10,.25)
    }
    doorway(m,-17.5,4.5,16.7,9.6,10.4)
    accessApron(m,-17.5,23.2,14.2,8.1)
    m.plate('glass',-1.2,11.1,16.7,7.8,4.6,1.4,.6,.8)
    m.plate('edge',-1.2,10.2,17.55,8.4,.68,.62,.3)
    m.plate('lamp',-1.2,16.4,17.35,4,.75,.4,.1)
    for(const z of [-14.5,7.5]){
      // Twin horizontal impellers are the functional silhouette. They sit in
      // dark apertures with raised polygonal rims so their movement is legible.
      fanRim(m,-10.0,29.6,z,9.4)
    }
    m.plate('iron',24,4,0,17.7,2.4,41,2.7,.8)
    for(const z of [-12,11])tank(m,24,6,z,7.4,23,17.7)
    m.pipe('steel',[15,9,-13],[24,9,-13],1.5)
    m.pipe('iron',[24,9,-13],[24,9,11],1.45)
    m.pipe(coolant,[24,9,11],[13,9,11],1.55)
    m.pipe('steel',[13,9,11],[13,18,11],1.6)
    m.pipe('edge',[13,11,11],[13,12.9,11],2.1)
    for(const z of [-12,11]){
      m.pipe('iron',[24,30,z],[24,33,z],1.25)
      m.pipe('steel',[24,33,z],[16,33,z],1.15)
      m.pipe('iron',[16,33,z],[16,25.0,z],1.25)
    }
    m.pipe('steel',[34,8.4,-13],[34,8.4,13],.8)
    for(const z of [-13,13])m.pipe('edge',[34,4.3,z],[34,10,z],.9)
    accessApron(m,20,25.0,25.7,7.3)
    m.plate('edge',3,6.3,24,4.4,6.3,4,.6,.5)
    m.plate('lamp',3,12.4,24,1.9,.8,1.9,.25)
  })
  const fans=[-14.5,7.5].map(z=>rotor(parts,root,team,kit,-10,32.1,z,8.0,'air-exchange-fan'))
  const cargo=kit.cargoDisplay(parts,root,20,5.1,24.1,2)
  let phase=0,lastTime
  return (e,t)=>{
    const dt=lastTime===undefined?0:kit.clamp(t-lastTime,0,.12)
    lastTime=t
    if(e.serviceActive||e.state==='running')phase=(phase+dt*5.4)%TAU
    fans.forEach((fan,i)=>{fan.rotation.y=i===0?phase:-phase})
    cargo('water',e.input)
  }
}

export function waterArt(parts,root,team,kit) {
  parts.assembly(root,'water-treatment-plant',team,m=>{
    foundation(m,72,60)
    // Compact control room and forward pump skid, with a stepped pair of tall
    // treatment vessels. Their vertical silhouette reads from normal RTS zoom.
    m.plate('iron',-17,4.1,-7.7,28.2,5.6,35,4,1.4)
    m.plate('ivory',-17,9.4,-7.7,27.8,16,34.3,4.4,3.15)
    m.plate('team',-17,25.0,-8.9,23,3.6,27.6,3.3,1.6)
    m.plate('steel',-17,28.35,-8.9,16.7,.9,18.6,2.25,.45)
    m.grate(-17,29.05,-8.9,12.4,13.3,5)
    doorway(m,-24.0,4.5,9.8,8.7,10)
    accessApron(m,-24,15.8,13.5,8.6)
    window(m,-10,12.4,9.7,8.4,4.8)
    m.plate('ice',-10,13.7,11.45,5.1,.62,.34,.1)
    // Raised skid helps separate the raw intake from the filtered output.
    m.plate('iron',19.1,4,-7.6,30.6,2.7,34.8,2.8,1)
    tank(m,11.4,6.5,-9.8,7.1,31.5,19.4)
    tank(m,26.0,6.5,-8.6,6.65,26.6,17.75)
    // Continuous pipe routing: the two towers, manifold, then output pump.
    m.pipe(coolant,[11.4,39,-9.8],[11.4,42,-9.8],1.18)
    m.pipe('edge',[11.4,42,-9.8],[18.2,42,-9.8],1.22)
    m.pipe(coolant,[18.2,42,-9.8],[18.2,35.1,-8.6],1.18)
    m.pipe('steel',[18.2,35.1,-8.6],[26,35.1,-8.6],1.22)
    m.pipe(coolant,[26,35.1,-8.6],[26,34,-8.6],1.2)
    m.pipe('edge',[18.2,38,-9.05],[18.2,39.9,-9.45],1.56)
    m.pipe(coolant,[11.4,10.1,-2.7],[11.4,10.1,3.1],1.6)
    m.pipe('steel',[26,10.1,-1.95],[26,10.1,3.1],1.6)
    m.pipe(coolant,[11.4,10.1,3.1],[26,10.1,3.1],1.64)
    m.pipe('edge',[13,10.1,3.1],[15,10.1,3.1],2.05)
    m.pipe(coolant,[20,10.1,3.1],[20,10.1,13.8],1.72)
    m.pipe('steel',[20,10.1,13.8],[20,7.65,13.8],1.66)
    // Pump diaphragm with a clearly visible outer collector, not an opaque box.
    m.plate('iron',20,4.3,15.8,19.5,3.3,19.2,3.1,1.05)
    m.drum('steel',20,7.55,15.8,8,4.8,7.8,14)
    m.drum('iron',20,12.3,15.8,8.3,1.7,8.2,14)
    m.drum('void',20,14,15.8,6.8,.6,6.8,14)
    m.pipe(coolant,[12.1,7.7,15.8],[4.6,7.7,15.8],1.35)
    m.pipe('steel',[4.6,7.7,15.8],[4.6,6.65,23.5],1.35)
    m.pipe('edge',[5.5,7.7,15.8],[6.9,7.7,15.8],1.75)
    // The cyan gauge strip represents the actual station working state.
    for(const x of [9.2,24.4]){
      m.plate('iron',x,7.3,-22.55,4.1,9.9,2,1,.45)
      m.plate(tankBand,x,8,-21.35,2.75,8.3,.7,.3,.45)
    }
    accessApron(m,-9,24.0,31.8,8.0)
    for(const x of [-26,6])m.plate('lamp',x,4.85,27.0,1.3,1.1,1.7,.2)
  })
  const activeGauge=kit.group(root,'water-process-gauges')
  parts.assembly(activeGauge,'working-gauge-fill',team,m=>{
    m.plate('ice',9.2,8.65,-21.0,1.6,4.8,.32,.16)
    m.plate('ice',24.4,8.65,-21.0,1.6,6.2,.32,.16)
  })
  const pump=rotor(parts,root,team,kit,20,14.4,15.8,6.6,'water-pump-rotor')
  const output=kit.cargoDisplay(parts,root,-9,5.15,24.0,3)
  let phase=0,lastTime
  return (e,t)=>{
    const active=e.state==='running'
    const dt=lastTime===undefined?0:kit.clamp(t-lastTime,0,.12)
    lastTime=t
    if(active)phase=(phase+dt*7.1)%TAU
    pump.rotation.y=phase
    activeGauge.visible=active
    output('water',e.output)
  }
}
