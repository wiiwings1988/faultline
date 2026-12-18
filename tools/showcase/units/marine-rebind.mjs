import * as T from 'three'
import {defineRig,readAnatomy,bindSuit,contactSurface,sides,armLength,legLength,grip} from './marine-rig.mjs'

// PLACEHOLDER_SC2. Consume the pose *already* playing in the local comparison
// rig. No animation extraction, baked clips, or reference meshes in this skin.
const V=(...xyz)=>new T.Vector3(...xyz)
const Q=()=>new T.Quaternion()
const X=V(1,0,0),Y=V(0,1,0),Z=V(0,0,1),down=V(0,-1,0)
const inverse=q=>q.clone().invert()
const turn=(axis,a)=>Q().setFromAxisAngle(axis,a)
const rotate=(q,v)=>v.clone().applyQuaternion(q)
const position=o=>o.getWorldPosition(V())
const rotation=o=>o.getWorldQuaternion(Q())
const basis=(x,y,z)=>Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z))
const {smoothstep,clamp}=T.MathUtils

// Source shafts run along +X. A3 has upright +Y spines, -Y limbs and +Z toes.
// A world-space change of basis removes the authoring axes without discarding
// axial twist. Write local rotations so children inherit their actual parent.
const spineAxes=basis(Z,X,Y),legAxes=turn(Z,Math.PI/2),bootAxes=basis(Y,Z,X)
export function orient(bone,q){
  bone.quaternion.copy(bone.parent?inverse(rotation(bone.parent)).multiply(q):q)
}
function align(from,to){
  return Q().setFromUnitVectors(from.clone().normalize(),to.clone().normalize())
}

export function fitPauldron(b,s){
  // Floating pauldrons follow the clavicle, not the upper arm's axial spin.
  const pad=rotation(b.BoneSpine02).slerp(rotation(b['BoneShoulder'+s]),.45)
  orient(b['Shoulder_'+s],pad.multiply(turn(Y,s==='R'?-.074:.074)))
}

class PoseSource {
  constructor(root,leg){
    this.root=root
    const b=this.b=readAnatomy(root)
    this.length=position(b.BoneLegR).distanceTo(position(b.BoneCalfR))+
      position(b.BoneCalfR).distanceTo(position(b.BoneFootR))
    this.gain=(leg.thigh+leg.shin)/this.length
    this.flatAnkle=.09*root.scale.y*this.gain
  }
  point(name){
    return position(this.b[name]).sub(position(this.root)).multiplyScalar(this.gain)
  }
  q(name){return rotation(this.b[name])}
  axis(name){return rotate(this.q(name),X)}
}

// Preserve both lengths even with A3's wider shoulder span. The source elbow
// chooses the bend plane. At ground contact rotate around the shoulder-wrist
// chord to keep the elbow above the floor without telescoping the arm.
export function bendAt(shoulder,goal,hint,side,a,b,floor=-Infinity){
  const axis=goal.clone().sub(shoulder)
  const d=clamp(axis.length(),Math.abs(a-b)+.001,a+b-.00001)
  axis.normalize()
  const along=(d*d+a*a-b*b)/(2*d),radius=Math.sqrt(Math.max(0,a*a-along*along))
  const center=shoulder.clone().addScaledVector(axis,along)
  const pole=hint.clone().sub(center).projectOnPlane(axis)
  if(pole.lengthSq()<1e-8)pole.copy(side).projectOnPlane(axis)
  const elbow=center.clone().addScaledVector(pole.normalize(),radius)
  const vertical=Y.clone().projectOnPlane(axis)
  if(elbow.y<floor&&vertical.lengthSq()>.00001){
    const lift=Math.min(radius,(floor-center.y)/vertical.length())
    const lateral=V().crossVectors(axis,vertical.normalize())
    if(lateral.dot(side)<0)lateral.negate()
    elbow.copy(center).addScaledVector(vertical,lift)
      .addScaledVector(lateral,Math.sqrt(Math.max(0,radius*radius-lift*lift)))
  }
  return elbow
}

