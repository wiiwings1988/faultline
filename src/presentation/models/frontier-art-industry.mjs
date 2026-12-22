// Original Frontier Defense A0 industrial art. World units, +Y up and +Z
// loading frontage. Static castings are baked; separate assemblies move
// only while the corresponding facility or actual inventory changes.

const sides = [-1, 1]
const TAU = Math.PI * 2
const sat = value => Math.max(0, Math.min(1, value || 0))

function footing(m,w,d,cut=5) {
  // Dark structural skirt follows the chamfered building outline.
  m.plate(0x323532,0,-.18,0,w,1.15,d,cut,.24)
  m.plate('rubber',0,.97,0,w-1.4,1.2,d-1.4,cut,.38)
  m.plate('iron',0,2.17,0,w-3,1.8,d-3,cut-.8,.62)
  m.plate('steel',0,3.45,0,w-6,.82,d-6,cut-1.6,.26)
  for (const side of sides) {
    for (const z of [-d*.28,d*.28]) {
      m.plate('edge',side*(w/2-3.8),3.95,z,3.2,.9,8,1,.25)
    }
    m.chevron(side*w*.28,4.45,d/2-6,3)
  }
}

function walkway(m,x,z,w,d) {
  m.plate('iron',x,4.22,z,w,.85,d,1,.22)
  for (const side of sides) {
    m.plate('edge',x+side*(w/2-.9),5.07,z,1.35,.26,d-1,.4)
  }
}

function boltStrip(m,x,y,z,length,axis='x') {
  for(let i=-1;i<=1;i++){
    m.drum('edge',x+(axis==='x'?i*length/3:0),y,
      z+(axis==='z'?i*length/3:0),.72,.65,.59,6)
  }
}

function landingMark(m,x,z,w=8) {
  m.plate('void',x,4.33,z,w,.55,3.2,.34)
  for(const side of sides) {
    m.rail('yellow',[x+side*w*.38,4.94,z-1.15],
      [x+side*w*.14,4.94,z+1.15],1.08,.35)
  }
}

function portal(m,x,z,width,height) {
  const p=2.8
  for(const side of sides){
    m.plate('iron',x+side*(width/2+p/2),4.25,z,p+2,height+4,5.5,1.4,1.1)
    m.plate('edge',x+side*(width/2+.8),4.8,z+3.1,1.25,height+1,1.1,.36,.35)
    m.plate('lamp',x+side*(width/2+p*.72),height+1.1,z+3.6,1.8,1.4,1.15,.3)
  }
  m.plate('team',x,height+4.25,z,width+2*p+3,3.9,5.8,1.9,1.1)
  m.plate('pale',x,height+8,z,width*.66,.45,3.2,.35)
}

function guardrail(m,x,z,w,h=11,y=4.25) {
  for(let i=-1;i<=1;i++){
    m.plate('dark',x+i*w*.47,y,z,2.4,h,2.4,.7,.4)
    m.plate('yellow',x+i*w*.47,y+h-2,z,2.65,2,2.65,.5,.22)
  }
  for(const level of [h*.46,h*.92]){
    m.rail('steel',[x-w*.47,y+level,z],[x+w*.47,y+level,z],1.15)
  }
}

