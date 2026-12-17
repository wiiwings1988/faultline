import {Vector3} from 'three'
import {FIREBAT} from '../../src/units/firebat.ts'

// Locate actual sole contacts, independent of the animation's phase. At
// constant speed the grounded boot must cancel travel while the suit settles.
function checkLandings(unit,find,e,startTime) {
  const boot=find('Boot_R'),hip=find('F07'),chest=find('Chassis')
  const start=e.x
  e.moving=true
  let contact,prior,drift=0,landings=0
  const hz=240
  for(let frame=0;frame<=2*hz;frame++){
    e.x=start+86*frame/hz
    unit.update(e,startTime+frame/hz)
    const grounded=boot.position.y===0
    const z=e.x/FIREBAT.unitsPerMetre+boot.position.z
    if(frame>hz/2 && grounded && !prior){
      contact={frame,z,hip:hip.position.y,chest:chest.position.y,drop:0,armourDrop:0}
    }
    prior=grounded
    if(!contact)continue
    if(!grounded || boot.rotation.x!==0)throw Error('Support foot lost contact during landing')
    drift=Math.max(drift,Math.abs(z-contact.z))
    const dt=(frame-contact.frame)/hz
    const sink=contact.hip-hip.position.y,load=contact.chest-chest.position.y
    if(sink>contact.drop){contact.drop=sink;contact.hipTime=dt}
    if(load>contact.armourDrop){contact.armourDrop=load;contact.chestTime=dt}
    if(dt>=.14){
      const {drop,armourDrop,hipTime,chestTime}=contact
      if(!(drop>.12 && armourDrop>.035 && hipTime>.025 && chestTime>hipTime+.015 && sink<drop*.7))
        throw Error('Missing staged weight transfer '+JSON.stringify(contact))
      landings++
      contact=null
    }
  }
  if(landings<2 || drift>.001)throw Error('Support foot slip '+JSON.stringify({landings,drift}))
  return {landings,drift}
}

// Sample real detached bones. A bobbing root and two sliding boots must not
// satisfy this check if the armour no longer moves relative to the pelvis.
export function checkGait(factory) {
  const unit=factory.create('firebat',0)
  try {
    const bones=unit.root.children[0].children[0].skeleton.bones
    const find=name=>bones.find(b=>b.name===name)
    // Check the actual skinned plates as well as the animated hinge.
    const skin=unit.root.children[0].children[0].geometry.attributes.skinIndex
    const attached=new Set()
    for(let i=0;i<skin.count;i++) attached.add(bones[skin.getX(i)].name)
    const legs=['R','L'].map(side=>{
      const names=['Thigh','Shin','Knee'].map(part=>part+'_'+side)
      if(!names.every(name=>attached.has(name))) throw Error('Unbound leg plate '+side)
      return {thigh:find(names[0]),shin:find(names[1]),angles:[]}
    })
    const chest=find('Chassis')
    const pads=[find('Cobalt_shell'),find('Cast_iron_shell')]
    const arms=['R','L'].map(side=>({
      first:find('Flex_'+side+'_0'),last:find('Flex_'+side+'_18'),
      joint:find('Elbow_'+side),outlet:find('Flare_'+side)
    }))
    const e={id:42,x:0,y:0,angle:0,moving:false,firebat:{mode:'idle',heat:0,timer:0}}
    const hinge=(link,end,relative)=>new Vector3(0,end*.5/1.034,0)
      .applyMatrix4(link.matrixWorld).applyMatrix4(relative.matrixWorld.clone().invert())
    const endpoints=()=>arms.flatMap(({first,last,joint})=>[
      hinge(first,-1,chest),hinge(last,1,joint)
    ])
    unit.update(e,0)
    const base=endpoints(),turns=[],swing=[],lift=[]
    let maxDrift=0,contacts=0,previous=0
    for(let frame=1;frame<=150;frame++){
      e.moving=true
      e.x+=86/60
      unit.update(e,frame/60)
      const foot=find('Boot_L').position.y
      if(frame>30){
        if(foot>0&&previous<=0)contacts++
        for(const {thigh,shin,angles} of legs) angles.push(thigh.quaternion.angleTo(shin.quaternion))
        turns.push(chest.rotation.y)
        lift.push(pads[0].position.y-pads[1].position.y)
        swing.push(arms[0].outlet.matrixWorld.elements[14]-arms[1].outlet.matrixWorld.elements[14])
      }
      previous=foot
      endpoints().forEach((p,i)=>{maxDrift=Math.max(maxDrift,p.distanceTo(base[i]))})
    }
    const span=a=>Math.max(...a)-Math.min(...a)
    const kneeRange=legs.map(leg=>span(leg.angles))
    if(kneeRange.some(bend=>!Number.isFinite(bend)||bend<.45))
      throw Error('Knee stayed rigid '+JSON.stringify(kneeRange))
    const stats={kneeRange,turn:span(turns),shoulders:span(lift),swing:span(swing),contacts,maxDrift}
    if(stats.turn<.32 || stats.shoulders<.14 || stats.swing<1 ||
        contacts<3 || contacts>5 || maxDrift>.002) throw Error('Firebat gait '+JSON.stringify(stats))
    e.moving=false
    for(let i=1;i<=30;i++)unit.update(e,2.5+i/60)
    if(find('Boot_R').position.length()>.001 || find('Boot_L').position.length()>.001)
      throw Error('Firebat did not plant its feet at rest')
    return {...stats,impact:checkLandings(unit,find,e,3)}
  }finally{
    unit.dispose()
  }
}
