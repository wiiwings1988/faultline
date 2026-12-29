import {BuildingLights} from './building-lights.mjs'
import {HALO,LAMP,SHAFT,SPILL} from './building-light-batch.mjs'
import {swarmCrystalSites} from './swarm-crystal-sites.mjs'
import {MathUtils} from 'three'
import {D} from '../../domain/shared.ts'
import {SC_HERO_FACILITIES} from '../../units/sc-hero-catalog.ts'
import {terranFixtures} from './terran-fixtures.mjs'

const halls=Object.fromEntries(Object.entries(terranFixtures).map(([kind,layout])=>
  [kind,{...layout,tag:'sc2:'+kind.slice(4),radius:D[kind].r}]))
// The human crossover facilities also mount their original industrial rig.
for(const facility of Object.values(SC_HERO_FACILITIES)){
  const prototype=halls[facility.prototype]
  if(prototype)halls[facility.id]={...prototype,radius:facility.r}
}
const smoothstep=(lo,hi,x)=>MathUtils.smoothstep(x,lo,hi)
const arcColor=0x85dfff
// Concentrate the boost in the lit openings, not the signal lights,
// welding arc, or range of the pooled light on the surrounding terrain.
const interiorBoost=.46
const flightLimit=.25
const weldHeads=[[61],[66]]
// Faces on the two moving front columns of the construction gantry.
const gantry=[
  {kind:'triangle',node:1,mesh:0,primitive:2,triangle:159,corner:0},
  {kind:'triangle',node:1,mesh:0,primitive:2,triangle:75,corner:2},
]

// Low-frequency voltage dips. The clock belongs to the match, so pausing,
// resuming and replaying a snapshot do not restart or randomize the lights.
function supply(time,phase,period){
  const slow=Math.sin(time*1.09+phase*.71)
  const wave=Math.sin(time*(Math.PI*2/period)+phase+.36*slow)
  return 1+.15*wave+.06*slow-.22*smoothstep(.55,1,-wave)
}

