import type {UnitVoicePort} from '../../application/contracts.ts'
import {D,HZ,type Command,type Entity,type Frame,type Pos} from '../../domain/shared.ts'
import {priority,type VoiceBank,type VoiceCue} from './bank.ts'
import {skillTransitions} from './skills.ts'

type Speaker = Pick<Entity,'id'|'kind'>
type Line = {owner:Speaker, cue:VoiceCue, clips:readonly string[]}
type Channel = {
  play(owner:number, source:string, priority:number):boolean
  stop(owner?:number):void
}
const orders:Partial<Record<Command['action'],VoiceCue>> = {
  move:'move', attack:'attack', advance:'attack', hold:'hold', stop:'stop',
  build:'build', harvest:'harvest'
}
const gap:Partial<Record<VoiceCue,number>> = {
  ready:1.2, select:.45, repeat:10, hurt:4, death:.8, burnt:.8, exploded:.8,
  skillPeak:2, skillExhausted:1, skillReady:1
}
const ally=(e:Entity)=>e.team===0 && e.hp>0 && !D[e.kind].building

/** A single radio response per gesture or snapshot. No pending voice queue. */
export class UnitVoices implements UnitVoicePort {
  private previous=new Map<number,Entity>()
  private last=new Map<VoiceCue,number>()
  private variants=new Map<readonly string[],number>()
  private tick=-1
  private clicks?:{id:number, tick:number, count:number}
  private bank:VoiceBank
  private readonly channel:Channel
  private readonly inView:(p:Pos)=>boolean
  constructor(bank:VoiceBank,channel:Channel,inView:(p:Pos)=>boolean) {
    this.bank=bank
    this.channel=channel
    this.inView=inView
  }

  setBank(bank:VoiceBank) {
    if (this.bank===bank) return
    this.silence()
    this.bank=bank
    this.last.clear()
    this.variants.clear()
  }

  silence() {
    this.channel.stop()
    this.clicks=undefined
  }
  private candidate(owner:Speaker,cue:VoiceCue):Line|undefined {
    const clips=this.bank[owner.kind]?.[cue]
    if (!clips?.length || this.tick-(this.last.get(cue)??-Infinity)<HZ*(gap[cue]??.32)) return
    return {owner,cue,clips}
  }
  private say({owner,cue,clips}:Line) {
    const index=this.variants.get(clips)??0
    if (!this.channel.play(owner.id,clips[index],priority[cue])) return
    this.variants.set(clips,(index+1)%clips.length)
    this.last.set(cue,this.tick)
  }
  input(action:'select'|Command['action'], units:readonly Entity[]) {
    const group=units.filter(ally)
    const single=group.length===1 ? group[0] : undefined
    if (action==='select' && single && single.order==='idle' && !single.firing && !single.moving) {
      const prev=this.clicks
      const count=prev?.id===single.id && this.tick-prev.tick<=HZ ? prev.count+1 : 1
      this.clicks={id:single.id,tick:this.tick,count}
      if (count>=5) {
        this.clicks=undefined
        const joke=this.candidate(single,'repeat')
        if (joke) return this.say(joke)
      }
    } else this.clicks=undefined
    const cue=action==='select' ? 'select' : orders[action]
    if (!cue) return
    for (const unit of group) {
      if ((cue==='harvest'||cue==='build') && unit.kind!=='worker') continue
      const line=this.candidate(unit,cue)
      if (line) return this.say(line)
    }
  }

  accept(frame:Frame,audible:boolean) {
    if (!frame.tick || frame.tick<this.tick) {
      this.silence()
      this.last.clear()
      this.variants.clear()
      this.previous.clear()
    } else if (frame.tick===this.tick) return
    this.tick=frame.tick
    const current=new Map<number,Entity>()
    for (const e of frame.entities) if (ally(e)) current.set(e.id,e)
    const before=this.previous
    this.previous=current
    if (!frame.tick || !audible || frame.winner!==null) return this.silence()

    let best:Line|undefined
    const offer=(owner:Speaker,cue:VoiceCue)=>{
      if (!best || priority[cue]>priority[best.cue]) best=this.candidate(owner,cue)??best
    }
    for (const f of frame.fx) {
      if (f.team!==0 || f.type!=='blast' || !f.subject || D[f.subject.kind].building) continue
      this.channel.stop(f.subject.id)
      if (this.inView(f)) offer(f.subject,f.cause==='fire'?'burnt':f.cause==='explosive'?'exploded':'death')
    }
    const produced=frame.fx.some(f=>f.team===0 && f.type==='ready')
    for (const e of current.values()) {
      const prior=before.get(e.id)
      if (!prior) {
        if (produced) offer(e,'ready')
        continue
      }
      const cue=skillTransitions[e.kind]?.(prior,e)
      if (cue) offer(e,cue)
      if (e.hp<prior.hp && this.inView(e)) offer(e,'hurt')
    }
    if (best) this.say(best)
  }
}
