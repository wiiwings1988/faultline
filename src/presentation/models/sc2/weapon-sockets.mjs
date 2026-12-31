// PLACEHOLDER_SC2. Named exceptions to a model's ordinary weapon array.
// Source: Liberty/Swarm/Void ActorData, AttachMethodData and ModelData.
// "Ref_Hit" is deliberate: the Banshee publishes these as Weapon 0 and 1.
import {Vector3} from 'three'

const local=new Vector3()
const point=(root,name)=>root.getObjectByName(name.replaceAll(' ','_'))??root.getObjectByName(name)
const rows={
  banshee:['Ref_Hit 01','Ref_Hit 04'],
  phoenix:['Ref_Weapon 01','Ref_Weapon 03'],
  viking_fighter:['Ref_Weapon 10','Ref_Weapon 14'],
  liberator:['Ref_Weapon 01','Ref_Weapon 02'],
  liberator_ag:['Ref_Weapon'],
  roach:['Ref_Head'],
  void_ray:['Ref_Weapon 01'],
  cyclone:['Ref_Weapon 01','Ref_Weapon 02'],
  immortal:['Ref_Weapon Left'],
  battlecruiser:['Ref_Weapon 10','Ref_Weapon 13','Ref_Weapon 11','Ref_Weapon 14','Ref_Weapon 12','Ref_Weapon 15'],
}
function nearest(nodes,event,index){
  let best=null,other=null,first=Infinity,second=Infinity
  for(const node of nodes){
    node.getWorldPosition(local)
    const d=(local.x-event.tx)**2+(local.z-event.ty)**2
    if(d<first){other=best;second=first;best=node;first=d}
    else if(d<second){other=node;second=d}
  }
  return (index%2 && other) || best
}

export function weaponSelector(root,key,sockets){
  if(key==='bunker'||key==='mothership'){
    return (event,index)=>event?.tx==null ? null : nearest(sockets,event,key==='mothership'?index:0)
  }
  const names=rows[key]
  if(!names)return null
  const normal=names.map(name=>point(root,name)).filter(Boolean)
  const air=key==='battlecruiser'?['Ref_Weapon 01','Ref_Weapon 04'].map(n=>point(root,n)).filter(Boolean):null
  const yamato=air&&point(root,'Ref_Weapon 09')
  return (event,index)=>{
    if(yamato && (event?.scAbility==='yamato_cannon'||event?.style==='yamato'))return yamato
    const bank=air?.length && event?.weaponEffect==='ATALaserBatteryLM'?air:normal
    return bank.length?bank[index%bank.length]:null
  }
}
