// PLACEHOLDER_SC2. Campaign ActorData actions, with native per-rig fallbacks
// for the extra skills. Long charge, teleport & form states use snapshot time.
import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {tunnelLength} from './abathur-motion.mjs'
import {campaignGait, TransportTracks} from './campaign-gait.mjs'

const cues = {
  marshal_q:['Spell'], marshal_w:['Stand Work Start','Stand Work'], marshal_r:['Talk'],
  bastion_q:['Attack 01'], bastion_w:['Stand Ready','Attack'], bastion_r:['Stand Right'],
  bastion_oq:['Morph','Spell'],
  shade_q:['Stand Work Start','Stand Work'], shade_w:['Spell'], shade_e:['Stand Ready'], shade_r:['Stand Work Start','Stand Work'],
  cinder_q:['Stand Work'], cinder_w:['Stand Right'], cinder_r:['Stand Work Start','Stand Work'],
  thorn_q:['Jump Start','Jump'], thorn_w:['Spell'], thorn_r:['Spell F','Stand Channel'],
  matron_q:['Spell A'], matron_w:['Spell B'], matron_e:['Spell C'], matron_r:['Burrow'],
  mind_q:['Stand Work Start','Stand Work'], mind_w:['Attack B'], mind_r:['Stand Work End'],
  ram_q:['Stand Work Start','Stand Work'], ram_w:['Stand Start'], ram_r:['Stand Morph'],
  vow_q:['Spell E'], vow_w:['Spell B'], vow_r:['Spell F Start','Spell F'],
  flicker_q:['Spell A'], flicker_w:['Attack 05'], flicker_r:['Stand Work Start','Stand Work'],
  oracle_q:['Attack 04'], oracle_w:['Attack 01'], oracle_e:['Attack 05'], oracle_r:['Stand Work Start','Stand Work'],
  weaver_q:['Stand Ready'], weaver_w:['Spell B'], weaver_r:['Stand Work End'],
  weaver_dq:['Attack'], weaver_dw:['Attack'],
}
const channels = {bastion_oq:'Spell',shade_r:'Stand Work',thorn_r:'Stand Channel',oracle_r:'Stand Work'}
const attacks = {
  scx_hero_mind:['Attack B'],scx_hyperion:['Spell A'],scx_leviathan:['Spell'],
  scx_hero_cinder:['Stand Right','Stand Left'],
}
const release = {
  thorn_q:['Jump End 01',.56], weaver_q:['Spell A End',.56],
  weaver_w:['Spell B',3], matron_r:['Unburrow',.6], vow_r:['Spell F',1.9],
}
const still = {key:'stand',names:['Stand','Stand 01']}
const walk = {key:'walk',names:['Walk','Walk 01','Walk A','Stand']}

// Walk can interrupt recovery, but never steal the seven-step skill movement.
const jumpSeconds = .35

