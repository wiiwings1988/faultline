import {previewSeconds,previewSpan} from './flight.mjs'

// GM scrubbing deliberately owns a different actor and clock. The match body
// keeps updating while hidden, including feet, genuine shots and death events.
const ground=[
  ['Stand','待机'],['Walk','地面移动'],['Attack','双枪射击'],['Spell','KD8 投掷'],
  ['Stand 01','备用待机'],['Fidget','闲置'],
  ['Jump Start','起跳'],['Jump','腾空'],['Jump End','落地'],
  ['Unload','出舱'],['Unload End','出舱收势'],
  ['Death Silentkill','狙杀倒地'],['Death','爆炸阵亡前段']
]
const flight=[
  ['lift','升空',1.8],['hover','悬停',2.4],['cruise','前进喷气',2.4],['strafe','俯射',1.6],
  ['intercept','双炮离舱',2.4],['recall','撤退回收',2.4]
]
const names=new Map(ground)
const step=1/60
export class ReaperDesk {
  targets=[]
  copies=[]
  variant='enhanced'
  time=0
  rate=1
  loop=true
  playing=false
  loading=false
  error=''
  epoch=0
  constructor(layer,invalidate){
    this.layer=layer
    this.changed=invalidate
    this.air=layer.reaper.air
    const durations=new Map(layer.reaper.asset.clips.map(c=>[c.name,c.duration]))
    this.walkDurations={original:durations.get('Walk'),enhanced:layer.reaper.asset.optimized.find(([key])=>key==='Walk')[1].duration}
    durations.set('Walk',this.walkDurations[this.variant])
    const clips=this.clips=ground.map(([key,name])=>({
      key,name,group:key.startsWith('Death')?'阵亡姿态 · 不触发死亡':'地面单段',
      // The source dummy is hidden after .4995 s. The second half of
      // Silentkill only sinks the already still body below the deck.
      duration:key==='Death'?.4995:key==='Death Silentkill'?3.3:durations.get(key)
    }))
    const sequence=(key,name,list)=>({key,name,group:'连续动作',list,
      duration:list.reduce((sum,k)=>sum+durations.get(k),0)})
    const vault=sequence('vault','越崖全程',['Jump Start','Jump','Jump End'])
    this.vaultDurations={enhanced:previewSeconds,original:vault.duration}
    this.previewSpan=previewSpan
    vault.duration=this.vaultDurations[this.variant]
    clips.push(vault,
      sequence('exit','出舱全程',['Unload','Unload End']),
      {key:'drill',name:'移动 → 双枪 → 撤离',duration:4.4,group:'连续动作'})
    clips.push(...flight.map(([key,name,duration])=>({key,name,duration,air:true,group:'飞羽系统 · 空中动作'})))
    this.clip=clips.find(c=>c.key==='Walk')
  }
  status(){
    const host=this.targets[0]?.body,active=host?.activeName
    const moving=active==='Walk'&&this.variant==='enhanced'
    return {count:this.targets.length,active:this.copies.length>0||this.loading,
      variant:this.variant,key:this.clip.key,time:this.time,duration:this.clip.duration,
      playing:this.playing,loop:this.loop,rate:this.rate,loading:this.loading,error:this.error,
      skin:this.layer.skinMode,liveName:host?.vault?'展翼越崖':
        host?.flight?.label??(moving?(host.mode==='brake'?'收势':'贴地悬浮'):(names.get(active)??active??''))}
  }
  setVariant(value){
    if(value!=='original'&&value!=='enhanced')return
    for(const [key,durations] of [['Walk',this.walkDurations],['vault',this.vaultDurations]]){
      const clip=this.clips.find(c=>c.key===key)
      if(this.clip===clip)this.time=this.time/clip.duration*durations[value]
      clip.duration=durations[value]
    }
    this.variant=value
    this.layer.reaper.variant=value
    this.dirty=true
    this.changed()
  }
  setRate(v){if(Number.isFinite(v)&&v>0)this.rate=v}
  setLoop(v){this.loop=!!v}
  pause(){this.playing=false;this.changed()}
  resume(){
    if(!this.copies.length&&!this.loading)return this.play(this.clip.key)
    if(this.time>=this.clip.duration)this.time=0
    this.playing=true;this.last=undefined;this.dirty=true;this.changed()
  }
  seek(t){
    if(!Number.isFinite(t))return
    if(!this.copies.length&&!this.loading)this.play(this.clip.key)
    this.playing=false;this.time=Math.min(this.clip.duration,Math.max(0,t))
    this.dirty=true;this.changed()
  }
  step(direction){this.seek(this.time+Math.sign(direction)*step)}
  stop(){
    this.epoch++
    for(const {host,copy} of this.copies){
      host.local.visible=true
      copy.root.removeFromParent()
      copy.dispose()
    }
    this.copies.length=0
    this.time=0;this.playing=false;this.loading=false;this.last=undefined
    this.error='';this.changed()
  }
  reset(){this.stop();this.targets=[]}
  dispose(){this.reset()}
  play(key){
    const clip=this.clips.find(c=>c.key===key)
    if(!clip||!this.targets.length)return
    this.stop()
    this.clip=clip;this.playing=true
    const ticket=this.epoch
    const fail=e=>{
      if(ticket!==this.epoch)return
      this.stop();this.error='加载动作失败 · '+e.message
    }
    const start=()=>{
      if(ticket!==this.epoch)return
      this.loading=false;this.dirty=true
      for(const actor of this.targets){
        const host=actor.body
        if(host.dying||this.layer.actors.get(actor.e.id)!==actor||actor.modelTag!=='native:reaper'){
          this.stop();return
        }
        const copy=clip.air?this.air.create(actor.e.team):this.layer.reaper.create(actor.e.team)
        this.copies.push({host,copy})
        if(clip.air)copy.root.scale.copy(host.local.scale)
        host.root.add(copy.root)
        host.local.visible=false
      }
      this.changed()
    }
    try{
      if(clip.air){
        this.loading=true
        this.air.load().then(start).catch(fail)
      }else start()
    }catch(e){fail(e)}
  }
  advance(view,now){
    const selected=[]
    if(!view.modal&&view.frame.winner==null&&this.layer.skinMode==='custom'){
      for(const e of view.selection){
        if(e.team!==0||e.kind!=='sc2_reaper'||e.hp<=0)continue
        const a=this.layer.actors.get(e.id)
        if(a?.modelTag==='native:reaper'&&!a.body.dying)selected.push(a)
      }
    }
    if(selected.length!==this.targets.length||selected.some((a,i)=>this.targets[i]!==a)){
      this.stop();this.targets=selected
    }
    if(!this.copies.length)return false
    const dt=Math.max(0,Math.min(.1,now-(this.last??now)))
    this.last=now
    if(!this.dirty&&!this.playing)return false
    this.dirty=false
    if(this.playing){
      this.time+=dt*this.rate
      if(this.time>=this.clip.duration){
        if(this.loop)this.time%=this.clip.duration
        else {this.time=this.clip.duration;this.playing=false}
      }
    }
    try{
      for(const {copy} of this.copies){
        if(this.clip.air)copy.sample(this.clip.key,this.time)
        else copy.preview(this.clip,this.time,this.variant)
        copy.root.position.y=-copy.root.parent.position.y
      }
    }catch(error){
      this.stop()
      this.error='动作预览中断 · '+error.message
      console.error(error)
    }
    return true
  }
}
