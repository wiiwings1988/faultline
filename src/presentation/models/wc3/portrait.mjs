// PLACEHOLDER_WC3. Private GLB instances for the existing HUD receiver.
// Neither the battlefield nor its actor mixers are used as the camera subject.
import * as T from 'three'
import {colorForTeam} from '../../../domain/shared.ts'
import {displayColorForTeam} from '../../team-palette.ts'
import {WC3_UNIT_SPECS} from '../../../units/wc3-catalog.ts'
import {PkbPlayer} from '../../stage/wc3-effects/pkb-player.mjs'
import {wc3PkbIndex,wc3ModelPacks, wc3PortraitPacks} from './assets.ts'
import {disposeRig, loadWc3Pack} from './load.mjs'

export const wcPortraitProvider = {
  async load(loader,file){
    const asset=await loadWc3Pack(loader,file)
    if(wc3PkbIndex && file.includes('/portrait-')){
      asset.pkbLoader=loader
      asset.pkbKey=file.slice(file.lastIndexOf('/')+1,-3)
    }
    return asset
  },
  create:createWcPortrait, release:disposeRig, limit:6,
}

export function portraitPack(kind) {
  // Locust has no portrait in the supplied HD set. Its animated body fits
  // in a dedicated close-up. Disease Cloud is purely an emitter.
  return wc3PortraitPacks[kind] ?? (kind === 'wc3_uloc' ? wc3ModelPacks[kind] : undefined)
}

export function portraitForm(kind, entity) {
  const spec = WC3_UNIT_SPECS[kind]
  if (!spec) return ''
  const tags = spec.animationTags
  if (tags[0] === 'upgrade') return 'upgrade ' + tags[1]
  if (tags.includes('alternateex')) return 'alternateex'
  if (tags.includes('alternate') || spec.rawcode === 'Nrob' ||
      (spec.rawcode === 'Nalc' && entity?.heroView?.chemicalRage) ||
      (spec.rawcode === 'Hmkg' && entity?.heroView?.avatar) ||
      (spec.ancient && entity && !entity.uprooted)) return 'alternate'
  return ''
}

function clipsFor(animations, form) {
  const clips = animations.filter(clip=>clip.duration>0 && /^(portrait|stand|walk)\b/i.test(clip.name))
  const tag = clip => clip.name.toLowerCase().replace(/\s+/g,' ')
  const normal = clips.filter(c=>!/(alternate|upgrade)/.test(tag(c)))
  const alternate = clips.filter(c=>/\balternate\b/.test(tag(c)) && !tag(c).includes('alternateex'))
  const extended = clips.filter(c=>tag(c).includes('alternateex'))
  let pool=normal
  if (form==='alternateex' || form==='alternate') {
    // Some druids include both families. Do not alternate between their
    // different mesh sets as if they were two idle variants.
    const [first,second]=form==='alternateex' ? [extended,alternate] : [alternate,extended]
    pool=first.length ? first : second.length ? second : normal
  } else if (form) {
    const upgrade=clips.filter(c=>tag(c).includes(form))
    if (upgrade.length) pool=upgrade
  }
  const sort = (a,b) => tag(a).localeCompare(tag(b),'en',{numeric:true})
  const idle = pool.filter(c=>!tag(c).includes('talk')).sort(sort)
  const talk = pool.filter(c=>tag(c).includes('talk')).sort(sort)
  return {idle,talk}
}

// Camera keys in MDX are absolute millisecond timestamps; skeletal tracks
// in the GLB are relative to the selected clip. Interpolate the two offsets
// before lookAt, with the same blend weights used by the bones.
function readOffset(track, ms, vector, weight) {
  if (!track || weight<=0) return
  const keys=track.keys
  let lo=0,hi=keys.length-1
  while(lo<hi) {
    const mid=(lo+hi+1)>>>1
    if (keys[mid][0]<=ms) lo=mid
    else hi=mid-1
  }
  const a=keys[lo],b=keys[Math.min(lo+1,keys.length-1)]
  const f=track.step || b[0]===a[0] ? 0 : T.MathUtils.clamp((ms-a[0])/(b[0]-a[0]),0,1)
  vector.x+=T.MathUtils.lerp(a[2],b[2],f)*.375*weight
  vector.y+=T.MathUtils.lerp(a[3],b[3],f)*.375*weight
  vector.z+=T.MathUtils.lerp(a[1],b[1],f)*.375*weight
}