// Only two heroes require a secondary mesh. Clone the armature, re-use the
// source texture and own the display material. No geometry mutation on death.
class CampaignAttachment {
  constructor(parent, gltf, cloneRig, broadcast, teamColor, applyProjection) {
    const rig = this.rig = cloneRig(gltf.scene, true)
    this.materials = new Set()
    const projection = broadcast ? new T.Color(0x45c6ff).lerp(teamColor,.18) : null
    rig.traverse(node => {
      if (!node.isMesh) return
      const src = node.material
      const map = src.emissiveMap ?? src.map
      const mat = broadcast
        ? new MeshBasicNodeMaterial({
            transparent:true,
            depthWrite:true,blending:T.NormalBlending,side:T.FrontSide,toneMapped:false,
          })
        : src.clone()
      if (broadcast) {
        applyProjection(mat,map,projection)
      }
      this.materials.add(mat)
      node.material = mat
      node.castShadow = false
      node.receiveShadow = !broadcast
      node.frustumCulled = false
    })
    rig.name = broadcast ? 'scx.command-projection' : 'scx.tunnel-soil'
    rig.visible = false
    rig.scale.setScalar(broadcast ? 61 : 34)
    rig.position.y = broadcast ? 64 : .15
    parent.add(rig)
    this.mixer = new T.AnimationMixer(rig)
    this.clips = gltf.animations
  }
  pose(action, dt, time, strength, side=0, phase=0, scale=0) {
    if (strength <= .005) {
      this.rig.visible = false
      this.previous = null
      return
    }
    if (action !== this.previous) {
      const clip = this.clips.find(c=>c.name===action)
      if (clip) {
        this.mixer.stopAllAction()
        this.mixer.clipAction(clip).reset().play()
      }
      this.previous = action
    }
    this.rig.visible = true
    this.mixer.update(dt)
    if (this.rig.name === 'scx.command-projection') {
      for (const mat of this.materials) mat.opacity = (.81+.055*Math.sin(time*28))*strength
      // The commander's broadcast faces the camera independently of turret
      // tracking. Pivot at the neck, not at the invisible cutscene floor.
      const yaw = -this.rig.parent.rotation.y
      this.rig.rotation.set(-.60,yaw,0,'YXZ')
      this.rig.position.set(28*Math.sin(yaw),66+Math.sin(time*3.3),28*Math.cos(yaw))
    } else {
      // The mesh is a single off-centre rock, not an animated soil ring.
      // Carry it backwards exactly as far as the body travels. Hide the
      // phase wrap under the ground so it never orbits or pops forward.
      const size = scale * strength * Math.sin(phase*Math.PI)
      if (size < .01) {
        this.rig.visible = false
        return
      }
      this.rig.scale.setScalar(size)
      this.rig.rotation.y = side < 0 ? Math.PI : 0
      this.rig.position.set(side*(.31*scale-.181*size), -.02*scale,
        (.5-phase)*tunnelLength*scale)
    }
  }
  dispose() {
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.rig)
    const skins = new Set()
    this.rig.traverse(n=>{if (n.isSkinnedMesh) skins.add(n.skeleton)})
    for (const skin of skins) skin.dispose()
    for (const m of this.materials) m.dispose()
    this.rig.removeFromParent()
  }
}

