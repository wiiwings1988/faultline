import type {Actor} from '../actor.ts'
import {wcWaveTicks,wcWaveProfile,type Pos} from '../shared.ts'
import {detAtan2,detHypot,hashMix,hashStr} from '../../units/det-math.ts'
import type {Talent} from './abilities.ts'
import {waveTargets} from './hero-targets.ts'

type Wave={
  source:Actor,team:number,origin:Pos,aim:Pos,spell:Talent,id:string,budget:number,bounds:number,
  start:number,ticks:number,reach:number,advanced:number,yaw:number,hits:Set<number>
}

// Flight is independent of the caster after release (AUim.DataE). Store
// world positions, never a reference to the moving cursor or actor pose.
export class SpellWaves {
  private readonly waves:Wave[]=[]

  launch(source:Actor,aim:Pos,spell:Talent,tick:number,id='AUim') {
    const row=spell.record!
    const {reach,near,far}=wcWaveProfile(id,row)
    this.waves.push({
      source,team:source.team,origin:{x:source.x,y:source.y},aim:{x:aim.x,y:aim.y},
      id,spell,start:tick,ticks:wcWaveTicks(id,row),reach,bounds:detHypot(reach,Math.max(near,far)),
      budget:id==='AUim'?Infinity:Number(row.data.B),
      advanced:0,yaw:detAtan2(aim.y-source.y,aim.x-source.x),hits:new Set(),
    })
  }

  get active() {return this.waves.length>0}

  step(tick:number,eligible:(wave:Wave)=>Actor[],impact:(wave:Wave,unit:Actor,amount:number)=>void) {
    let keep=0
    for (const wave of this.waves) {
      if (wave.source.team!==wave.team) continue
      const next=Math.min(wave.ticks,tick-wave.start)
      if (next>wave.advanced) {
        const stride=wave.reach/wave.ticks
        const targets=waveTargets(wave.origin,wave.aim,eligible(wave),wave.spell,wave.id,
          wave.advanced*stride,next===wave.ticks ? wave.reach : next*stride)
        wave.advanced=next
        for (const target of targets) {
          if (wave.hits.has(target.id))continue
          wave.hits.add(target.id)
          const amount=Math.min(wave.spell.power,wave.budget)
          impact(wave,target,amount)
          wave.budget-=amount
          if(wave.budget<=0)break
        }
      }
      if (wave.advanced<wave.ticks && wave.budget>0)this.waves[keep++]=wave
    }
    this.waves.length=keep
  }

  stateHash(h:number) {
    for (const w of this.waves) {
      h=hashMix(hashMix(hashMix(h,w.source.id),w.team),w.start)
      h=hashMix(hashMix(h,w.spell.record!.level),w.advanced)
      if (w.id!=='AUim') h=hashMix(hashStr(h,w.id),Math.round(w.budget*256))
      for (const n of [w.origin.x,w.origin.y,w.aim.x,w.aim.y])h=hashMix(h,Math.round(n*256))
      h=hashMix(h,w.hits.size)
      for(const id of w.hits)h=hashMix(h,id)
    }
    return h
  }
}

// Existing impale callers omit the skill id.
export {SpellWaves as ImpaleWaves}
