// PLACEHOLDER_SC2. The original T1 infested rig belongs to this lobby visit.
// Frame and pose follow tools/art/lobby-kerrigan/reference-hd-01{,-detail}.png.
import * as T from 'three'
import {MeshPhysicalNodeMaterial,MeshStandardNodeMaterial} from 'three/webgpu'
import {abs, dot, mix, positionGeometry, sin as wave, smoothstep, texture, uniform, vec3, vec4} from 'three/tsl'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import {safeMaterialColor} from '../../models/tsl-node-material.mjs'
import {queenFace} from './kerrigan-face.mjs'
import {createSwarm} from './kerrigan-swarm.mjs'
import {createGate} from './kerrigan-gate.mjs'
import {createTalons} from './kerrigan-talons.mjs'
import {createTendrils} from './kerrigan-tendrils.mjs'

const {sin,cos}=Math
const liftAxis=new T.Vector3(0,1,0)

// Keep the texture objects owned by RoomResources. The mip streamer upgrades
// them in place, including the second UV set on the hair occlusion layer.
function surface(base,veinLight,eyeLight){
  if(base.name==='eyes'){
    const eyes=new MeshStandardNodeMaterial({name:base.name,map:base.map,
      normalMap:base.normalMap,roughness:.27,metalness:0,envMapIntensity:.23})
    const p=positionGeometry
    // Focus both irises just inside the centre of the orbital opening. A
    // dark pupil and a hard scarlet rim stay distinct under the sky flashes.
    const x=abs(p.x).sub(.01335).div(.0036),y=p.y.sub(.7365).div(.0034)
    const radius=x.pow2().add(y.pow2())
    const iris=smoothstep(.59,1.28,radius).oneMinus()
    const ring=smoothstep(.04,.28,abs(radius.sub(.41))).oneMinus()
    const pupil=smoothstep(.06,.19,x.pow2().mul(2.25).add(y.pow2()))
    const glint=dot(texture(base.emissiveMap).rgb,vec3(.27,.41,.32))
    const spark=x.add(.29).pow2().add(y.sub(.26).pow2()).mul(-29).exp()
    eyes.color.setRGB(.51,.105,.15)
    eyes.emissiveNode=vec3(.19,.001,.002).add(iris.mul(vec3(1.62,.011,.006)))
      .add(ring.mul(vec3(1.24,.054,.009))).add(glint.mul(vec3(2.17,.043,.012)))
      .mul(pupil.mul(.92).add(.08)).add(spark.mul(vec3(1.86,.61,.28))).mul(eyeLight)
    return eyes
  }
  if(base.name==='sm_ki_matHair'){
    const m=base.clone()
    m.metalness=0
    m.roughness=.78
    m.normalScale.setScalar(.66)
    m.aoMapIntensity=.74
    m.envMapIntensity=.21
    m.color.setRGB(.21,.24,.46)
    return m
  }
  // Muted violet plates, cooler on the smooth tissue. Retain the lighter
  // bony ridges, tangent detail and original emissive veins of both sheets.
  const m=new MeshPhysicalNodeMaterial({
    name:base.name,side:base.side,map:base.map,normalMap:base.normalMap,
    roughnessMap:base.roughnessMap,aoMap:base.aoMap,aoMapIntensity:.81,
    emissiveMap:base.emissiveMap,emissive:0xbf76ff,envMapIntensity:.26,
    metalness:.21,roughness:.645,ior:1.39,clearcoat:.19,clearcoatRoughness:.32,
    clearcoatNormalMap:base.normalMap,
  })
  m.normalScale.setScalar(.92)
  m.clearcoatNormalScale.setScalar(.42)
  const c=safeMaterialColor()
  const luma=dot(c.rgb,vec3(.3,.59,.11))
  const membrane=smoothstep(.006,.065,c.b.sub(c.g))
  const plate=mix(c.rgb.mul(vec3(.58,.68,.91)),luma.mul(vec3(.79,.79,.86)),.63)
  const violet=mix(plate,luma.mul(vec3(.76,.34,1.29)),membrane)
  m.colorNode=vec4(violet.mul(vec3(.51,.45,.53)),c.a)
  // The same material covers legs and wings. Restrict the streaks to the
  // outside of the thighs and to the forearms, in bind space before skinning.
  const p=positionGeometry, x=abs(p.x)
  const legs=base.name==='sm_ki_matLegsWings'
  const u=legs?p.y:x
  const cross=legs?x.sub(.041).sub(u.sub(.335).mul(.102)):p.y.add(x.mul(.721)).sub(.708)
  const region=legs?smoothstep(.191,.26,u).mul(smoothstep(.41,.459,u).oneMinus()).mul(smoothstep(.005,.021,p.z))
    :smoothstep(.156,.19,u).mul(smoothstep(.218,.25,u).oneMinus())
  const seam=cross.add(wave(u.mul(131)).mul(.0017)).add(wave(u.mul(301)).mul(.0012))
  const phase=u.mul(1040).add(cross.mul(536)).add(wave(p.z.mul(402)).mul(1.8)).add(wave(u.mul(327)).mul(1.27))
  const fissures=smoothstep(.0001,.0023,abs(seam)).oneMinus()
    .mul(smoothstep(.12,.94,wave(phase)).mul(.95).add(.05))
    .mul(smoothstep(-.66,.64,wave(u.mul(181))).mul(.74).add(.26))
  const halo=smoothstep(.001,.008,abs(seam)).oneMinus().mul(.024)
  const energy=region.mul(fissures.add(halo)).mul(veinLight)
  m.emissiveNode=texture(base.emissiveMap).rgb.mul(vec3(.21,.07,.39))
    .add(vec3(.38,.128,.82).mul(energy))
  return m
}