export class CampaignMotion {
  constructor(key) {
    this.key = key
    if(key==='scx_hero_cinder')this.tracks=new TransportTracks()
    this.attachmentKey = key === 'scx_hero_cinder' ? 'scx_broadcast' : key === 'scx_hero_mind' ? 'scx_burrow' : null
    this.reset()
  }
  reset() {
    this.last = null
    this.gait = campaignGait(this.key,walk)
    this.tracks?.reset()
    this.interrupted = ''
    this.movedAt = -Infinity
    this.ignoreFlash = false
    this.until = this.after = -Infinity
    this.jumpAt = -Infinity
    this.requested = false
    this.burrowing = 0
    this.broadcasting = 0
    if (this.attachment) this.attachment.rig.visible = false
    if (this.secondRidge) this.secondRidge.rig.visible = false
  }
  release(id, time) {
    if (!id?.startsWith('scx_')) return
    this.interrupted = ''
    if (id==='scx_thorn_q') this.jumpAt = time
    if (['scx_thorn_q','scx_vow_q','scx_weaver_q','scx_flicker_q','scx_flicker_w','scx_matron_r'].includes(id)) {
      this.gait?.breakTravel()
    }
    this.last = id.slice(4)
    this.after = time
    this.until = time + (release[this.last]?.[1] ?? .33)
  }
  select(e, time, fireAt, cursor) {
    if (this.key === 'scx_hero_ram' && e.spell === 'Jump') {
      if (time-this.jumpAt > .5) this.jumpAt = time
      return {key:'cliff',names:['Jump','Jump Start'],once:true}
    }
    if (this.key==='scx_hero_thorn' && time-this.jumpAt < jumpSeconds) {
      return {key:'leap',names:['Jump'],clipRate:1.5}
    }
    if (e.heroView?.spinning && this.key==='scx_hero_weaver') {
      return {key:'channel:weaver_w',names:['Spell B']}
    }
    if (this.last==='weaver_q' && time-this.after < jumpSeconds) return {key:'rush',names:['Spell A']}
    const registered = e.spell?.split(':')[1]
    const current = registered?.startsWith('scx_') ? registered.slice(4) : ''
    const channel = e.spell?.startsWith('Channel:')
    if (!current || e.castWindup || channel) this.interrupted=''
    if (!e.firing || fireAt>this.movedAt) this.ignoreFlash=false
    if (this.gait?.walking(e) && !(this.last==='vow_q' && time-this.after < jumpSeconds)) {
      // A snapshot may keep the Spell / firing flag after control resumes.
      // Do not replay that tail if the player stops again immediately.
      this.interrupted=current
      this.until=-Infinity
      this.movedAt=time
      this.ignoreFlash=!!e.firing
      return this.gait.pose
    }
    const cast = current && current!==this.interrupted ? current : (time < this.until ? this.last : '')
    if (cast && cues[cast]) {
      const follow = !e.castWindup && !channel && this.last === cast && time >= this.after && time < this.until && release[cast]
      const [first,loop] = cues[cast]
      const name = follow ? follow[0] : (channel && channels[cast]) || first
      const once = !channel && !loop && cast !== 'weaver_w'
      return {key:'hero:'+cast+':'+name,names:[name,'Spell','Stand Work','Attack','Stand'],
        once,clipRate:channel?1:1.35,loopNames:!follow && name!==loop && loop ? [loop] : undefined}
    }
    if (e.moving) return this.gait?.pose ?? walk
    if (e.attackWindup || (e.firing && !this.ignoreFlash) || (fireAt>this.movedAt && time-fireAt < .34)) {
      const names = attacks[this.key]
      const variant = names?.[cursor%names.length]
      return {key:'attack'+(variant??''),clipRate:1.4*(e.attackRate??1),names:[variant??(e.aimAir?'Attack Superior':'Attack'),'Attack','Attack 01','Stand']}
    }
    return still
  }
  update(view, body, factory, cloneRig, e, dt, time, tint, applyProjection) {
    if (this.key==='scx_hero_ram' && e.spell==='Jump' && time-this.jumpAt > .5) this.jumpAt = time
    if (this.gait) {
      const scale = Math.abs(view.scale.z * body.scale.z)
      const rush = (this.last==='weaver_q' || this.last==='vow_q') && time-this.after < jumpSeconds
      this.gait.sample(e,dt,scale,rush || time-this.jumpAt < jumpSeconds || e.spell==='Jump')
      this.tracks?.sample(e,dt,scale)
    }
    if (this.key==='scx_hero_ram' || this.key==='scx_hero_thorn') {
      const t = T.MathUtils.clamp((time-this.jumpAt)/jumpSeconds,0,1)
      // Horizontal travel already belongs to the server's seven-step dash.
      body.position.y = 4*t*(1-t)*(this.key==='scx_hero_ram'?16:30)
      return
    }
    if (!this.attachmentKey) return
    if (!this.attachment) {
      const scene = factory.getResolvedGltf(this.attachmentKey)
      if (scene) {
        this.attachment = new CampaignAttachment(view, scene, cloneRig, this.key==='scx_hero_cinder',tint,applyProjection)
        if (this.key==='scx_hero_mind') this.secondRidge = new CampaignAttachment(view, scene, cloneRig, false,tint,applyProjection)
      } else if (!this.requested) {
        // A campaign unit can enter the scene before deferred prewarm is
        // released (manual clock and mid-fight visibility transitions).
        this.requested = true
        factory.loadGltf(this.attachmentKey,'live').catch(error=>console.warn('战役附属模型加载失败',this.attachmentKey,error))
      }
    }
    if (this.key === 'scx_hero_mind') {
      const moving = this.gait.walking(e)
      const scale = body.scale.z
      const phase = this.gait.phase
      // Rise from the actual depth, even on short stops or immediate casts.
      // The last third of the cinematic Unburrow is already above ground.
      this.burrowing = T.MathUtils.damp(this.burrowing, moving?1:0, moving?10:16, dt)
      body.position.y = scale*this.burrowing*(-.21+.02*Math.sin(phase*4*Math.PI))
      body.rotation.x = this.burrowing*.11
      const action = moving?'Burrow':'Unburrow'
      this.attachment?.pose(action,dt,time,this.burrowing,1,phase,scale)
      this.secondRidge?.pose(action,dt,time,this.burrowing,-1,(phase+.5)%1,scale)
    } else {
      const casting = e.spell?.includes('scx_cinder_') || time < this.until
      const active = casting || e.heroView?.auraIds?.includes('scx_cinder_e')
      this.broadcasting = T.MathUtils.damp(this.broadcasting,active?(casting?1:.68):0,12,dt)
      // The two cinematic Spell tracks split the hologram into three
      // displaced faces. Use the intact speaking pose for commands.
      const pose = casting ? 'Stand 01' : 'Stand'
      this.attachment?.pose(pose,dt,time,this.broadcasting)
    }
  }
  dispose() {
    this.tracks?.dispose()
    this.attachment?.dispose()
    this.secondRidge?.dispose()
    this.attachment = null
    this.secondRidge = null
  }
}
