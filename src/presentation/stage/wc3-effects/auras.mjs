import {point,polar,sat,hash} from './brush.mjs'
import {diseaseCloud} from './emitters.mjs'
import {castProgress} from '../../models/wc3/animation.mjs'
import {WC3_ABILITIES,WC3_UNIT_SPECS} from '../../../units/wc3-catalog.ts'
import {spellStyle} from './plans.mjs'
import {drawRadarSignals,drawBroadcast} from './sc-terran.mjs'
import {hasCampaignStatus,drawCampaignStatus} from './sc-spells.mjs'

// Auras and inspector-visible statuses are continuous states. Reconstruct them
// purely from the current player view even when first seeing a unit mid-fight,
// and clear immediately on the exact frame the state leaves the snapshot.
const styles = {
  AHad:['sun','moon',4,'shield'],
  AHab:['sky','moon',6,'prism'],
  AOae:['storm','spirit',3,'gust'],
  AEar:['moon','elvish',4,'arrow'],
  AEah:['grove','elvish',7,'thorn'],
  AUav:['blood','spirit',3,'fang'],
  AUau:['plague','spirit',5,'flame'],
  Aakb:['earth','fire',4,'drum'],
  nurture:['plague','elvish',4,'flame'],
  insight:['moon','moon',5,'prism'],
  refraction:['sun','moon',4,'shield'],
  thermal:['ember','fire',4,'flame'],
}
const TAU=2*Math.PI
const bindings=new WeakMap()

function drawNet(b,models,actor,id,time,palettes,reduced,heroArt) {
  let net=bindings.get(actor)
  if (net?.id!==id || time<net.since) {
    net={id,since:time}
    bindings.set(actor,net)
  }
  const t=Math.max(0,time-net.since)
  const {base,body,flyLift}=actor
  const {x,y,z}=base.position
  const p=point(x,y+(flyLift??0),z)
  const h=Math.max(19,Math.min(76,body?.bounds?.maxY ?? 38))
  const r=Math.max(12,Math.min(48,(body?.bounds?.radius ?? 16)*1.22))
  const [edge,hot]=palettes[id==='Aweb'?'moon':'net']
  const deployed=Math.min(1,t*6)
  // A successful net already grounded the victim. Use the air variant
  // only during a visible descent, never a second enclosure at the floor.
  const high=(flyLift??0)>8
  const key=id==='Aweb'?(high?'web_airtarget':'webtarget'):(high?'ensnare_airtarget':'ensnaretarget')
  const drawn=heroArt?.render(key,p,null,t,Infinity,r/20,actor.e.id)
  if(key==='ensnaretarget' && models?.render('wcfx_sAens',p,null,t,t+1,r/20))return
  if(drawn)return
  const alpha=.77
  const top=polar(p,0,0,h*(1.22-.22*deployed))
  const ribs=reduced?5:9, rings=reduced?2:4
  for(let i=0;i<ribs;i++) {
    const a=TAU*i/ribs
    const end=polar(p,r*(.46+.54*deployed),a,3)
    b.line(top,end,.65,hot,alpha)
    for(let j=1;j<=rings;j++) {
      const u=j/rings
      const q=top.clone().lerp(end,u)
      b.line(q,polar(p,u*r*(.46+.54*deployed),a+TAU/ribs,q.y-p.y),.74,edge,alpha)
    }
  }
}

// This belongs to the visible caster only. No target, projectile, terrain
// mark or delayed effect exists until the confirmed spell event arrives.
function prepareSpell(b,actor,time,palettes,reduced=false) {
  const {e,base,body,flyLift}=actor
  const spec=WC3_UNIT_SPECS[e.kind]
  if (e.heroView?.polymorph || e.started===false) return
  const plan=spellStyle(e.spell.slice(6))
  if (!spec && !plan?.sc) return
  const [color,hot]=palettes[plan?.tone ?? 'sky']
  // The campaign uses per-skill wind-ups. Build the visible charge from the
  // published remaining time instead of the old uniform 0.4 s cast point.
  const t=plan?.sc ? 1/(1+5*e.castWindup) : castProgress(spec.castPointSec,body?.casting?.remaining || e.castWindup)
  const {x,y,z}=base.position
  const p=body?.castWorld?.() ?? point(x,y+(flyLift??0)+21,z)
  const r=10-7*t, a=time*8+(e.id??0)*2.4
  b.glow(p,6+t*8,color,.35+.32*t)
  b.glow(p,2+t*4,hot,.55+.25*t)
  const motes=reduced?2:3
  for(let i=0;i<motes;i++) {
    const angle=a+TAU*i/motes
    const q=polar(p,r,angle,r*.6*Math.sin(angle*2))
    b.line(q,polar(p,r+3,angle-.7,-r*.4),.88,hot,.65,.24,0)
    b.glow(q,3,color,.7)
  }
}