export function armPose(source,b,s,length){
  const shoulder=position(b['BoneArm'+s])
  const elbow=shoulder.clone().addScaledVector(source.axis('BoneArm'+s),length.upper)
  const wrist=elbow.clone().addScaledVector(source.axis('BoneForeArm'+s),length.forearm)
  const side=rotate(rotation(b.BoneSpine02),X).multiplyScalar(s==='R'?-1:1)
  return {s,shoulder,elbow,wrist,side,hand:source.q('BoneHand'+s),length}
}

function aimLink(b,source,name,from,to){
  const q=source.q(name).multiply(legAxes)
  const swing=align(rotate(q,down),to.clone().sub(from))
  orient(b[name],swing.multiply(q))
}

function fitArm(b,source,arm,goal,handQ,clearance){
  const {s,shoulder,elbow:hint,side}=arm
  const elbow=bendAt(shoulder,goal,hint,side,arm.length.upper,arm.length.forearm,clearance)
  aimLink(b,source,'BoneArm'+s,shoulder,elbow)
  aimLink(b,source,'BoneForeArm'+s,elbow,goal)
  orient(b['BoneHand'+s],handQ)
  fitPauldron(b,s)
}

function gripPose(live,fall){
  const mount=live.root.getObjectByName('Ref_Weapon')
  if(!mount)throw Error('本地动作缺少右手武器挂点')
  const barrel=rotate(rotation(mount),Z)
  // Close the stock toward the right shoulder, leaving the thicker muzzle
  // clear of the left pauldron. Never reuse the reference gun's dimensions.
  const carry=Q().setFromEuler(new T.Euler(.15,Math.atan2(barrel.x,barrel.z)-.17,-.075,'YXZ'))
  const right=inverse(live.q('BoneHandR')).multiply(carry)
  const left=inverse(fall.q('BoneHandL')).multiply(fall.q('BoneHandR')).multiply(right)
  return {right,left,weapon:mount}
}

// The butt pad on the 08 rifle is centred at (0, .128, -.32) in weapon.mjs.
// Register the stock against the inside edge of the raised pauldron. The
// receiver and both grips then move as a unit along the animated firing axis.
const stock=V(0,.128,-.32)
export function aimedGrip(shoulder,gun,travel){
  const seat=V(.128,.056,.194+clamp(travel,-.055,.012))
  return rotate(gun,seat.add(grip.R).sub(stock)).add(shoulder)
}

function extension(source,gun){
  return source.point('BoneHandR').sub(source.point('BoneArmR')).dot(rotate(gun,Z))
}

