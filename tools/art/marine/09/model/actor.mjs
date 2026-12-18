import * as T from 'three'
import {finish} from '../../../firebat/07/model/finish.mjs'
import {bakeEnamel,fitEnamel} from '../../08/model/enamel.mjs'
import {armature,sides} from './rig.mjs'
import {core,helmet} from './carapace.mjs'
import {mantle,arm} from './sleeves.mjs'
import {leg} from './legs.mjs'
import {rifle,glove,shield} from './weapon.mjs'
import {pose,animations} from './pose.mjs'
import {skin} from './skin.mjs'

function palette(){
  const finish=(name,color,roughness,metalness)=>new T.MeshStandardMaterial({
    color,roughness,metalness,name,vertexColors:true,side:T.DoubleSide
  })
  return {
    team:finish('team',0x23498e,.505,.46),navy:finish('navy',0x38495f,.51,.42),
    iron:finish('iron',0x737983,.525,.49),steel:finish('steel',0xbabdc2,.52,.57),
    receiver:finish('receiver',0xa4abb5,.59,.42),
    ivory:finish('ivory',0xdacdb4,.59,.35),rubber:finish('rubber',0x353639,.71,.13),
    ink:finish('ink',0x212630,.6,.33),brass:finish('brass',0xa57c52,.54,.64),
    gold:finish('visor',0xe68a26,.27,.76)
  }
}

// The lens is a solid, single metallised surface. Keep the central amber
// highlight clean and the lower lip dark even in a neutral glTF viewer.
function tintLens(bone,gold){
  for(const mesh of bone.children)if(mesh.material===gold){
    const {position:p,color:c}=mesh.geometry.attributes
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i)
      const u=T.MathUtils.smoothstep(y-.22*Math.abs(x),-.054,.108)
      c.setXYZ(i,.14+.86*u,.105+.895*u,.12+.88*u)
    }
  }
  gold.emissive.setHex(0x221004)
  gold.emissiveIntensity=.24
}

export function makeMarine(high,enamel){
  const actor=armature(),{root,bones,n}=actor,m=palette()
  core(n.BoneSpine02,n.BoneWaist,m,high)
  helmet(n.BoneHead,m,high)
  for(const s of sides){
    const k=s==='R'?-1:1
    mantle(n['Shoulder_'+s],m,high,k)
    arm(n['BoneArm'+s],n['BoneForeArm'+s],m,high,k)
    glove(n['BoneHand'+s],m,high,k)
    leg(n['BoneLeg'+s],n['BoneCalf'+s],n['BoneFoot'+s],m,high,k)
  }
  rifle(n.Rifle,m,high)
  shield(n.Shield_L,m,high)
  pose(n,'Idle',0)
  finish(root,bones)
  for(const b of bones)for(const o of [...b.children])if(!o.isMesh&&!o.isBone)o.removeFromParent()
  tintLens(n.BoneHead,m.gold)
  enamel??=bakeEnamel(bones)
  fitEnamel(bones,enamel)
  // Preserve plate boundaries, but keep the baked wear from reading as
  // hammer dents on the receiver and bubbles across the painted shoulders.
  for(const material of Object.values(m)){
    const gain=material===m.receiver?.24:material===m.team?.48:.57
    material.normalScale.setScalar(gain)
  }
  const {scene,stats}=skin(actor,high)
  scene.userData={asset:'Marine 09',level:high?'High':'Low',unit:'metre',faceAxis:'+Z',heightAxis:'+Y',
    teamMaterial:'team',equipment:'Shield_L',weaponSocket:'Muzzle'}
  return {scene,enamel,stats,clips:animations(actor)}
}