function studio(root, scene, tint) {
  const seen = new Set()
  root.traverse(node=>{
    if (!node.isMesh) return
    node.frustumCulled=false
    for (const m of [node.material].flat()) {
      if (seen.has(m)) continue
      seen.add(m)
      if (m.transparent) m.depthWrite=false
      if (m.aoMap) m.aoMapIntensity=.74
      if (m.normalMap) m.normalScale.multiplyScalar(.79)
      if (m.emissiveMap) m.emissiveIntensity=.93
      if (!m.map || !m.metalnessMap) continue
      // Same ORM alpha semantics as the Reforged field rig. This material
      // belongs to the radio and is never shared with a selected world unit.
      m.onBeforeCompile=shader=>{
        shader.uniforms.uPortraitDye=tint
        shader.fragmentShader='uniform vec3 uPortraitDye;\n'+shader.fragmentShader.replace(
          '#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
          #ifdef USE_METALNESSMAP
            float lightness=max(.14,dot(diffuseColor.rgb,vec3(.32,.52,.16))*1.72);
            diffuseColor.rgb=mix(diffuseColor.rgb,uPortraitDye*lightness,texelMetalness.a);
          #endif`)
      }
    }
  })
  const key=new T.DirectionalLight(0xffe2c8,2.15)
  const fill=new T.DirectionalLight(0xcae1ff,.83)
  const rim=new T.DirectionalLight(0xa6ceff,2.3)
  key.position.set(-2.2,2.8,4)
  fill.position.set(3,-.5,2)
  rim.position.set(1,2,-2)
  scene.add(new T.HemisphereLight(0xe6f3ff,0x9e7b70,1.35),key,fill,rim)
  scene.environmentIntensity=.62
  return rim
}

function frameMesh(root) {
  const box=new T.Box3().setFromObject(root,true)
  const target=box.getCenter(new T.Vector3())
  const radius=box.getSize(new T.Vector3()).length()*.5
  if (!(radius>0) || !Number.isFinite(radius)) throw Error('肖像没有可取景的几何体')
  const eye=target.clone().addScaledVector(new T.Vector3(.7,.32,1).normalize(),radius*3.6)
  return {eye:eye.toArray(),target:target.toArray(),fov:.76,near:radius*.01,far:radius*10}
}

const rims={wc_human:0x9dcaff,wc_orc:0xff9552,wc_undead:0x59eaff,wc_nightelf:0xbd94ff}

export function createWcPortrait(asset,ibl) {
  const {scene:root, animations}=asset
  const scene=new T.Scene()
  scene.add(root)
  const meta=root.userData.wcPortrait
  const shot=meta?.camera ?? frameMesh(root)
  const camera=new T.PerspectiveCamera(T.MathUtils.radToDeg(shot.fov),.8,Math.max(.001,shot.near),shot.far)
  const target=new T.Vector3(), tint={value:new T.Color()}
  const rim=studio(root,scene,tint)
  const mixer=new T.AnimationMixer(root)
  let player,subject,actors
  if(asset.pkbKey){
    player=new PkbPlayer(scene,asset.pkbLoader,true)
    const body={kind:asset.pkbKey,root,rig:root,pkbTint:tint.value}
    root.traverse(node=>{if(!body.skeleton && node.skeleton)body.skeleton=node.skeleton})
    subject={body,e:{id:0,hp:1},base:root}
    actors=new Map([[0,subject]])
    // Skin loading need not wait for the particles. The radio renderer
    // is independent of the field so each owns its own draw buffers.
    void player.prepare([asset.pkbKey])
  }
  let last=-1, owner, form, idle=[], talk=[], reply, replyStart=0, previousSpeaking=false, weight=0, count=0
  const bind=clip=>({action:mixer.clipAction(clip).play(),duration:clip.duration,start:meta?.starts[clip.name]??0})
  function layer(track,t,amount) {
    if (!track) return
    const local=t%track.duration
    track.action.time=local
    track.action.setEffectiveWeight(amount)
    const ms=track.start+local*1000
    readOffset(shot.eyeTrack,ms,camera.position,amount)
    readOffset(shot.targetTrack,ms,target,amount)
  }
  return {
    paint(renderer,time,id,team,speaking,_visor,poseTime,state) {
      if (owner!==id || form!==state.form || time<last) {
        mixer.stopAllAction()
        owner=id
        form=state.form
        const clips=clipsFor(animations,form)
        idle=clips.idle.map(bind)
        talk=clips.talk.map(bind)
        previousSpeaking=false
        reply=undefined
        weight=count=0
        last=-1
      }
      const dt=last<0 ? 1/60 : Math.min(.15,time-last)
      last=time
      if (speaking && !previousSpeaking && talk.length) {
        reply=talk[count++%talk.length]
        replyStart=time
      }
      previousSpeaking=speaking
      weight=T.MathUtils.damp(weight,reply && speaking ? 1 : 0,21,dt)
      camera.position.fromArray(shot.eye)
      target.fromArray(shot.target)
      for (const entry of idle) entry.action.setEffectiveWeight(0)
      for (const entry of talk) entry.action.setEffectiveWeight(0)
      const t=(poseTime ?? time)+Math.abs(id)*.327
      const turn=Math.floor(t/8)
      const accent=idle.length>1 ? idle[1+turn%(idle.length-1)] : undefined
      const phase=t%8
      const blend=accent ? T.MathUtils.smoothstep(phase,0,.3)*
        T.MathUtils.smoothstep(Math.min(accent.duration,8)-phase,0,.36) : 0
      layer(idle[0],t,(1-blend)*(1-weight))
      layer(accent,phase,blend*(1-weight))
      layer(reply,time-replyStart,weight)
      mixer.update(0)

      // For static assets only, breathe the lens slightly on the authored axis.
      const drift=idle.length ? 0 : Math.sin(t*.87)
      camera.zoom=.92 + .025*drift
      camera.lookAt(target)
      camera.updateProjectionMatrix()
      if (state.kind==='wc3_ntor') root.rotation.y=t*2.4
      rim.color.setHex(rims[state.race]??0x99bbff)
      rim.intensity=2.2+.22*Math.sin(t*1.23)+.38*weight
      tint.value.set(displayColorForTeam(team, colorForTeam(team)))
      scene.environment=ibl.texture ?? ibl.update(renderer,{style:'facility',weather:'clear'})
      if(player?.batch){
        const active=weight>.5?reply:blend>.5?accent:idle[0]
        subject.body.anim=active?.action
        subject.body.active=active?.action.getClip()
        camera.updateMatrixWorld(true)
        player.begin(camera,actors,time,null,true)
        player.finish()
      }
      renderer.render(scene,camera)
    },
    dispose() {
      mixer.stopAllAction()
      player?.dispose()
      mixer.uncacheRoot(root)
      disposeRig(asset)
    },
  }
}