export class ReboundMarine {
  root=new T.Group()
  constructor(asset,reference,fitting=null){
    this.fitting=fitting
    this.leg=fitting?.leg??legLength
    this.arm=fitting?.arm??armLength
    this.grips=fitting?.grips??grip
    this.live=reference.live
    this.run=new PoseSource(reference.live.root,this.leg)
    this.death=new PoseSource(reference.fall.root,this.leg)
    this.mount=gripPose(this.run,this.death)
    if(fitting){
      this.root=fitting.root
      this.rig=fitting.bones.Root
      this.b=fitting.bones
      this.bottom=fitting.bottom
    }else this.bindA3(asset)
    const bones=this.b
    this.core=[bones.BoneWaist,bones.BoneSpine02,bones.BoneHead]
    for(const s of sides)for(const k of ['BoneLeg','BoneCalf','BoneFoot','Shoulder_'])
      this.core.push(bones[k+s])
  }
  bindA3(asset){
    const {rig,bones}=defineRig()
    this.rig=rig
    this.b=bones
    const skin=bindSuit(asset,bones)
    this.bottom=contactSurface(skin,asset.glass)
    const {suit,visor}=asset.palette(0)
    const mesh=this.body=new T.SkinnedMesh(skin.geometry,suit)
    mesh.bindMode=T.DetachedBindMode
    mesh.bind(new T.Skeleton(skin.joints,skin.joints.map(()=>new T.Matrix4())),new T.Matrix4())
    mesh.frustumCulled=false
    mesh.castShadow=mesh.receiveShadow=true
    const lens=this.lens=new T.Mesh(asset.glass,visor)
    lens.matrixAutoUpdate=false
    this.root.add(mesh,lens)
    // A3's shield is a forearm fitting. It stays attached after the supporting
    // hand releases the barrel, even if the reference has a loose shield prop.
    const normal=V(.8,0,-.6),up=V(.6,0,.8)
    bones.Shield_L.position.copy(normal).multiplyScalar(.228)
      .addScaledVector(down,.42*armLength.forearm).addScaledVector(up,.055)
    bones.Shield_L.quaternion.copy(basis(Y,up,normal))
  }
  torso(source){
    const b=this.b
    const left=source.point('BoneLegL'),right=source.point('BoneLegR')
    b.Root.position.copy(left).lerp(right,.5)
    b.Root.quaternion.copy(source.q('Root'))
    const lateral=left.clone().sub(right).normalize()
    const forward=V().crossVectors(lateral,source.axis('BoneWaist').negate()).normalize()
    orient(b.BoneWaist,basis(lateral,V().crossVectors(forward,lateral),forward))
    for(const name of ['BoneSpine01','BoneSpine02'])orient(b[name],source.q(name).multiply(spineAxes))
    orient(b.BoneHead,source.q('BoneHead').multiply(turn(X,-.305)))
    const waist=inverse(rotation(b.BoneWaist))
    const halfHip=b.BoneLegL.position.x
    const pivot=source.axis('BoneHipL').add(source.axis('BoneHipR')).applyQuaternion(waist).multiplyScalar(-halfHip*.5)
    for(const s of sides){
      // Both hip sockets pivot from the waist. Re-centre their shared origin
      // so their actual ends, not the inner pivots, straddle the root.
      const hip=b['BoneHip'+s]
      const axis=source.axis('BoneHip'+s).applyQuaternion(waist)
      hip.quaternion.copy(align(s==='R'?V(-1,0,0):X,axis))
      hip.position.copy(pivot)
      if(this.fitting)hip.position.x+=(s==='R'?-1:1)*.107*(this.fitting.width??1)
      const clavicle=b['BoneShoulder'+s]
      const direction=source.axis('BoneShoulder'+s).applyQuaternion(inverse(rotation(b.BoneSpine02)))
      clavicle.quaternion.copy(align(s==='R'?V(-1,0,0):X,direction))
      for(const part of ['BoneLeg','BoneCalf','BoneFoot']){
        const name=part+s
        orient(b[name],source.q(name).multiply(part==='BoneFoot'?bootAxes:legAxes))
      }
      fitPauldron(b,s)
      this.fitting?.pad?.(s)
    }
  }
  ground(source,fall){
    const b=this.b
    this.rig.updateMatrixWorld(true)
    // Use the reference ankle clearance during flight. During the fall the
    // support can move from feet to knees, breastplate, shoulder or helmet.
    let clearance=Infinity
    for(const s of sides){
      const foot=b['BoneFoot'+s]
      const sole=position(foot).y-this.bottom(foot)
      const lift=source.point('BoneFoot'+s).y-source.flatAnkle+(this.leg.sole??.205)-sole
      clearance=Math.min(clearance,lift)
    }
    const y=Math.min(...this.core.map(this.bottom))
    // A raised ankle no longer implies flight once a knee or the torso is
    // down. Preserve positive source lift only above the first knee contact.
    if(fall)clearance=Math.min(clearance,y,...sides.map(s=>this.bottom(b['BoneCalf'+s])-.025))
    b.Root.position.y+=Math.max(0,clearance)-y
    this.rig.updateMatrixWorld(true)
  }
  // Capture the two planting points at the beginning of the firing stance,
  // even if the first request is a seek to mid-burst. Don't integrate recoil
  // across frames: scrubbing, pausing and looping must give the same pose.
  prepareShot(seconds,key='Attack'){
    this.live.sample(key,0)
    this.torso(this.run)
    const feet={}
    for(const s of sides){
      const boot=this.b['BoneFoot'+s]
      const forward=rotate(rotation(boot),Z)
      const q=turn(Y,clamp(Math.atan2(forward.x,forward.z),-.97,.97))
      orient(boot,q)
      const target=position(boot)
      target.y-=this.bottom(boot)
      feet[s]={q,target}
    }
    this.stance={key,feet,extension:extension(this.run,rotation(this.mount.weapon))}
    this.live.sample(key,seconds)
  }
  brace(){
    const {feet}=this.stance,b=this.b
    const {thigh,shin}=this.leg
    // Keep the staggered soles on the deck as the shot rocks the pelvis.
    for(const s of sides){
      const hip=position(b['BoneLeg'+s]),{target}=feet[s]
      const span=(thigh+shin-.003)**2-(target.x-hip.x)**2-(target.z-hip.z)**2
      b.Root.position.y+=Math.min(0,target.y+Math.sqrt(Math.max(0,span))-hip.y)
    }
    for(const s of sides){
      const {q,target}=feet[s],hip=position(b['BoneLeg'+s])
      const knee=bendAt(hip,target,position(b['BoneCalf'+s]),rotate(q,Z),thigh,shin)
      aimLink(b,this.run,'BoneLeg'+s,hip,knee)
      aimLink(b,this.run,'BoneCalf'+s,knee,target)
      orient(b['BoneFoot'+s],q)
    }
  }
  arms(source,release,firing){
    const b=this.b
    const right=armPose(source,b,'R',this.arm),left=armPose(source,b,'L',this.arm)
    const gun=firing?rotation(this.mount.weapon):right.hand.clone().multiply(this.mount.right)
    const wrist=firing?(this.fitting?.aim(source,gun)??
      aimedGrip(right.shoulder,gun,extension(source,gun)-this.stance.extension)):right.wrist.clone()
    // The long barrel cannot follow a hand through the deck. Trim its pitch
    // at the floor first, then solve the wrist against the actual gun mesh.
    const dir=rotate(gun,Z)
    const y=clamp(dir.y,clamp((.105-wrist.y)/1.16,-1,.8),clamp((wrist.y-.09)/.36,.05,1))
    if(y!==dir.y){
      const target=V(dir.x,0,dir.z).setLength(Math.sqrt(1-y*y))
      target.y=y
      gun.premultiply(align(dir,target))
    }
    const spacing=rotate(gun,this.grips.L.clone().sub(this.grips.R))
    const reach=this.arm.upper+this.arm.forearm-.0001
    // Project both grips into the arms' common reach before solving elbows.
    if(release<1){
      const center=left.shoulder.clone().sub(spacing)
      const fit=wrist.clone()
      for(let i=0;i<5;i++){
        fit.sub(center).clampLength(0,reach).add(center)
        fit.sub(right.shoulder).clampLength(0,reach).add(right.shoulder)
      }
      wrist.lerp(fit,1-release)
    }
    const place=(arm,goal,q,prop)=>{
      this.fitting?.elbow(arm,release)
      let floor=.177
      for(let i=0;i<4;i++){
        fitArm(b,source,arm,goal,q,floor)
        this.fitting?.pad(arm.s)
        if(arm.s==='L')this.fitting?.guard(release)
        b['BoneArm'+arm.s].updateWorldMatrix(true,true)
        const contact=Math.min(this.bottom(prop),this.bottom(b['Forearm_'+arm.s]??b['BoneForeArm'+arm.s]),
          arm.s==='L'?this.bottom(b.Glove_L??b.BoneHandL):Infinity)
        if(contact>=-.0001)break
        goal.y-=contact+.0001
        floor-=contact*.56
      }
    }
    place(right,wrist,gun,b.Rifle)
    const support=position(b.BoneHandR).add(spacing).lerp(left.wrist,release)
    const hand=gun.clone().slerp(left.hand.multiply(this.mount.left),release)
    place(left,support,hand,b.Shield_L)
  }
  sample(key,seconds){
    const fall=key==='Death',firing=key==='Attack'
    const source=fall?this.death:this.run
    if(firing&&!this.stance)this.prepareShot(seconds)
    this.torso(source)
    if(firing)this.brace()
    else this.ground(source,fall)
    this.arms(source,fall?smoothstep(seconds,.045,.225):0,firing)
    this.rig.updateMatrixWorld(true)
    if(this.fitting)return
    this.lens.matrix.copy(this.b.BoneHead.matrixWorld)
    this.lens.matrixWorldNeedsUpdate=true
  }
  dispose(){
    if(this.fitting)return this.fitting.dispose()
    this.body.skeleton.dispose()
    this.body.geometry.dispose()
    this.root.removeFromParent()
    this.root.clear()
  }
}