export function mineArt(parts,root,team,kit) {
  // Low ore pocket, substantial two-column gantry and unmistakable
  // travelling spindle. Front tray receives mined rock.
  parts.assembly(root,'mine.fixed-infrastructure',team,m=>{
    footing(m,80,64,5)
    m.plate(0x65594d,-12,4.18,-1,43,1.3,40,6,.6)
    m.plate(0x514b44,-12,5.15,-1,32,.6,32,4)
    for(const side of sides){
      m.rail('iron',[-12+side*19,5,-20],[-12+side*19,5,18],2.4,1.9)
      for(const z of [-19,14]){
        m.plate('steel',-12+side*20,4.15,z,5.6,4.1,5.6,1.25,.8)
        m.drum('iron',-12+side*20,8.25,z,1.45,1.2,1.2,8)
      }
    }

    // Four load-bearing feet and a high crosshead around the mining pocket.
    for(const x of [-28,4]){
      m.plate('iron',x,4.25,-17,10,5.8,15,2,1.4)
      m.plate('steel',x,9.2,-17,7,34,8,1.3,1.4)
      m.plate('team',x,33,-17,8.1,8.5,8.6,1.8,1.4)
      m.rail('edge',[x,13,-12.2],[x,38,-12.2],1.65,1.6)
      m.rail('iron',[x,12,-18],[x,28,2],2.7,2.4)
      m.plate('yellow',x,7,-10,7,.55,2.7,.4)
      m.plate('ivory',x,39.4,-12.5,4.5,2,1.2,.36,.28)
    }
    m.plate('iron',-12,42,-15.5,45,6.8,18.5,3.5,2.1)
    m.plate('team',-12,49,-15.5,40,3.8,15.5,3,1.35)
    m.plate('pale',-12,52,-15.5,22,.9,8,1,.35)
    m.plate('void',-12,43,0,34,2.6,9,1.2,.65)
    for(const x of [-24,0]){
      m.rail('edge',[x,42.6,-8],[x,42.6,2.4],1.8)
    }
    m.mast(-30,52,-19,10)
    // Electric drive/power cabinet with directional radiator slots.
    m.plate('iron',-24,4.35,-26,19,7.8,9,1.6,1.8)
    m.plate('ivory',-24,11,-26,17,10.5,9,2.1,1.7)
    m.plate('team',-24,21,-26,15,2.4,8,1.4,.95)
    m.grate(-24,23.3,-26,10,5.6,5)
    m.pipe('steel',[-15,14,-27],[3,15,-27],1.48)
    m.pipe('brass',[3,15,-27],[3,30,-22],1.35)

    // Screening hopper has a visible open throat, heavy casting and a
    // raised grizzly to stop oversized ore before the loading conveyor.
    m.plate('iron',25,4.25,-11,25,7.5,27,4,2.1)
    m.plate('ivory',25,11,-11,24,8.5,25,3,2.2)
    m.plate('void',25,18.9,-11,15,1.1,17,2.5)
    for(const x of [18,21.5,25,28.5,32]){
      m.rail('edge',[x,20.05,-18.4],[x,20.05,-4.4],1.25,1.6)
    }
    m.plate('team',25,16,1,20,4.4,3.4,1.1,.75)
    m.plate('lamp',25,18.7,2.65,7,1.5,1,.3)
    boltStrip(m,25,19.7,0,14)
    m.pipe('edge',[15,18,-20],[7,21,-12],1.45)
    m.pipe('iron',[27,12,-23],[8,12,-23],1.9)
    // Open feed track ends at the staged ore: no false stock in the bed.
    walkway(m,25,15,22,29)
    m.plate('rubber',25,7,13.4,13,1.9,27,1.5,.4)
    for(let z=1;z<=25;z+=4){
      m.rail('edge',[18.5,9,z],[31.5,9,z],.8,.75)
    }
    for(const x of [16.9,33.1]){
      m.rail('steel',[x,9.3,1.4],[x,10.2,28],1.35)
      m.plate('yellow',x,5,25.5,1.8,5,3.2,.3,.4)
    }
    walkway(m,1,24,31,10.4)
    guardrail(m,-12,17,9.5,6.2)
    landingMark(m,5,29,12)
  })

  const exposed = kit.group(root,'mine.ore-exposure')
  for(const [x,y,z,w,h,d,a] of [
    [-25,7,7,14,9,12,.4],[-15,6,-5,12,7,12,1.5],
    [-1,8,8,15,10,14,.7],[-22,6.8,-10,10,9,11,.2],
    [-7,7,14,12,8,8,2.1],
  ]) parts.stone(exposed,'raw-rock-pocket',x,y,z,w,h,d,'stone',a)

  const drive=kit.group(root,'mine.actuating-drive',-12,32,0)
  parts.assembly(drive,'mine.drill-carriage',team,m=>{
    m.plate('steel',0,0,0,19,7.2,16,3,1.6)
    m.plate('ivory',0,6.2,0,16,5.5,14,2.5,1.7)
    m.plate('team',0,10.9,0,11,3,10,2.2,1.05)
    for(const x of sides.map(s=>s*8.2)){
      m.drum('iron',x,-4,0,2,7,2,10)
      m.drum('edge',x,-10.2,0,1.1,8.2,1.1,8)
      m.plate('yellow',x,2.4,8.4,2.5,2.6,1.35,.55,.45)
    }
    m.drum('iron',0,-6,0,5.8,7,4.8,10)
    m.drum('edge',0,-6.7,0,6.2,1.5,6.2,10)
  })
  const spindle=kit.group(drive,'mine.rotating-bit',0,-10.8,0)
  parts.assembly(spindle,'mine.bit-shell',team,m=>{
    m.drum('steel',0,-11.5,0,5.8,11.5,5.8,8)
    m.drum('yellow',0,-11.6,0,6.5,2,6.5,8)
    m.drum('edge',0,-18.1,0,1.8,7.3,5.7,8)
    for(let i=0;i<5;i++){
      const a=TAU*i/5
      m.rail('steel',[Math.cos(a)*5.6,-11.8,Math.sin(a)*5.6],
        [Math.cos(a+.8)*2.1,-17.8,Math.sin(a+.8)*2.1],1.8)
    }
  })
  const beltRock=kit.cargoShape(parts,root,'rock')
  const stored=kit.cargoDisplay(parts,root,0,5,25,3)
  let priorTime=null,rotation=0
  return (e,t)=>{
    const running=e.state==='running'
    const dt=priorTime===null?0:Math.max(0,Math.min(.15,t-priorTime))
    priorTime=t
    if(running)rotation+=4.4*dt
    spindle.rotation.y=rotation
    drive.position.y=32-(running?4.2*Math.sin(Math.PI*sat(e.progress)):0)
    beltRock.visible=running&&sat(e.progress)>.23
    beltRock.position.set(25,9.9,2+23*(t*.57%1))
    stored('rock',e.output??0)
  }
}