function wing(get,s){
  const base=get('wing_01'), spar=get('wing_02'), knuckle=get('wing_03')
  // Turn the paired struts edge-on without changing where the wing ends.
  const roll=new T.Quaternion().setFromAxisAngle(knuckle.position.clone().normalize(),s*.82)
  const unroll=roll.clone().invert()
  const blades=['A','B','C'].map(name=>['01','02','03'].map(n=>get('wingtip'+name+'_'+n)))
  return (t,breath,power)=>{
    const flare=.021*breath+.013*sin(t*.88+s*.4)+.052*power
    base.rotation.set((s<0?.48:.23)+.022*breath,-s*((s<0?-.19:.63)+flare),0)
    spar.quaternion.setFromAxisAngle(liftAxis,-s*((s<0?.49:.532)+.016*cos(t*1.19+.27*s))).multiply(roll)
    // Counter-rotate the knuckle so the long blades hang down and curl in.
    knuckle.quaternion.setFromAxisAngle(liftAxis,s*((s<0?1.77:1.27)+.6*flare)).premultiply(unroll)
    blades.forEach(([a,b,c],i)=>{
      const lag=t*1.23-i*.38+s*.24
      a.rotation.set(.055*sin(lag),-s*(.25+.125*i-.046*sin(lag)-.052*power),0)
      b.rotation.y=s*(.035+.047*sin(lag-.56))
      c.rotation.set(.058*sin(lag-1.1),-s*(.106+.046*sin(lag-.87)),0)
    })
  }
}

function sidePose(bone,side,s){
  const get=name=>bone(name,side)
  const spread=wing(get,s)
  const hip=get('leg_hip'), knee=get('leg_knee')
  const ankle=get('leg_ankle'), ball=get('leg_ball')
  hip.scale.set(1.21,1.05,1.07)
  hip.rotation.y=s*.005
  knee.rotation.y=-s*.016
  return (t,breath,power,clench)=>{
    spread(t,breath,power+.42*clench)
    // Point the feet, keeping the legs close with the left knee slightly ahead.
    hip.rotation.x=-.084-.068*s+.019*sin(t*1.15+.7*s)
    knee.rotation.x=.122+.041*s+.027*cos(t*1.15+.7*s)
    // T1's long instep is already steep, but the toes are planted flat.
    // Share plantar flexion across both joints and let the toes trail the lift.
    ankle.rotation.x=.43+.017*s+.012*breath+.026*power
    ball.rotation.x=.57+.019*s+.016*sin(1.26*t-.96+.19*s)
  }
}