export class TerranPorts extends BuildingLights {
  constructor(scene,lights,heightAt,sites=swarmCrystalSites){
    super(scene,lights,heightAt,sites)
  }
  collect(a,e){
    const hall=halls[e.kind]
    if(!hall)return super.collect(a,e)
    if(hall.tag!==a.modelTag||e.flying||e.hp<=0||e.hidden||e.started===false||
      e.cloaked||e.burrowed||e.morphTarget||e.garrisonId!=null||e.powered===false||
      !a.base.visible||!a.body.root.visible||a.body.root.position.y>flightLimit||
      !a.body.hasPortStructure||!this.lights.near(e.x,a.base.position.y,e.y,155))return true
    if(e.addonId!=null)this.hosts.set(e.addonId,e)
    this.pending.push(a)
    return true
  }
  // Read the animated hinge or lamp, never an interpolated build percentage.
  // In particular the factory's two ramps can be in different poses.
  opening(body,hall,side){
    const socket=side?hall.sideRamp:hall.ramp??hall.lintel
    const p=this.anchor
    if(!body.lightAnchor(socket,p))return 0
    body.root.worldToLocal(p)
    if(hall.lintel){
      return Math.abs(p.x)<4&&Math.abs(p.y-18)<4&&Math.abs(p.z-33)<4 ? 1 : 0
    }
    if(!hall.side)return smoothstep(41.6,42.25,p.z)
    const depth=side?p.x:p.z
    return smoothstep(side?66:69,side?70:73,depth)*(1-smoothstep(17,24,p.y))
  }
  workLights(a,hall,time,phase,pulse){
    const {e,body}=a,k=Math.max(.52,hall.radius/56)
    const mounts=e.build<.25?weldHeads:gantry
    const gain=e.halted ? .1 : pulse*(1+.22*Math.sin(phase+time*3.25))
    let lit=false
    for(let i=0;i<mounts.length;i++){
      const p=this.anchor
      if(!body.constructionLight(mounts[i],p))continue
      body.root.worldToLocal(p)
      // The gantry folds below ground during handoff. Its beam and bounce
      // must disappear with the real bracket, independent of depth testing.
      const visible=smoothstep(2,10,p.y/k)
      if(!visible)continue
      const color=i?0xffaa45:arcColor
      this.color.setHex(color)
      const z=p.z+.28*k
      const energy=gain*visible*(i ? .79*(1+.24*this.moon) : 1)
      this.face(HALO,energy*1.7,p.x,p.y,z,13*k,10*k)
      this.face(LAMP,energy*6,p.x,p.y,z,4*k,2.4*k)
      this.panel(SHAFT,energy*(.48+.24*this.wet),p.x,p.y,z,5*k,p.x,null,z+26*k,21*k)
      this.panel(SPILL,energy*.28,p.x,null,z,8*k,p.x,null,z+25*k,21*k)
      if(!lit){
        this.offer(a,p.x,p.y,z+2*k,color,(e.halted ? .2 : 3.8*gain)*visible,42*k)
        lit=true
      }
    }
    return lit
  }
  // Only visible, landed hosts enter this frame's map. Never read a hidden
  // production queue or keep a light running on a disconnected add-on.
  activity(e){
    if(e.kind==='sc2_refinery'){
      if(e.reserve===0)return .24
      return e.activeGas||e.workers>0 ? 1.45 : .76
    }
    if(e.kind==='sc2_bunker')return e.cargoCount>0 ? 1.32 : .63
    if(e.kind==='sc2_tech_lab'||e.kind==='sc2_reactor'){
      const host=this.hosts.get(e.id)
      if(!host||host.id!==e.parentId||host.team!==e.team)return .32
      if(e.kind==='sc2_reactor'){
        if(host.reactorJob)return 1.53
        return host.queue?.length ? 1.04 : .74
      }
    }
    return e.research||e.queue?.length||e.progress>0 ? 1.42 : .79
  }
  // A narrow instrument lamp only throws light onto the apron if a clear
  // downward path exists. Roof markers and sealed housings have no spill.
  fixtureLight(f,x,y,z,flux){
    const {width:w,height:h}=f
    this.face(HALO,flux*1.05,x,y,z,w*3,h*3)
    this.face(LAMP,flux*3.15,x,y,z,w,h)
    if(!f.reach)return
    const end=z+f.reach,fan=w+f.reach*.68
    this.panel(SHAFT,flux*(.3+.16*this.wet),x,y,z,w,x,null,end,fan)
    this.panel(SPILL,flux*.24,x,null,z,w,x,null,end,fan)
  }
  drawFixtures(a,fixtures,time,phase,pulse,cos,sin){
    const {body,e}=a,activity=this.activity(e)
    const sweep=Math.sin(phase+time*2.15)
    const nightGain=1+interiorBoost*this.moon,signalGain=1+.18*this.moon
    let offered=false
    for(const f of fixtures){
      if(f.occupied&&!(e.cargoCount>0))continue
      const p=this.anchor
      const found=f.anchor.kind==='triangle'
        ? body.lightSurface?.(f.anchor,p)
        : body.lightAnchor?.(f.anchor,p)
      if(!found)continue
      body.root.worldToLocal(p)
      if(f.offset){
        p.x+=f.offset[0]
        p.y+=f.offset[1]
        p.z+=f.offset[2]
      }
      // Reject clipped or retracted sockets, including a sinking depot.
      const visible=smoothstep(f.minY??0,(f.minY??0)+3,p.y)
      if(!visible)continue
      // Rotate the basis about the measured mount. A turret indicator
      // moves with its skin, so its outward normal must turn with it.
      let dx=f.axis?.[0]??0,dz=f.axis?.[1]??1
      if(f.radial){dx=p.x;dz=p.z}
      if(f.signal){dx=-sin;dz=cos}
      const length=Math.hypot(dx,dz)
      if(length<.001)continue
      dx/=length;dz/=length
      this.nx=cos*dx+sin*dz
      this.nz=cos*dz-sin*dx
      this.rx=this.nz;this.rz=-this.nx
      const x=p.x*dz-p.z*dx,y=p.y,z=p.x*dx+p.z*dz+.28
      const flux=visible*(f.signal ? (.29+.78*smoothstep(.7,1.17,pulse))*signalGain : activity*pulse*nightGain)
      this.color.setHex(f.color)
      if(f.sill!=null){
        const working=activity>1
        this.aperture(flux,working?1.14:.94,2,working?sweep*.45:.8,
          x,y,z,f.width,f.height,z+f.sill,f.reach)
      }else this.fixtureLight(f,x,y,z,flux)
      if(!offered&&f.range){
        const primary=!f.signal&&(f.sill!=null||activity>1)
        const power=f.signal ? .79 : f.sill!=null ? 2.22 : 1.56
        this.offer(a,x,y,z+(f.sill!=null?2:.8),f.color,flux*power,f.range,primary?'base':'accent')
        offered=true
      }
    }
  }
  building(a,time){
    const e=a.e,root=a.body.root,hall=halls[e.kind]
    if(!hall)return super.building(a,time)
    const yaw=root.rotation.y,cos=Math.cos(yaw),sin=Math.sin(yaw)
    this.cx=a.base.position.x;this.cy=a.base.position.y+root.position.y;this.cz=a.base.position.z
    this.scale=root.scale.x
    this.rx=cos;this.rz=-sin;this.nx=sin;this.nz=cos
    const phase=e.id*2.39996323
    const pulse=supply(time,phase,hall.period)
    const build=e.build??1
    if(build<.999){
      if(this.workLights(a,hall,time,phase,pulse)||build<.75||hall.fixtures)return
    }
    if(hall.fixtures){
      this.drawFixtures(a,hall.fixtures,time,phase,pulse,cos,sin)
      return
    }
    const open=this.opening(a.body,hall,false)
    const work=!!(e.queue?.length||e.research||e.progress>0)
    const sweep=Math.sin(phase+time*2.15)
    const nightGain=1+interiorBoost*this.moon
    const power=(work ? (1.57+.26*sweep)*pulse : .88*pulse)*nightGain
    const reach=(work?1.24:.94)*(.8+.2*pulse)
    const intensity=(work?1.45+3.15*pulse:2.36*pulse)*(1+.34*this.moon)
    const range=hall.radius*.46+37
    if(open>0){
      this.color.setHex(hall.tint)
      this.color.b*=1-.22*this.moon
      this.aperture(power*open,reach,hall.segments,work?sweep*.54:.8,...hall.main)
      const [x,y,z,w,h]=hall.main
      if(work){
        this.color.setHex(arcColor)
        this.face(HALO,.85*pulse*open,x+sweep*w*.29,y,z+1,12,h*1.3)
        this.face(LAMP,2.25*pulse*open,x+sweep*w*.29,y,z+1,2,h*.7)
      }
      this.offer(a,x,y,z+3,hall.tint,intensity*open,range)
    }
    if(!hall.side)return
    const side=this.opening(a.body,hall,true)
    if(!side)return
    this.rx=-sin;this.rz=-cos;this.nx=cos;this.nz=-sin
    const color=work?arcColor:0xffb353
    this.color.setHex(color)
    this.aperture(power*.56*side,.82,3,work?-sweep*.5:.8,...hall.side)
    if(!open){
      const [x,y,z]=hall.side
      this.offer(a,x,y,z+3,color,intensity*.6*side,range)
    }
  }
}