export function factoryArt(parts,root,team,kit) {
  // Compact structural-material refinery. Its roof stacks, two recessed
  // service fronts and marked intake/output areas read separately from HQ.
  parts.assembly(root,'materials.fixed-foundry',team,m=>{
    footing(m,100,80,7)
    m.plate('iron',-2,4.18,-14,86,10.5,48,7,2.6)
    m.plate('ivory',-3,13,-15,83,20,46,7,4)
    m.plate('team',-3,31.5,-15,82,6.5,43,6.5,2.8)
    m.plate('steel',-2,37.5,-16,61,2.4,32,5,1.25)
    // Differentiated roof modules: drive housing over the crusher, vent
    // shoulders over the press, an accessible inspection strip between.
    m.plate('iron',-30,39,-17,22,5,26,3,1.1)
    m.grate(-30,44,-17,17,20,8)
    m.plate('ivory',-32,44,-17,5,1,21,1,.26)
    m.plate('team',20,39,-18,30,3.9,26,5,1.35)
    m.plate('pale',20,42.6,-18,18,1.2,20,2,.45)
    for(const x of [-11,8]) {
      m.plate('iron',x,39,-22,3,3.6,18,1,.4)
      m.rail('edge',[x,42.8,-28],[x,42.8,-17],1.08,.65)
    }
    m.grate(-4,39.8,0,20,10,4)
    // One twin filter/sinter tower on the rear right. Functional ports
    // aren't moving decorations: active heat is a separate assembly.
    for(const x of [28,42]){
      m.drum('iron',x,4.25,-26,7.8,20,7.2,10)
      m.drum('ivory',x,23.8,-26,6.8,18.5,6.1,10)
      m.drum('team',x,31.5,-26,7.1,4,7.1,10)
      m.drum('steel',x,42.3,-26,5.3,4,4,10)
      m.drum('void',x,45.8,-26,3.3,1.6,3.3,10)
      m.pipe('steel',[x,24,-20],[x-8,27,-17],1.4)
      for(const side of sides)m.plate('iron',x+side*6.2,26,-26,1.75,5,6,1,.6)
    }
    m.pipe('edge',[28,18,-20],[20,17,-13],2.2,10)
    m.pipe('iron',[42,34,-22],[36,34,-9],2,10)
    m.pipe('brass',[36,34,-9],[36,28,-4],1.35,8)
    m.mast(-42,32,-31,10)

    // Build the working frontage as real recessed openings rather than
    // drawing a fake door on the solid wall. Front decks remain unblocked.
    const sections=[{x:-28,w:28,teamPlate:false},{x:26,w:30,teamPlate:true}]
    for(const {x,w,teamPlate} of sections){
      const cover=w+9
      for(const side of sides){
        m.plate('iron',x+side*(w/2+1.5),4.3,11.4,8,24,22,2.4,1.7)
        m.plate('ivory',x+side*(w/2+2),25,11.5,8.4,7.5,19.5,2.1,1.9)
        m.plate('team',x+side*(w/2+2),31,10.8,8.1,3.4,17.6,1.5,1.2)
      }
      m.plate('iron',x,27,11,cover,7.5,22.7,4,1.7)
      m.plate(teamPlate?'team':'ivory',x,33.5,11,cover-2,5.8,21.7,4,2.4,-1.2)
      m.plate('steel',x,38.6,11,cover-13,1.7,14,2,.55)
      m.plate('void',x,4.8,13,w,1.2,22,1.8)
      m.plate('void',x,5,-.8,w,20,1.1,1.8)
      portal(m,x,22,w,22)
      walkway(m,x,31,w+3,12)
      landingMark(m,x,37,w*.64)
      for(let i=-1;i<=1;i++)m.plate('edge',x+i*8,5.1,31,6.4,.65,10.5,1,.18)
    }
    // Left side feed well, rollers and grizzly are exposed enough to
    // identify the material path from above.
    for(const side of sides){
      m.rail('edge',[-28+side*10,7,5.5],[-28+side*10,7.1,27],1.7)
      m.plate('iron',-28+side*12,5,23.5,3,5,10,1,.4)
    }
    for(let z=7;z<24;z+=3.4)m.pipe('steel',[-38,7,z],[-18,7,z],1.3,8)
    // Right side mold/press track. Door and moving output remain separate.
    for(const side of sides){
      m.rail('edge',[26+side*11,7.2,5.5],[26+side*11,7.2,34],1.35)
      m.plate('iron',26+side*13.3,4.3,22,1.8,4.4,20, .45,.4)
    }
    for(let z=7;z<=29;z+=4)m.rail('steel',[15,7.2,z],[37,7.2,z],1.05,.8)
    // Accessible center service stair and riser, independent of loading.
    m.plate('dark',1,4.25,10,11,21,19,2.6,1.3)
    m.plate('ivory',1,23.3,10,10,7,18,1.7,1.8)
    for(let i=0;i<4;i++)m.plate('edge',1,4.25+i*1.17,24-i*1.7,10,1.17,3, .6,.28)
    m.plate('lamp',1,27,19.4,4.3,1.6,1.2,.35)
    m.grate(1,30.1,10,6,11,5)
  })

  const roller=kit.group(root,'materials.feed-roller',-28,8.1,12.2)
  parts.assembly(roller,'materials.rotating-crusher',team,m=>{
    m.pipe('iron',[-10,0,0],[10,0,0],2.9,12)
    for(let i=0;i<6;i++){
      const a=i*TAU/6
      m.rail('edge',[-8.8,Math.cos(a)*3,Math.sin(a)*3],
        [8.8,Math.cos(a)*3,Math.sin(a)*3],1.12,.7)
    }
    for(const side of sides)m.pipe('brass',[side*8.7,0,0],[side*11,0,0],1.7,8)
  })

  const shutter=kit.group(root,'materials.output-shutter',26,4.9,22.7)
  parts.assembly(shutter,'materials.sliding-shutter-panels',team,m=>{
    for(let i=0;i<6;i++){
      m.plate(i%2?'steel':'iron',0,i*3.1,0,29.5,2.94,1.6,.55,.42)
      m.rail('edge',[-13,i*3.1+2.64,.86],[13,i*3.1+2.64,.86],.42,.35)
    }
    m.plate('team',0,14.9,.95,19,2.2,.6,.42,.34)
  })
  const heat=kit.group(root,'materials.active-heat')
  parts.assembly(heat,'materials.running-furnace-lights',team,m=>{
    for(const x of [28,42]){
      m.drum('hot',x,47.38,-26,2.3,.32,2.3,10)
      m.drum('lamp',x,47.65,-26,.83,.36,.83,8)
    }
    m.plate('hot',26,9,3.3,22,8.4,1.2,1.4,.7)
    m.plate('spark',26,11.5,4,12,2.2,.5,.35,.4)
  })
  const input=kit.cargoDisplay(parts,root,-27,6,32.5,3)
  const output=kit.cargoDisplay(parts,root,27,6,32.5,3)
  const transfer=kit.cargoShape(parts,root,'material')
  let priorTime=null,rotation=0
  return (e,t)=>{
    const running=e.state==='running', progress=sat(e.progress)
    const dt=priorTime===null?0:Math.max(0,Math.min(.15,t-priorTime))
    priorTime=t
    if(running)rotation+=3.8*dt
    roller.rotation.x=rotation
    heat.visible=running
    const lift=running?Math.max(0,Math.sin(progress*Math.PI))*16:
      (e.state!=='construction'&&(e.output??0)>0?16:0)
    shutter.position.y=4.9+lift
    transfer.visible=running&&progress>.57
    transfer.position.set(26,7.7,8+15*sat((progress-.57)/.43))
    input('rock',e.input??0)
    output('material',e.output??0)
  }
}