// Add lift to the upper lip and release the jaw just enough for a narrow
// gap. A mixer layer keeps offsets relative to each expression, not the
// previous frame. All translations are local to the original facial rig.
function effort(bone,mixer){
  const tracks=[]
  function move(name,side,x,y,z){
    const joint=bone(name,side)
    tracks.push(new T.VectorKeyframeTrack(joint.name+'.position',[0],[x,y,z]))
  }
  const jaw=bone('jaw_01')
  const open=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),.081)
  tracks.push(new T.QuaternionKeyframeTrack(jaw.name+'.quaternion',[0],open.toArray()))
  move('faceMid_mouthTop','M',0,.001,-.0027)
  move('faceLower_mouthBtm','M',0,.001,.001)
  move('face_eyeBrow','M',0,.002,.004)
  for(const side of ['L','R']){
    const s=side==='L'?1:-1
    move('faceMid_mouthTop01',side,.0015*s,0,-.0043)
    move('faceMid_mouthTop02',side,.0018*s,0,-.001)
    move('faceMid_mouthBtm02',side,.0018*s,0,-.0016)
    move('face_snarl',side,0,.0013,-.0037)
    move('face_underEye',side,0,.001,-.002)
    move('face_eyeBrow01',side,-.0038*s,.003,.0091)
    move('face_eyeBrow02',side,-.003*s,.001,.0016)
    move('face_eyeBrow03',side,.0008*s,.001,-.0019)
  }
  return mixer.clipAction(new T.AnimationClip('Brace',1,tracks,T.AdditiveAnimationBlendMode)).play()
}

function kerrigan(asset,mixers){
  const root=cloneRig(asset.scene), mixer=new T.AnimationMixer(root)
  mixers.push(mixer)
  function bone(part,side='M'){
    const node=root.getObjectByName('KRI_'+part+'_'+side+'_SkinPoint')
    if(!node)throw Error('凯瑞甘骨骼缺失 '+part+' '+side)
    return node
  }
  const chest=bone('spine_04'), neck=bone('neck_01'), head=bone('head_01')
  const hair=bone('hair_parent')
  // Fixed scalp attachment for the raised chin. Free hair follows the air.
  hair.rotation.set(.194,-.048,0)
  const waist=bone('spine_02')
  const left=sidePose(bone,'L',1),right=sidePose(bone,'R',-1)
  const gaze=mixer.clipAction(T.AnimationClip.findByName(asset.animations,'SeriousEyes')).play()
  const frown=mixer.clipAction(T.AnimationClip.findByName(asset.animations,'AngryEyes')).play()
  const blink=mixer.clipAction(T.AnimationClip.findByName(asset.animations,'Eye Blink')).play()
  const tension=effort(bone,mixer)
  const eyeLight=uniform(1),veinLight=uniform(.77)
  function pose(t,attention,power,heave,calm){
    // Absolute room time also drives offscreen warm-up and re-entry.
    const breath=sin(t*1.26), swell=.5+.5*sin(t*1.26-.47)
    const phase=(t+2.16)%8.6
    const blinkTime=phase/(blink.getClip().duration*.79)
    const close=T.MathUtils.smoothstep(blinkTime,0,.44)*(1-T.MathUtils.smoothstep(blinkTime,.51,1))*(1-heave)
    // Hold an unbroken stare through the heave, then open the lids
    // further against the lowered inner brows as the irises brighten.
    const surge=calm ? .32 : Math.max(heave,swell**5)
    const tremor=calm ? 0 : surge*sin(29*t)
    const clench=surge+.16*tremor
    const strain=Math.min(1,.965+.035*surge+.04*power)
    gaze.time=gaze.getClip().duration
    frown.time=frown.getClip().duration
    gaze.setEffectiveWeight(1-strain)
    frown.setEffectiveWeight(strain)
    // Eye Blink contains only lid tracks. Hold the apex with a partial mix
    // to squint, then close fully without dropping the brows or mouth.
    const lid=T.MathUtils.lerp(.096-.068*surge-.02*power,.998,close)
    eyeLight.value=(1.08+.46*surge+.29*power)*(1-.97*close)
    veinLight.value=.59+.14*swell+.31*power
    blink.time=.46*blink.getClip().duration
    blink.setEffectiveWeight(lid/(1-lid))
    tension.setEffectiveWeight(.91+.15*surge+.095*power)
    mixer.update(0)
    waist.rotation.set(.018,.19,-.078)
    chest.rotation.set(-.031-.023*breath-.028*power-.034*heave,-.303,-.16)
    neck.rotation.x=-.118-.013*breath-.024*surge+.006*tremor
    head.rotation.set(-.212+.014*attention-.038*power+.014*cos(.83*t),.084+.012*sin(.73*t),.302-.014*sin(.55*t))
    left(t,breath,power,clench)
    right(t,breath,power,clench)
    // Most of the breath is in the chest. Let the floating body settle
    // against the fixed hands at peak load, retaining the launch lift.
    const float=(.072*sin(1.26*t-.66)+.011*sin(2.52*t))*(1-.78*heave)
    return 2.08+float+.68*power
  }
  return {root,head,hair,pose,eyeLight,coat:mesh=>surface(mesh.material,veinLight,eyeLight)}
}

