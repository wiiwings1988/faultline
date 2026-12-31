// PLACEHOLDER_WC3. Only the private Ogrh LOD0 has these tooth islands.
// The lower teeth and the gum share a single joint. Scaling that joint
// would move the roots and widen the whole jaw.
import * as T from 'three'

export function shapeTeeth({skeleton,geometry}){
  const {position,normal,skinIndex,skinWeight,uv}=geometry.attributes
  const upper=skeleton.bones.findIndex(b=>b.name==='upr_teeth_bind_jnt')
  const lower=skeleton.bones.findIndex(b=>b.name==='lwr_teeth_bind_jnt')
  const enamel=new Float32Array(position.count)
  let changed=false
  const n=new T.Vector3()
  for(let i=0;i<position.count;i++){
    const index=skinIndex.getX(i)
    if((index!==upper&&index!==lower)||skinWeight.getX(i)<.99)continue
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    const u=uv.getX(i),v=uv.getY(i)
    let sx,sy,sz,cx,cy,cz
    if(index===upper){
      // Lengthen the exposed crowns downwards from the upper gum.
      if(y>=44.88)continue
      sx=1.055;sy=1.24;sz=1.075
      cx=0;cy=44.88;cz=3.85
      enamel[i]=.91*(1-T.MathUtils.smoothstep(y,44.55,44.88))
    }else{
      if(v<.035)continue // Lower gum, a separate UV strip.
      // Both long tusks have their own UV islands. Grow from each
      // root in bind space so the two curved tips stay clear of the nose.
      const tusk=u<.544&&(x<0||v>.109)
      sx=tusk?1.21:1.055
      sy=tusk?1.77:1.28
      sz=tusk?1.18:1.09
      cx=tusk?Math.sign(x)*.90:0
      cy=tusk?43.96:44.12
      cz=tusk?3.88:4.33
      enamel[i]=.94*T.MathUtils.smoothstep(y,cy-.08,cy+.26)
    }
    position.setXYZ(i,cx+(x-cx)*sx,cy+(y-cy)*sy,cz+(z-cz)*sz)
    // Inverse transpose for each tooth. Leave the sculpted normals
    // across the rest of the face and its UV seams untouched.
    n.fromBufferAttribute(normal,i)
    n.set(n.x/sx,n.y/sy,n.z/sz).normalize()
    normal.setXYZ(i,n.x,n.y,n.z)
    changed=true
  }
  if(!changed)return false
  position.needsUpdate=normal.needsUpdate=true
  geometry.setAttribute('enamel',new T.BufferAttribute(enamel,1))
  return true
}

export function openJaw(bone){
  // On this skeleton the lip controls, lower teeth and tongue base
  // are siblings of the jaw. Hinge them about the same pivot, leaving
  // the upper row fixed and easing the motion at the mouth corners.
  const pivot=bone('jaw').position.clone()
  const axis=new T.Vector3(1,0,0),turn=new T.Quaternion()
  const offset=new T.Vector3(0,-.095,.21)
  function lower(name,weight=1){
    const joint=bone(name)
    turn.setFromAxisAngle(axis,.356*weight)
    joint.position.sub(pivot).applyQuaternion(turn).add(pivot).addScaledVector(offset,weight)
    joint.quaternion.premultiply(turn)
  }
  for(const name of ['jaw','lwr_teeth','tongue_01','M_lwr_lip'])lower(name)
  for(const side of ['L_','R_']){
    lower(side+'lwr_lip_02')
    lower(side+'lwr_lip_01',.92)
    lower(side+'lip_corner',.33)
    lower(side+'cheek_03',.14)
  }
  bone('M_lwr_lip').position.y-=.072
}