function cargoStacks(parts,root,kit,kind,xs,zs,layers,layerHeight,unitsPerSlot) {
  const stacks=[]
  for(let layer=0;layer<layers;layer++)for(const z of zs)for(const x of xs){
    const item=kit.cargoShape(parts,root,kind)
    item.position.set(x,5.05+layer*layerHeight,z)
    item.visible=false
    stacks.push(item)
  }
  return amount=>{
    const count=Math.max(0,Math.ceil(Number(amount||0)/unitsPerSlot))
    for(let i=0;i<stacks.length;i++)stacks[i].visible=i<count
  }
}

export function warehouseArt(parts,root,team,kit) {
  // An open material yard, deliberately low so the raw ore bay, plate
  // racks and water pallets are legible and visible from the RTS camera.
  parts.assembly(root,'warehouse.modular-yard',team,m=>{
    footing(m,84,64,6)
    // Three cargo zones are physically separated by shallow curbs.
    m.plate('iron',-23,4.17,-14,31,1.2,28,3,.45)
    m.plate(0x5e554a,-23,5.1,-14,28,.42,24,2)
    for(const side of sides){
      m.plate('steel',-23+side*15,5,-14,2.5,2.7,27, .65,.58)
      m.plate('yellow',-23+side*15,7.4,-5,2.75,.55,7,.35)
    }
    m.plate('iron',-23,5,-27.5,30,4.2,2.9,.7,.8)
    m.plate('team',-23,9,-27.5,26,1.4,3,1,.6)
    // Right-hand plate-storage zone with heavy overhead rack rails.
    m.plate('iron',19,4.25,-14,43,.9,29,2.6,.42)
    for(const x of [-1.5,19,39.5]){
      for(const z of [-28,-.7]){
        m.plate('iron',x,4.3,z,3.6,16,3.6,.8,.72)
        m.plate('team',x,18.5,z,3.7,2.4,3.7,.7,.45)
        m.plate('yellow',x,5.4,z,4.7,1.25,4.7,.9,.4)
        m.rail('edge',[x,7,z],[x,18,z],.72)
      }
    }
    for(const z of [-28,-.7]){
      m.rail('iron',[-1.5,20.7,z],[39.5,20.7,z],2.5)
      m.rail('team',[-1.5,22.3,z],[39.5,22.3,z],1.8,1)
    }
    for(const x of [-1.5,19,39.5]){
      m.rail('steel',[x,20.8,-28],[x,20.8,-.7],1.6)
    }
    // Pallet slots on the deck and a well-defined cargo handoff axis.
    for(const x of [-23,-12,7,18,29]){
      m.plate('edge',x,5.22,-2.5,9,.37,1.1,.35)
      m.plate('yellow',x,5.16,-25.3,4.5,.38,1.4,.35)
    }
    m.plate('iron',-23,4.25,17,33,1.15,24,3,.38)
    m.plate('void',-23,5.12,17,29,.45,19,2.6)
    for(const x of [-39,-7]){
      m.rail('steel',[x,5.55,7],[x,5.55,27],1.2)
      m.plate('team',x,4.7,27,2,3.1,2.2,.5)
    }
    // Water cans remain visible under a low service canopy strip.
    m.plate('iron',-23,4.3,7.2,30,2.1,2,.5,.35)
    m.plate('team',-23,6.2,7.2,25,1.5,2.15,.5,.55)
    m.plate('light',-33,7.4,8.4,4.4,.56,1.1,.5)
    // Alloy pallets and scanner mast on the southeast side; center
    // lanes remain flat and open for troops and logistics trucks.
    m.plate('iron',27,4.3,19,30,1.1,19,2.4,.42)
    m.plate('yellow',27,5.45,10,24,.42,.8,.2)
    for(const side of sides)m.plate('edge',27+side*13.6,5.4,19,.9,.32,17,.2)
    m.plate('iron',37,4.3,26,8.1,8.5,8,.9,1.4)
    m.plate('ivory',37,12.4,26,7.5,6.9,7.7,1.3,1.8)
    m.plate('team',37,18.5,26,6.9,2,7.1,1.2,.65)
    m.plate('glass',37,14.6,30.2,5.7,3.1,1.15,.45,.5)
    m.plate('lamp',37,18.5,30.5,4.2,.75,1,.35)
    m.mast(37,20.4,26,9)
    landingMark(m,1,27,10)
    landingMark(m,1,10,10)
    for(const z of [0,8,16,24])m.plate('yellow',1,4.75,z,1.2,.35,4,.2)
  })
  // Each pallet is a visual lot showing stock increase and depletion.
  // Material stock has room for three visible layers over six positions.
  const rock=cargoStacks(parts,root,kit,'rock',[-28,-17],[-20,-9],2,4.2,1)
  const material=cargoStacks(parts,root,kit,'material',[7,18,29],[-20,-8],3,5.15,2)
  const water=cargoStacks(parts,root,kit,'water',[-32,-21,-10],[12,23],2,6.6,1)
  const bars=[]
  for(const x of [20,32]){
    const batch=parts.assembly(root,'warehouse.alloy-lot',team,m=>{
      m.plate('iron',0,0,0,9.7,.9,7.2,.7,.25)
      for(const y of [1.1,3.1]){
        for(const z of [-1.8,1.8]){
          m.plate(0xa2a8ac,0,y,z,7.7,1.8,3.1,.5,.4)
          m.rail('edge',[-3.1,y+1.85,z],[3.1,y+1.85,z],.55,.26)
        }
      }
      for(const side of sides)m.plate('brass',side*2.5,1,0,1.05,4.2,6.9,.28,.3)
    },x,5.4,19)
    batch.visible=false
    bars.push(batch)
  }

  // A small powered tally crane follows real stock changes, so the yard
  // does not move a load or flash when nothing enters or leaves it.
  const jib=kit.group(root,'warehouse.stock-handling-jib',39,17,-25)
  parts.assembly(jib,'warehouse.jib-boom',team,m=>{
    m.drum('iron',0,-12,0,2.7,11.7,2.7,8)
    m.drum('team',0,-.3,0,3.9,3.4,3.9,8)
    m.plate('yellow',-9,2.5,0,22,2.3,3.6,.65,.65)
    for(const x of [-18,-10,-2])m.rail('dark',[x,5,0],[x-2,2.7,0],.7)
    m.plate('steel',-16.5,1.3,0,4.1,1.5,3.1,.65,.36)
    m.pipe('edge',[-18,1.3,0],[-18,-8.5,0],.42,6)
    m.plate('iron',-18,-9.5,0,4.2,1.4,3.2,.5,.5)
    m.plate('lamp',-20,4.3,0,1.7,1.4,1.4,.35)
  })
  let lastStock=null,activeUntil=-Infinity
  return (e,t)=>{
    const stock=e.stock??{rock:0,material:0,water:0,alloy:0}
    const quantities=[stock.rock??0,stock.material??0,stock.water??0,stock.alloy??0]
    if(lastStock&&quantities.some((v,i)=>v!==lastStock[i]))activeUntil=t+2.2
    lastStock=quantities
    rock(quantities[0]);material(quantities[1]);water(quantities[2])
    bars.forEach((bar,i)=>{bar.visible=quantities[3]>i*2})
    const working=t<activeUntil
    jib.rotation.y=working?Math.sin(t*3)*.34:0
  }
}
