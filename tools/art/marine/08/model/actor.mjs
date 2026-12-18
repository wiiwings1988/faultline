import * as T from 'three'
import {group} from '../../../firebat/07/model/geo.mjs'
import {bakeEnamel,fitEnamel} from './enamel.mjs'
import {finish} from '../../../firebat/07/model/finish.mjs'
import {core,mantle,arm} from './armour.mjs'
import {helmet,paintPilot} from './helmet.mjs'
import {weapon,shield} from './weapon.mjs'
import {leg} from './legs.mjs'
import {pose} from './pose.mjs'

function palette(){
  const paint=(name,color,metalness,roughness)=>{
    const p=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true})
    p.name=name;p.color.setHex(color);p.metalness=metalness;p.roughness=roughness
    return p
  }
  return {
    ivory:paint('ivory',0xeadfcb,.34,.54),steel:paint('steel',0xa8a39e,.69,.44),
    iron:paint('iron',0x575960,.61,.51),brass:paint('brass',0xd99c57,.54,.48),
    rubber:paint('rubber',0x292a30,.14,.77),ink:paint('ink',0x343539,.11,.77),
    ochre:paint('ochre',0xdb9733,.32,.58),team:paint('team',0x2861c8,.31,.43),
    lamp:new T.MeshStandardMaterial({name:'worklight',color:0xffd487,emissive:0xff7418,emissiveIntensity:1.6}),
    visor:new T.MeshStandardMaterial({name:'visor',color:0x286cc9,metalness:.12,roughness:.18,
      transparent:true,opacity:.29,depthWrite:false})
  }
}

let enamel
export function buildActor(high){
  // A standalone low-detail export also uses the high-detail master bake.
  if(!high&&!enamel)buildActor(true)
  const m=palette(), bones=[]
  const joint=(p,n,...xyz)=>{
    const o=group(p,n,...xyz)
    bones.push(o)
    return o
  }
  const root=joint(null,'M08'),pelvis=joint(root,'Pelvis'),torso=joint(pelvis,'Chassis',0,.045,0)
  core(torso,pelvis,m,high)
  const head=joint(torso,'Helmet',0,1.065,.075)
  helmet(head,m,high)
  for(const s of [-1,1]){
    const suffix=s<0?'_R':'_L'
    mantle(joint(torso,'Shoulder'+suffix),m,high,s)
    arm(joint(torso,'Upper'+suffix),joint(torso,'Forearm'+suffix),m,high,s)
    const thigh=joint(pelvis,'Thigh'+suffix,s*.24,0,0)
    const shin=joint(thigh,'Shin'+suffix,0,-.45,0)
    const boot=joint(shin,'Boot'+suffix,0,-.385,0)
    leg({thigh,shin,boot},m,high,s)
  }
  weapon(joint(torso,'Rifle'),m,high)
  const muzzle=root.getObjectByName('Muzzle')
  bones.push(muzzle)
  shield(joint(torso,'Shield_L'),m,high)
  const nodes=Object.fromEntries(bones.map(b=>[b.name,b]))
  pose(nodes,'Idle',0)
  // Glass neither casts a shadow into the pilot's face nor adds dirt to it.
  const lens=root.getObjectByProperty('material',m.visor)
  head.attach(lens)
  lens.geometry.applyMatrix4(lens.matrix)
  lens.position.set(0,0,0);lens.quaternion.identity();lens.scale.setScalar(1)
  lens.removeFromParent()
  finish(root,bones)
  lens.name='Dome'
  const count=lens.geometry.attributes.position.count
  lens.geometry.setAttribute('color',new T.BufferAttribute(new Float32Array(count*3).fill(1),3))
  head.add(lens)
  // Keep only driven joints, their surfaces and the barrel socket.
  for(const node of bones)for(const sub of [...node.children]){
    if(!sub.isMesh&&!bones.includes(sub))sub.removeFromParent()
    if(sub.isMesh && /^(Pilot|worklight)/.test(sub.material.name)){
      const colors=sub.geometry.attributes.color.array
      for(let i=0;i<colors.length;i++)colors[i]=.71+.29*colors[i]
    }
  }
  paintPilot(head)
  if(high)enamel=bakeEnamel(bones)
  fitEnamel(bones,enamel)
  root.updateMatrixWorld(true)
  return {root,bones,nodes,pose:(time,name)=>pose(nodes,name,time)}
}