// Active channel focus on the caster (`e.spell === 'Channel:<id>'`). Vanishes
// on the exact tick a stun, silence, move or completion ends the channel.
function channelSpell(b,actor,time,palettes,reduced=false) {
  const {e,base,body,flyLift}=actor
  if (e.heroView?.polymorph || e.started===false) return
  const id=e.spell.slice(8)
  const plan=spellStyle(id)
  const [color,hot]=palettes[plan?.tone ?? 'sky']
  const {x,y,z}=base.position
  const foot=b.floor(point(x,0,z),1.8)
  const hand=body?.castWorld?.() ?? point(x,y+(flyLift??0)+23,z)
  const spin=time*3.2+(e.id??0)*1.7
  const pulse=.66+.34*Math.sin(time*7)
  b.arc(foot,21,spin,spin+2.2,.95,color,.68*pulse,0,true)
  b.arc(foot,21,spin+Math.PI,spin+Math.PI+2.2,.95,hot,.62*pulse,0,true)
  b.glow(hand,7.5,color,.58*pulse)
  b.glow(hand,3.2,hot,.85*pulse)
  if(!reduced) {
    for(let i=0;i<2;i++) {
      const a=-spin*1.4+i*Math.PI
      const basePt=polar(foot,16,a,2), topPt=polar(foot,11,a+.6,22)
      b.line(basePt,topPt,.95,hot,.52*pulse,.2,0)
    }
  }
}

function drawAuraMotif(b,p,r,a,phase,i,motif,color,hot,reduced) {
  const top=polar(p,r,a,2+Math.sin(phase*4+i))
  b.glow(top,4,hot,.55)
  if(reduced) return
  if(motif==='shield') {
    b.line(polar(top,-3,a+1.57,1),polar(top,3,a+1.57,1),1.05,hot,.62)
    b.line(top,polar(p,r,a,6.5),.85,color,.55)
  } else if(motif==='arrow') {
    const tip=polar(p,r+5.5,a,3.2)
    b.line(top,tip,.9,hot,.68)
    b.line(tip,polar(p,r+1.5,a-.12,2.4),.7,color,.58)
    b.line(tip,polar(p,r+1.5,a+.12,2.4),.7,color,.58)
  } else if(motif==='thorn') {
    b.line(top,polar(p,r+5,a+.14,7.5),.95,hot,.66,.18,0)
  } else if(motif==='fang') {
    b.line(polar(p,r-2,a,6.5),polar(p,r+2.5,a,1.2),1.05,color,.72,.2,0)
  } else if(motif==='drum') {
    const beat=(phase*2+i*.5)%1
    b.arc(p,r+beat*8,a-.22,a+.22,.7,hot,.52*(1-beat),1,true)
  } else {
    b.line(top,polar(p,r+2,a,5+.8*Math.sin(i+phase*3)),.67,color,.51,.1,0)
  }
}