// The opening and the horizon have their own framing. Neither the old
// incubation floor nor the egg racks are present in the reference.
export function createQueenRoom(scene,library,sky,kits,mixers){
  const root=new T.Group()
  root.name='Queen of Blades'
  root.visible=false
  scene.add(root)
  const {chitin,portrait}=library.swarm
  chitin.wrapS=chitin.wrapT=T.RepeatWrapping
  chitin.anisotropy=4
  chitin.needsUpdate=true
  const march=createSwarm(root,sky,library.swarm,mixers)
  const fill=new T.PointLight(0xe1deff,14.8,5.4,1.7)
  fill.position.set(-.06,21.9,3.36)
  const skylight=new T.DirectionalLight(0xfff5ef,1.15)
  skylight.position.set(-6,40,-22)
  skylight.target.position.set(0,18,0)
  root.add(fill,skylight,skylight.target)
  const queen=kerrigan(library.zerg,mixers)
  const rig=queen.root
  rig.scale.set(29.45,27.5,27.5)
  rig.position.x=.32
  root.add(rig)
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  rig.rotation.y=.06
  function pose(t,attention,order,heave=0){
    rig.position.y=queen.pose(t,attention,order,heave,reduced?.matches)
  }
  pose(0,.57,0)
  // SkinnedMesh refreshes bindMatrixInverse in updateMatrixWorld. Do this
  // before fitting the facial UVs, not after its first draw.
  rig.updateMatrixWorld(true)
  const gate=createGate(root,rig,kits.base('gate'))
  let hairMesh
  rig.traverse(mesh=>{
    if(!mesh.isMesh)return
    if(mesh.material.name==='sm_ki_matHair')hairMesh=mesh
    const m=mesh.material=mesh.material.name==='sm_ki_matHead'?queenFace(mesh,portrait,queen.eyeLight):queen.coat(mesh)
    for(const map of [m.map,m.normalMap,m.roughnessMap,m.aoMap])if(map)map.anisotropy=4
    mesh.frustumCulled=false
    mesh.castShadow=mesh.receiveShadow=true
  })
  const drift=createTendrils(root,queen.head,queen.hair,hairMesh)
  const blades=createTalons(root,rig,chitin)
  let entered,previous
  return {root,update(t,attention,order,_turn,camera){
    if(previous===undefined||t<previous||t-previous>.5)entered=t
    previous=t
    const age=t-entered
    const heave=reduced?.matches ? 0 : T.MathUtils.smoothstep(age,.14,.83)*(1-T.MathUtils.smoothstep(age,1.05,1.64))
    pose(t,attention,order,heave)
    gate(t,age,heave+.45*order,reduced?.matches)
    march(t,order,camera)
    drift(t,camera,order,reduced?.matches)
    blades(t,order)
  }}
}
