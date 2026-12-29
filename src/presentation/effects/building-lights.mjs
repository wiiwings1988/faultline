import {Color,MathUtils} from 'three'
import {SC2_TERRAN_STATS} from '../../units/sc2-terran.ts'
import {BuildingLightBatch,HALO,LAMP,SHAFT,SPILL} from './building-light-batch.mjs'
import {BuildingPower} from './building-power.mjs'
import {elevation} from '../stage/camera.mjs'

const {smoothstep}=MathUtils
const TAU=2*Math.PI
// Keep the halo fixed in projection as the joint rises and spins. Only
// the glint is displaced toward the camera; the point lamp stays on the joint.
const crownLift=8*Math.sin(elevation),crownDepth=8*Math.cos(elevation)
const emberCore=new Color(0xffd279)
// Match the same day/night transition as the directional rig. The lamps
// keep their own hue; only the local energy and visible glow change.
const nightBoost={terran:.34,protoss:.32,zerg:.26,wc_human:.38,wc_orc:.32,wc_nightelf:.42,wc_undead:.32}
const cocoon=[
  {kind:'triangle',node:1,mesh:0,primitive:5,triangle:543,corner:1},
  {kind:'triangle',node:1,mesh:0,primitive:5,triangle:291,corner:1},
]
const construction={
  zerg:       {mode:'spore',color:0xff8556},
  wc_human:   {mode:'window',color:0xffba5a},
  wc_orc:     {mode:'fire',color:0xff6c23},
  wc_nightelf:{mode:'moon',color:0x7ce5ff},
  wc_undead:  {mode:'spirit',color:0x6affaf},
}

function working(e){
  if(e.reserve!=null && e.reserve<=0)return false
  return !!(e.research||e.queue?.length||e.progress>0||e.factionJob||e.activeGas||
    e.cargoCount>0||((e.reserve!=null||e.kind==='wc3_egol'||e.kind==='wc3_ugol')&&e.workers>0)||
    e.firing||e.chronoBoosted)
}

// A stable, match-time envelope. A tower's glow never depends on the wall
// clock, the number of times it was drawn, or another player's hidden state.
function rhythm(mode,t){
  const wave=Math.sin(t)
  switch(mode){
    case 'crystal':return .94+.16*wave+.13*Math.max(0,wave)**4
    case 'spore':return .86+.23*wave+.1*Math.sin(t*2-.8)
    case 'fire':return .94+.17*wave+.1*Math.sin(t*3.4)+.055*Math.sin(t*6.7)
    case 'moon':return .88+.18*wave+.045*Math.sin(t*.63)
    case 'spirit':return .87+.19*wave+.12*Math.sin(t*2.1+.4)
    case 'rune':return .83+.24*wave
    default:return .91+.13*wave-.18*smoothstep(-wave,.6,1)
  }
}