export function drawAuras(b,actors,time,bounds,palettes,models,reduced=false,heroArt) {
  reduced=reduced || b.light.count>b.light.cap*.62
  for (const actor of actors.values()) {
    const {e,base}=actor
    const view=e?.heroView
    // A ping may be inside the camera while its owner is outside it.
    if(view?.scRadar?.length)drawRadarSignals(b,view.scRadar,time,bounds)
    const casting=e?.castWindup>0 && e.spell?.startsWith('Spell:')
    const channeling=!casting && e?.spell?.startsWith('Channel:')
    const plague=e?.kind==='wc3_uplg' || view?.auraIds?.includes('Aap1')
    const status=view?.auraRecipient || view?.spikedCarapace || view?.immolation || view?.manaShield || view?.netted ||
      view?.defending || view?.avatar || view?.chemicalRage || view?.wieldingTree || view?.polymorph
    const campaign=hasCampaignStatus(e)
    const aura=plague || campaign || view?.auraIds?.length || status
    if(!view?.netted)bindings.delete(actor)
    if (!base || (!casting && !channeling && !aura)) continue
    const {x,y,z}=base.position
    if (bounds && (x<bounds.x-90 || z<bounds.y-90 || x>bounds.x+bounds.w+90 || z>bounds.y+bounds.h+90)) continue
    if (casting) prepareSpell(b,actor,time,palettes,reduced)
    if (channeling) channelSpell(b,actor,time,palettes,reduced)
    if (!aura) continue
    if(view?.netted)drawNet(b,models,actor,view.netted,time,palettes,reduced,heroArt)
    const p=b.floor(point(x,0,z),1.6)
    const bodyBase=point(x,y+(actor.flyLift??0),z)
    if(view?.auraRecipient && !view?.auraIds?.length)heroArt?.aura('recipient',actor,p,time)
    if(view?.spikedCarapace)heroArt?.carapace(actor,time)
    if(campaign)drawCampaignStatus(b,e,bodyBase,time,palettes,reduced)
    if(plague){
      const row=e.kind==='wc3_uplg'?'Aap2':'Aap1'
      const native=row==='Aap2' ? heroArt?.pkb?.render('plaguecloud',p,null,time,Infinity,1,e.id) : heroArt?.has('plaguecloudcaster')
      if(!native)diseaseCloud(b,p,time+2,e.id,WC3_ABILITIES[row].levelStats[0].area*.375,row==='Aap1'?.74:1)
    }
    const phase=time*.74+(e.id??0)*2.4
    for (const id of view?.auraIds??[]) {
      if(id==='scx_cinder_e'){
        drawBroadcast(b,bodyBase,time,reduced)
        continue
      }
      if(heroArt?.aura(id,actor,p,time))continue
      const style=styles[id]
      if(!style)continue
      const [tone,rune,n,motif]=style, [color,hot]=palettes[tone]
      const r=id==='Aakb'?31:26
      const painted=b.ground(rune,p,r,color,.48+.065*Math.sin(phase*3),phase*.36)
      if(!painted)b.arc(p,r*.78,0,TAU,.55,color,.36,.2,true)
      const count=reduced?Math.max(2,Math.ceil(n*.5)):n
      for(let i=0;i<count;i++){
        const a=phase+TAU*i/count
        b.arc(p,r,a,a+1.9/count,.65,color,.53,.36,true)
        drawAuraMotif(b,p,r,a,phase,i,motif,color,hot,reduced)
      }
    }
    if(view?.immolation && !heroArt?.aura('AEim',actor,bodyBase,time)) {
      const flames=reduced?4:7
      b.arc(p,18,phase*2,phase*2+4.6,.7,0x74eb2c,.45,.6,true)
      for (let i=0;i<flames;i++) {
        const a=phase*3+TAU*i/flames
        const c=polar(p,17,a,12+Math.sin(3*a+i)*5)
        if(!b.sprite('flame',c,14,22,time*9+i*3,0x96fa31,.78)) {
          b.line(polar(c,0,0,-6),polar(c,0,0,8),1.45,0x8eff36,.78,.25,0)
        }
        b.glow(c,8,0x78db23,.38)
      }
    }
    if(view?.manaShield && !heroArt?.aura('ANms',actor,bodyBase,time)) {
      const arcs=reduced?2:3
      for(let i=0;i<arcs;i++) {
        const a=phase*3+i*TAU/arcs
        b.arc(bodyBase,22,a,a+.95,.75,0x79d1ff,.68,20+Math.sin(a)*9)
        b.glow(polar(bodyBase,22,a,20+Math.sin(a)*9),6,0x9ee4ff,.7)
      }
    }
    if(view?.defending) {
      // Directional steel-gold buckler arc in front of the Footman's facing.
      const facing=e.angle ?? 0
      b.arc(bodyBase,15.5,facing-.82,facing+.82,1.15,0xffcf6e,.62,16)
      const front=polar(bodyBase,16,facing,16)
      b.line(polar(front,0,0,-5),polar(front,0,0,5),1.1,0xfff6d4,.72)
    }
    if(view?.avatar) {
      b.seal(p,24,phase*.35,palettes.iron,.46,reduced?4:6)
    }
    if(view?.chemicalRage) {
      const drops=reduced?2:4
      for(let i=0;i<drops;i++) {
        const u=(time*1.7+i/drops)%1, a=phase*2.5+i*TAU/drops
        const q=polar(bodyBase,14,a,12+22*u)
        b.glow(q,4.8,i%2?0xc85eff:0xffa834,.72*(1-u))
      }
    }
    if(view?.wieldingTree) {
      b.arc(p,25,phase,phase+3.4,.85,0x7be854,.44,2,true)
    }
    if(view?.polymorph) {
      const hex=view.polymorph==='wc3_npig'||view.polymorph==='wc3_nalb'
      const [edge,hot]=palettes[hex?'grove':'ice']
      b.arc(bodyBase,13,time*2.6,time*2.6+4.4,.7,edge,.64,18)
      b.glow(polar(bodyBase,13,time*2.6,18),3.8,hot,.74)
    }
  }
}

