import {layout,mount,strike} from './layout.mjs'

// The field exporter retains the legacy anchor names. Their physical
// meaning on 03 is the contact plane between the central two knuckles.
const metres=mm=>mm/1000
const distance=xyz=>xyz.map(metres)
const reflect=(side,[x,y,z])=>[side*x,y,z]
const anchor=(side,offset)=>distance(reflect(side,mount.map((n,i)=>n+offset[i])))
export const ports=[-1,1].map(side=>({
  side,joint:side<0?'BoneForeArmR':'BoneForeArmL',
  tip:anchor(side,strike),axis:[0,1,0],
}))

export function gauntlets(s){
  const profiles=layout()
  for(const {side,joint} of ports){
    const upper=side<0?'BoneArmR':'BoneArmL'
    const at=p=>distance(reflect(side,p))
    s.local(anchor(side,[0,0,0]),[0,0,0],()=>{
      for(const {group,paint,profile,p,dimensions,cut,rotation,from,to,r,segments} of profiles){
        const bone=group==='fork'?upper:joint
        if(profile){
          s.loft(bone,paint,profile.map(([y,x,z,w,d,c])=>distance([y,side*x,z,w,d,c])))
        }else if(from){
          s.tube(bone,paint,at(from),at(to),metres(r),metres(r),segments)
        }else{
          // Reflect the orientation by conjugation: the X rotation stays
          // unchanged and the Y and Z rotations reverse. No negative scales.
          const [rx,ry,rz]=rotation
          const angles=[rx,side*ry,side*rz].map(angle=>angle*Math.PI/180)
          s.box(bone,paint,at(p),distance(dimensions),metres(cut),angles)
        }
      }
    })
  }
}
