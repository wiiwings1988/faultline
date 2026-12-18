import * as T from 'three'

// Metres. The named anatomical chain and the two equipment sockets are
// shared across levels of detail. The armoured shells never scale in motion.
export const lengths={upper:.51,lower:.57,thigh:.47,shin:.43,sole:.205*1.07}
export const grips={R:new T.Vector3(-.122,-.03,-.02),L:new T.Vector3(.118,-.082,.57)}
export const sides=['R','L']
export function armature(){
  const bones=[],n={}
  function add(parent,name,x=0,y=0,z=0){
    const b=n[name]=new T.Bone()
    b.name=name
    b.position.set(x,y,z)
    if(parent)n[parent].add(b)
    bones.push(b)
    return b
  }
  const root=add(null,'Root')
  add('Root','BoneWaist')
  add('Root','BoneSpine01',0,.024)
  add('BoneSpine01','BoneSpine02',0,.036)
  add('BoneSpine02','BoneHead',0,.995,.153)
  for(const s of sides){
    const k=s==='R'?-1:1
    add('BoneSpine02','BoneShoulder'+s,0,.67,.118)
    add('BoneShoulder'+s,'BoneArm'+s,k*.614,.021,s==='L'?.096:.035)
    add('BoneArm'+s,'Shoulder_'+s)
    add('BoneArm'+s,'BoneForeArm'+s,0,-lengths.upper)
    add('BoneForeArm'+s,'BoneHand'+s,0,-lengths.lower)
    add('BoneWaist','BoneHip'+s,k*.107,.014)
    add('BoneHip'+s,'BoneLeg'+s,k*.203,-.014)
    add('BoneLeg'+s,'BoneCalf'+s,0,-lengths.thigh)
    add('BoneCalf'+s,'BoneFoot'+s,0,-lengths.shin)
  }
  add('BoneHandR','Rifle').position.copy(grips.R).negate()
  add('Rifle','Muzzle',0,.105,1.205).userData.fxDirection=[0,0,1]
  add('BoneForeArmL','Shield_L')
  return {bones,n,root}
}
