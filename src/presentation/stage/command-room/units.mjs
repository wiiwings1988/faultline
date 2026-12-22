// PLACEHOLDER_SC2. Lobby-only StoryMode rigs, high templar and medivac.
import * as T from 'three'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import {firebat} from './firebat.mjs'

export const factions={
  terran:  {name:'人类',unit:'火蝠',height:24.1,glow:0xffa540},
  zerg:    {name:'异虫',unit:'刺蛇',height:24.8,glow:0xff5320},
  protoss: {name:'星灵',unit:'高阶圣堂武士',height:22.8,glow:0x41e9ff},
}
const {smoothstep}=T.MathUtils

function story(asset,race,mixers){
  const root=cloneRig(asset.scene)
  const mixer=new T.AnimationMixer(root)
  mixers.push(mixer)
  const snake=race==='zerg'
  const clipNames=snake?['Stand','Stand 01','Stand 02','Stand Work']:['Stand','Stand 01','Stand Channel','Spell']
  const run=clipNames.map(name=>mixer.clipAction(asset.animations.find(c=>c.name===name)).play())
  const head=root.getObjectByName(snake?'Head':'Bone_Head')
  const jaw=snake?root.getObjectByName('Jaw'):null
  const handles=[head,jaw].filter(Boolean).map(bone=>({bone,previous:bone.quaternion.clone()}))
  function pose(t,attention,attack){
    const u=(t+1.3)%13.4
    const b=.68*smoothstep(u,2.2,3.3)*(1-smoothstep(u,6.4,7.6))
    const c=.48*smoothstep(u,8.3,9.1)*(1-smoothstep(u,11.9,13.4))
    const f=snake?attack*.59:attack*.67
    const weights=[(1-b-c)*(1-f),b*(1-f),c*(1-f),f]
    for(const {bone,previous} of handles)bone.quaternion.copy(previous)
    run.forEach((action,i)=>{
      action.time=t%action.getClip().duration
      action.setEffectiveWeight(weights[i]||0)
    })
    mixer.update(0)
    for(const {bone,previous} of handles)previous.copy(bone.quaternion)
    if(head)head.rotateY(.054*attention+.025*Math.sin(t*1.63))
    if(jaw)jaw.rotateX(.046*Math.sin(t*2.3)+.155*attack)
  }
  return {root,pose}
}

export function createUnit(library,race,computeLiveSkinnedBounds,mixers){
  const actor=race==='terran'?firebat(library.terran,mixers,library.finish):story(library[race],race,mixers)
  const {root}=actor,spec=factions[race]
  const group=new T.Group(),mount=new T.Group()
  group.add(mount);mount.add(root)
  const clipping=new T.Plane(new T.Vector3(0,1,0),0)
  const eyeLights=[]
  root.traverse(n=>{
    if(!n.isMesh)return
    const m=n.material=actor.coat?actor.coat(n):n.material.clone()
    n.frustumCulled=false
    for(const key of ['map','normalMap','metalnessMap','roughnessMap','emissiveMap'])if(m[key])m[key].anisotropy=4
    m.clippingPlanes=[clipping]
    m.clipShadows=true
    n.castShadow=n.receiveShadow=!m.transparent
    if(m.transparent){m.depthWrite=false;if(/energy/i.test(m.name))m.blending=T.AdditiveBlending}
    if(!actor.coat&&m.isMeshStandardMaterial){
      m.envMapIntensity=1.02
      m.emissiveIntensity=1.17
      if(m.normalMap)m.normalScale.multiplyScalar(1.13)
      if(race==='zerg'&&/eye/i.test(m.name)){m.emissive.setHex(0xff9c2a);eyeLights.push(m)}
      if(race==='protoss'&&/energy/i.test(m.name))eyeLights.push(m)
      if(!m.transparent){
        // Subtle grazing light on armour and carapace, independent of the
        // original material maps and the skin's bind pose.
        m.onBeforeCompile=shader=>{
          shader.uniforms.gantryRim={value:new T.Color(0x58bdff)}
          shader.fragmentShader='uniform vec3 gantryRim;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
            float graze=pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.7);
            outgoingLight+=gantryRim*graze*(.085+.26*smoothstep(.05,.9,abs(normal.x)));
            #include <opaque_fragment>`)
        }
        m.customProgramCacheKey=()=>'bay-edge'
      }
    }
  })
  actor.pose(0,0,0)
  const box=computeLiveSkinnedBounds(root)
  if(!box||box.isEmpty())throw Error('无法读取'+spec.unit+'的站姿')
  const center=box.getCenter(new T.Vector3())
  const scale=spec.height/(box.max.y-box.min.y)
  mount.scale.setScalar(scale)
  mount.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale*(race==='zerg'?.58:1))
  const yaw=(race==='protoss'?.26:race==='zerg'?.63:-.26)
  function update(t,p,attention,attack,turn,baseY){
    group.visible=p>.001
    if(!group.visible)return
    const q=race==='terran'?t:t*.97
    actor.pose(q,attention,attack)
    // No flat scaling of the actor. Lift and emergence are actual world-space
    // displacements. The warp plane moves through a full-height skinned model.
    const lift=smoothstep(p,.025,.74)
    const emerge=smoothstep(p,.12,.72)
    const arrive=race==='terran'?lift:race==='zerg'?emerge:smoothstep(p,.18,.72)
    const brake=race==='terran'&&p>.735?Math.exp(-(p-.735)*18)*Math.sin((p-.735)*39):0
    const rise=race==='protoss'?0:-(1-arrive)*(spec.height+2)
    group.position.y=rise+.19*brake+(race==='protoss'?1.43+.44*Math.sin(t*1.36)+attack*.65:0)
    group.rotation.y=yaw+turn-(1-arrive)*.43+attack*.22
    group.rotation.z=-(.034*attack+.013*attention)
    group.position.x=(.28*attention+1.28*attack)
    if(race==='protoss'){
      clipping.normal.set(0,-1,0)
      clipping.constant=baseY-.12+arrive*(spec.height+3.8)
    }else{
      clipping.normal.set(0,1,0);clipping.constant=.06-baseY
    }
    for(const m of eyeLights)m.emissiveIntensity=1.42+.4*Math.sin(q*2.7)+1.7*attack
  }
  return {group,update}
}