export class BuildingLights extends BuildingLightBatch {
  power=new BuildingPower()
  moon=0
  crowns=[]
  clearCrowns(){
    for(const mesh of this.crowns)mesh.nexusRadiance=0
    this.crowns.length=0
  }
  reset(){
    this.clearCrowns()
    super.reset()
  }
  draw(time,env,overview,moon=0){
    this.moon=moon
    this.clearCrowns()
    super.draw(time,env,overview)
  }
  constructor(scene,lights,heightAt,sites){
    super(scene,lights,heightAt)
    this.sites=Object.create(null)
    for(const [kind,layout] of Object.entries(sites)){
      const spec=SC2_TERRAN_STATS[kind]
      const tag=kind.startsWith('wc3_')?'wc3:'+kind:'sc2:'+spec.modelKey
      const twilight=nightBoost[spec.race]??0
      this.sites[kind]={...layout,tag,race:spec.race,radius:spec.r,twilight}
    }
  }
  collect(a,e){
    const site=this.sites[e.kind]
    if(!site)return false
    const tumor=e.kind==='sc2_creep_tumor'
    if(a.modelTag!==site.tag||!a.base.visible||!a.body.root.visible||!a.body.hasPortStructure||
       e.hidden||e.hp<=0||e.started===false||e.flying||e.uprooted||e.garrisonId!=null||
       (!tumor&&(e.cloaked||e.burrowed))||e.ugcModel||e.heroView?.polymorph||
       !this.lights.near(e.x,a.base.position.y,e.y,site.radius+120))return true
    if(site.race==='protoss'&&((e.build??1)<1||e.powered===false))return true
    this.pending.push(a)
    return true
  }
  // Use a fresh pose of the actual surface or light joint. Each pass uses
  // one scratch point; no fixture holds a reference to a pooled actor.
  locate(body,f){
    const p=this.anchor,ref=f.anchor
    const found=ref.kind==='triangle'?body.lightSurface(ref,p):body.lightAnchor(ref,p)
    if(!found)return false
    body.root.worldToLocal(p)
    if(f.offset){p.x+=f.offset[0];p.y+=f.offset[1];p.z+=f.offset[2]}
    return Number.isFinite(p.x+p.y+p.z)&&p.y>0
  }
  // Screen-facing glints are placed in world space and depth tested. For
  // windows, rotate around the real socket, along the measured outward axis.
  orient(a,axis){
    const {root}=a.body,p=this.anchor,yaw=root.rotation.y
    const cos=Math.cos(yaw),sin=Math.sin(yaw)
    this.scale=root.scale.x
    this.cx=a.base.position.x+(p.x*cos+p.z*sin)*this.scale
    this.cz=a.base.position.z+(p.z*cos-p.x*sin)*this.scale
    this.cy=a.base.position.y+root.position.y
    if(axis){
      const n=Math.hypot(axis[0],axis[1])||1
      this.nx=(cos*axis[0]+sin*axis[1])/n
      this.nz=(cos*axis[1]-sin*axis[0])/n
    }else{this.nx=0;this.nz=1}
    this.rx=this.nz;this.rz=-this.nx
  }
  // Radiance is painted on the surface. Only a window or vent with a
  // surveyed outward axis can throw a directional shaft across the ground.
  emit(mode,flux,w,h,t,reach){
    const y=this.anchor.y,z=.34
    const wave=Math.sin(t)
    switch(mode){
      case 'window':
      case 'vent': {
        this.face(HALO,flux*.94,0,y,z,w*1.85,h*2.15)
        this.face(LAMP,flux*1.95,0,y,z,w,h)
        if(!reach)break
        const fan=w+reach*.64
        for(let i=0;i<3;i++){
          const u=(i+.5)/3
          this.panel(SHAFT,flux*(.13+.1*this.wet),0,y+(u-.5)*h,z,w,0,null,reach*(.87+u*.17),fan)
        }
        this.panel(SPILL,flux*(.2+.09*this.wet),0,null,z,w,0,null,reach,fan)
        break
      }
      case 'fire': {
        const bend=w*(.14*wave+.09*Math.sin(t*3.7))
        this.face(HALO,flux*1.3,0,y+h*.22,z,w*2.15,h*1.95)
        this.panel(HALO,flux*2.2,bend,y+h*(1+.14*wave),z,w*.19,0,y-h*.21,z,w)
        this.color.lerp(emberCore,.46)
        this.face(HALO,flux*3,0,y+h*.13,z,w*.64,h*.8)
        break
      }
      case 'crystal':
        this.face(HALO,flux*.75,0,y,z,w*2.25,h*1.72)
        this.face(HALO,flux*1.67,0,y,z,w*.42,h*1.24)
        this.face(HALO,flux*.68,0,y+h*.19*wave,z,w*1.6,h*.16)
        break
      case 'spore': {
        const swell=1+.09*wave
        this.face(HALO,flux*.58,0,y,z,w*2.3*swell,h*2*swell)
        this.face(HALO,flux*.97,0,y,z,w*swell,h*swell)
        break
      }
      case 'spirit':
        this.face(HALO,flux*.75,0,y,z,w*1.85,h*1.9)
        this.panel(HALO,flux*1.68,w*.21*wave,y+h*(.91+.15*wave),z,w*.24,0,y-h*.41,z,w)
        this.face(HALO,flux*1.1,0,y,z,w*.65,h*.6)
        break
      case 'moon':
        this.face(HALO,flux*.68,0,y,z,w*2.65,h*2.3)
        this.face(HALO,flux*1.76,0,y,z,w,h)
        this.face(HALO,flux*.79,w*.35*wave,y+h*(.52+.21*Math.cos(t)),z,w*.23,h*.28)
        break
      case 'rune':
        this.face(HALO,flux*.68,0,y,z,w*2.1,h*2.1)
        this.face(HALO,flux*1.58,0,y,z,w,h)
        break
    }
  }
  construction(a,site,progress,clock){
    const style=construction[site.race]
    if(!style)return
    const k=MathUtils.clamp(site.radius/56,.52,1.5)
    const fade=smoothstep(progress,0,.12)*(1-smoothstep(progress,.86,1))
    const count=site.race==='zerg'?2:1
    let lit=false
    for(let i=0;i<count;i++){
      const p=this.anchor
      if(!a.body.constructionLight(site.race==='zerg'?cocoon[i]:site.fixtures,p))continue
      a.body.root.worldToLocal(p)
      if(!(p.y>1&&Number.isFinite(p.x+p.y+p.z)))continue
      this.orient(a)
      const t=clock+i*1.3
      const flux=fade*rhythm(style.mode,t)*(a.e.halted ? .16 : 1)*(1+site.twilight*this.moon)
      this.color.setHex(style.color)
      this.emit(style.mode,flux,7*k,8*k,t,0)
      if(!lit){
        this.offer(a,0,p.y,1,style.color,flux*2.2,46*k)
        lit=true
      }
    }
  }
  crown(a,f,clock,busy){
    const mesh=a.body.nexusCrystal
    if(!mesh)return
    // One smooth cycle even while producing. Keep the low phase lit and
    // avoid the short, sharp peaks used for the smaller crystal fixtures.
    const pulse=1+.21*Math.sin(clock)
    const flux=pulse*(busy?1.10:1)*(1+.22*this.moon)
    mesh.nexusRadiance=flux
    this.crowns.push(mesh)
    const y=this.anchor.y
    const {width:w,height:h}=f
    this.color.setHex(f.color)
    this.face(HALO,flux*.36,0,y+crownLift,crownDepth,w*3.2,h*1.55)
    this.face(HALO,flux*.69,0,y+crownLift,crownDepth,w*.74,h*.83)
    this.face(HALO,flux*.34,0,y+crownLift,crownDepth,w*2.45,h*.09)
    this.offer(a,0,y,0,f.color,f.power*flux,f.range)
  }
  building(a,time){
    const e=a.e,site=this.sites[e.kind]
    const clock=e.id*2.39996323+time*TAU/site.period
    // Only the visible snapshot can reach this pass. The tumor is always
    // cloaked; its own exposed membrane may glint, but it cannot light the
    // floor, nearby units or the outside of its cocoon.
    if(e.kind==='sc2_creep_tumor'){
      const f=site.fixtures[0]
      if((e.build??1)<1||!a.body.tumorSurface(f.anchor,this.anchor))return
      a.body.root.worldToLocal(this.anchor)
      if(!(this.anchor.y>0))return
      this.orient(a)
      this.color.setHex(f.color)
      this.face(HALO,(e.tumorSpent ? .12 : .32)*rhythm(f.mode,clock),0,this.anchor.y,.1,f.width,f.height)
      return
    }
    const upgrade=e.morphTarget&&e.kind.startsWith('wc3_')
    if((e.build??1)<1||upgrade){
      // Protoss warps own their existing point light. Never borrow the
      // finished building's sockets while its construction rig is visible.
      this.construction(a,site,upgrade?e.morphProgress??0:e.build,clock)
      return
    }
    // A compound SC upgrade animates the current hull, not a separate
    // build rig. Its active surfaces still follow the original skeleton.
    const warcraft=site.race.startsWith('wc_')
    const busy=working(e)||!!e.morphTarget||(warcraft&&a.body.action==='stand work')
    const localGain=1+site.twilight*this.moon
    const surge=site.race==='protoss'?this.power.pulse(a,time):0
    let lit=false
    for(let i=0;i<site.fixtures.length;i++){
      const f=site.fixtures[i]
      if((f.workOnly&&!busy)||(f.idleOnly&&busy)||!this.locate(a.body,f))continue
      this.orient(a,f.axis)
      if(f.mode==='crown'){
        this.crown(a,f,clock,busy)
        lit=true
        continue
      }
      const t=clock-i*.82
      const gain=rhythm(f.mode,t)*(busy?1.32:1)*localGain+.68*surge
      this.color.setHex(f.color)
      this.emit(f.mode,gain,f.width,f.height,t,f.axis?f.reach:0)
      if(lit)continue
      // If a WC tier or pose retracts its primary fixture, use a *visible*
      // secondary on that same rig at reduced range, never the building centre.
      const fallback=warcraft&&!f.range&&i>0
      if(!f.range&&!fallback)continue
      const range=f.range??Math.min(38,site.radius*.8)
      const power=Math.max((fallback?1.45:f.power??2.4)*gain,4.6*surge)
      const reach=Math.max(range*(busy?1.13:1),surge>0?Math.max(80,site.radius*1.8):0)
      const main=busy||surge||range>=70||(warcraft&&!fallback&&range>=40)
      this.offer(a,0,this.anchor.y,1.2,f.color,power,reach,main?'base':'accent')
      lit=true
    }
  }
}