export function procStyle(id,self){
  switch(id){
    case 'ANdb': return self?'wind':'critical'
    case 'AEev': return 'wind'
    case 'AOcr': case 'ANca': return 'critical'
    case 'AUts': case 'AEah': return 'thorns'
    case 'AHbh': return 'bash'
    case 'AUav': return 'leech'
    case 'ANeg': return 'gears'
    case 'Aspi': return 'thorns'
    case 'Afbk': case 'Afbt': return 'feedback'
    case 'Aven': case 'Aspo': return 'venom'
    case 'Aliq': return 'pitch'
    case 'Afrz': return 'frozen'
    case 'Asal': return 'pillage'
    case 'AOre': case 'AIrc': return 'rebirth'
  }
}
export function drawProc(b,s,p,t){
  const f=sat(t/Math.max(.05,s.life)), fade=1-f, angle=Math.atan2(s.start.z-p.z,s.start.x-p.x)
  const shape=s.plan.shape, reduced=s.reduced
  if(shape==='rebirth'){
    // The actual return is a separate cast. No rising body before then.
    const r=21, a=t*1.6, tone=s.id==='AOre'?0x67dbff:0xffdf91
    b.arc(p,r,0,TAU,.85,tone,.36,2,true)
    b.arc(p,r,-1.57,-1.57+TAU*f,1.45,tone,.92,2.5,true)
    for(const side of [-1,1]){
      const base=polar(p,side*r,a,1), tip=polar(base,0,0,6+f*16)
      b.line(base,tip,1,tone,.74,.12,.08)
      b.glow(tip,3.6,tone,.8)
    }
  } else if(shape==='frozen'){
    const r=Math.max(15,s.radius*.9), count=reduced?5:10, k=sat(t*6)*sat((s.life-t)*5)
    for(let i=0;i<count;i++){
      const a=TAU*i/count, q=b.floor(polar(p,r,a),2)
      b.shard(q,polar(q,5,a,k*(14+17*hash(i+s.seed))),4,[0x58aaff,0xdcfeff,0x234c9e],k*.83)
    }
  } else if(shape==='feedback'){
    const center=polar(p,0,0,21)
    b.glow(center,12*fade,0xb379ff,fade)
    for(let i=0;i<(reduced?3:6);i++){
      const q=polar(center,16*fade,TAU*i/6+s.seed,14*f)
      b.line(q,polar(center,4*fade,TAU*i/6+.6+s.seed,8*f),1,0xc2d1ff,.84*fade,.23,0)
    }
  } else if(shape==='venom'||shape==='pitch'){
    const burning=shape==='pitch',color=burning?0xff7319:s.id==='Aven'?0xd0fa45:0x44e59c
    const n=reduced?3:6
    for(let i=0;i<n;i++){
      const a=i*TAU/n+s.seed,r=burning?Math.max(12,s.radius*.74):4+10*f
      const q=polar(p,r,a,burning?5+22*f:20+8*Math.sin(f*Math.PI)-16*f)
      b.line(q,polar(q,1,a,burning?10:4),1.8*fade,color,.86*fade,.12,0)
      b.glow(q,4*fade,color,fade)
    }
  } else if(shape==='pillage'){
    for(let i=0;i<3;i++){
      const q=polar(p,5+i*3,s.seed+TAU*i/3,12+13*Math.sin(f*Math.PI)+3*i)
      b.line(q,polar(q,1,angle,4),1.5,0xffcc52,fade)
    }
  } else if(shape==='leech'){
    const drops=reduced?2:3
    for (let i=0;i<drops;i++) {
      const u=sat(f*1.15-i*.12)
      const pos=s.start.clone().lerp(p,u)
      pos.y+=14*Math.sin(u*Math.PI)+4
      b.glow(pos,9*fade+3.5,0xef2246,.88*fade)
      b.line(s.start.clone().lerp(p,Math.max(0,u-.22)),pos,1.3,0xff5a6e,.82*fade,.25)
    }
    b.arc(p,16*sat(f*3),0,TAU,.9,0xef1c44,.65*fade,3,true)
  } else if(shape==='thorns'){
    const chitin=s.id==='AUts'||s.id==='Aspi'
    const pal=chitin?[0x99b5ec,0xcdfbff,0x23366e]:[0x74e848,0xe6ffb8,0x345914]
    const spikes=reduced?[-.35,.35]:[-1,0,1]
    for (const i of spikes) {
      const a=angle+i*.42, q=polar(p,9,a,4)
      b.shard(q,polar(q,15,a,24*Math.sin(f*Math.PI)+4),2.4,pal,fade)
    }
  } else if(shape==='critical'){
    const cleave=s.id==='ANca'
    const r=cleave?Math.min(Math.max(38,s.radius||72),98):34
    const hue=cleave?0x76f438:0xff331a, hot=cleave?0xeaffad:0xffcf7a
    b.arc(s.start,r*(.48+.52*f),angle+1.85+f*1.05,angle+3.95+f*1.05,3.2*fade+.4,hue,.86*fade,10)
    b.line(polar(p,16,angle-.85,34),polar(p,18,angle+2.25,4),3.6*fade,hue,.96*fade,.4,.2*fade)
    b.line(polar(p,14,angle-.85,34),polar(p,16,angle+2.25,4),1.2*fade,hot,fade)
    b.glow(polar(p,0,0,18),22*fade,hot,.88*fade)
  } else if(shape==='wind') {
    const arcs=reduced?[-.6,.6]:[-1,0,1]
    for(const i of arcs)b.arc(p,16+7*f,angle-.95+i*.8,angle+.75+i*.8,1.5*fade,0xcbe6ff,.78*fade,15+7*i)
  } else if(shape==='bash') {
    // Concussion hammer shock ring at impact + orbiting golden stars overhead.
    b.arc(p,22*sat(f*3.2),0,TAU,1.4,0x66b8ff,.75*fade,16)
    const stars=reduced?3:5
    for(let i=0;i<stars;i++){
      const a=i*TAU/stars+f*5.5
      const pos=polar(p,13,a,44+2*Math.sin(a*2))
      b.glow(pos,7.5,0xffca36,.88*fade)
      b.line(polar(pos,-3.5,a),polar(pos,3.5,a),1.25,0xffffb5,.9*fade)
    }
  } else {
    const teeth=reduced?3:6, r=19+6*f
    b.arc(p,r,0,TAU,1.2,0xffba38,.78*fade,20)
    for(let i=0;i<teeth;i++){
      const a=i*TAU/teeth+f*4
      const pos=polar(p,r,a,20)
      b.glow(pos,6.5,0xffca36,.84*fade)
      b.line(pos,polar(p,r+5,a,20),1.5,0xffffa8,.86*fade)
    }
  }
}
