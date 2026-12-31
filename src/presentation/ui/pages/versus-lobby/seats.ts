import type {RoomStateSnapshot} from '../../../../application/contracts.ts'
import {colorForTeam,teamIdForSlot} from '../../../../domain/shared.ts'
import type {UIMultiplayerService,UIServices} from '../../types.ts'
import {factionSeal} from './tavern-art.ts'
import {seatRaceChoices} from './view.ts'
import {BRAINS, Lineup, RACES, ROSTER_TITLE, canInviteSeat, occupantNames, raceLabel, type Seat, type Side} from './lineup.ts'

const teamId = (seat:Seat) => teamIdForSlot(seat.team,seat.index)
const canBatch = (seat:Seat) => !seat.pending && (seat.role==='cpu'||seat.role==='open')
const button = (label:string, cls='v19-btn') => {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = cls
  b.textContent = label
  return b
}
const el = (tag:string, cls:string, label='') => {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = label
  return node
}
function raceBadge(race: Seat['race']) {
  if (race === 'random') {
    const mark = el('i','vs-unknown','?')
    mark.setAttribute('aria-hidden','true')
    return mark
  }
  return factionSeal(race)
}

type Change = 'seats' | 'self'
type Batch = {task:'fill'|'set'|'clear', side:'both'|'first'|'second'}
type HostAction = 'transferHost'|'kick'
type Callbacks = {
  invite:(side:Side, team?:number)=>void
  updateSeat:(patch:Parameters<UIMultiplayerService['updateSeat']>[0])=>void
}

/** Roster editing stays inside the panel. The native dialog traps focus;
 * select and key events from here are not lobby or battlefield commands. */
export class SeatPanel {
  private readonly picker: HTMLDialogElement
  private readonly form: HTMLElement
  private readonly options: HTMLElement
  private readonly title: HTMLElement
  private readonly apply: HTMLButtonElement
  private readonly roster: HTMLElement
  private readonly panel: HTMLElement
  private readonly list: HTMLElement
  private readonly batchButton: HTMLButtonElement
  private normalGame = true
  private room?: RoomStateSnapshot
  private host = true
  private scripted = false
  private last = ''
  private structure = ''

  constructor(
    private readonly root: HTMLElement,
    private readonly lineup: Lineup,
    private readonly change: (type:Change)=>void,
    private readonly playSound?: UIServices['playSound'],
    private readonly callbacks?: Callbacks,
  ) {
    this.roster=root.querySelector<HTMLElement>('.vs-roster')!
    this.panel=root.querySelector<HTMLElement>('.vs-offline-body')!
    this.list=this.panel.querySelector<HTMLElement>('.vs-teams')!
    this.picker=document.createElement('dialog')
    this.picker.className='vs-seat-editor'
    this.picker.setAttribute('aria-label','席位配置')
    this.form=el('section','vs-editor-body vs-frame v19-plate-box')
    const header=el('header','vs-editor-title')
    this.title=el('h3','')
    const close=button('×','v19-btn vs-editor-close')
    close.setAttribute('aria-label','关闭')
    const cancel=button('取消')
    const dismiss=()=>{this.playSound?.('close');this.close()}
    close.onclick=cancel.onclick=dismiss
    header.append(this.title,close)
    this.options=el('div','vs-options')
    const actions=el('footer','')
    this.apply=button('确定','v19-btn amber')
    // Local edits already sound through the parent page's change callback.
    this.apply.addEventListener('click',()=>{if(this.room)this.playSound?.('confirm')})
    actions.append(cancel,this.apply)
    this.form.append(header,this.options,actions)
    this.picker.append(this.form)
    this.picker.onclick=e=>{if(e.target===this.picker)dismiss()}
    root.append(this.picker)
    this.batchButton=this.panel.querySelector<HTMLButtonElement>('[data-vs-batch]')!
    this.batchButton.onclick=()=>this.batch()
  }

  get editing(){return this.picker.open}
  close(){if(this.editing)this.picker.close()}
  dispose(){this.close();this.picker.remove()}

  private field<T extends string>(label:string, values:Partial<Record<T,string>>, selected:T, update:(k:T)=>void, badges=false) {
    const section=el('section','vs-option-row')
    const group=el('div',badges?'vs-radio vs-race-options':'vs-radio')
    group.setAttribute('role','group')
    group.setAttribute('aria-label',label)
    section.append(el('h4','',label),group)
    for(const key of Object.keys(values) as T[]){
      const b=button('')
      if(badges)b.append(raceBadge(key as Seat['race']))
      b.append(el('span','vs-radio-label',values[key]!))
      const select=(yes:boolean)=>{
        b.setAttribute('aria-pressed',String(yes))
        b.classList.toggle('amber',yes)
      }
      select(key===selected)
      b.onclick=()=>{
        for(const peer of Array.from(group.children)){
          peer.classList.remove('amber')
          peer.setAttribute('aria-pressed','false')
        }
        select(true)
        const race=badges && RACES.find(id=>id===String(key))
        if(race)this.playSound?.('faction',race)
        else this.playSound?.('click')
        update(key)
      }
      group.append(b)
    }
    this.options.append(section)
    return section
  }

  private start(title:string) {
    this.playSound?.('popup')
    this.options.replaceChildren()
    this.title.textContent=title
    this.apply.textContent='确定'
  }

  private get locked(){ return !!this.room && (this.room.status!=='lobby'||!!this.room.countdownEndsAt) }
  private get showStrategy(){ return !!this.room || this.normalGame || this.lineup.capacity>2 }

  private save(draft:Seat) {
    if(draft.pending)return
    if(draft.role!=='cpu')draft.fixedCpu=false
    if (!this.room) {
      this.lineup.save(draft)
      return
    }
    const team=teamId(draft)
    const {race,rosterMode,role,profile}=draft
    if(role==='self')this.callbacks?.updateSeat({team,race,rosterMode})
    else if(role==='cpu')this.callbacks?.updateSeat({team,role,race,rosterMode,aiProfile:profile,fixedCpu:!!draft.fixedCpu})
    else if(role==='empty'||role==='open')this.callbacks?.updateSeat({team,role})
  }

  private invite(side:Side,seat?:Seat) {
    this.close()
    this.callbacks?.invite(side,seat ? teamId(seat) : undefined)
  }

  private move(source:Seat) {
    this.start('换到'+this.lineup.campLabel(source))
    const message=source.role==='cpu'?'该电脑将接替你原来的位置。':'你原来的位置将留空。'
    this.options.append(el('p','vs-editor-note',message+'换位后请确认双方阵容。'))
    this.apply.textContent='确认换位'
    this.apply.onclick=()=>{
      this.close()
      this.callbacks?.updateSeat({team:teamId(source),takeSeat:true})
    }
    this.picker.showModal()
  }

  private manage(source:Seat) {
    this.start('管理席位 · '+source.name)
    let task:HostAction='transferHost'
    const note=el('p','vs-editor-note')
    const update=()=>{
      note.textContent=task==='kick'
        ? '将「'+source.name+'」移出本局。'
        : '「'+source.name+'」将接手地图、规则和其他席位的管理。'
      this.apply.textContent=task==='kick'?'确认移出':'确认移交'
    }
    this.field<HostAction>('房主操作',{transferHost:'移交房主',kick:'移出房间'},task,key=>{task=key;update()})
    this.options.append(note)
    update()
    this.apply.onclick=()=>{
      this.close()
      this.callbacks?.updateSeat({team:teamId(source),[task]:true})
    }
    this.picker.showModal()
  }

  private edit(source:Seat) {
    if(this.locked||source.pending)return
    if(source.role==='player'){if(this.host)this.manage(source);return}
    const draft={...source}
    const self=draft.role==='self'
    if(!self && !this.host){if(canInviteSeat(source))this.move(source);return}
    this.start('编辑席位 · '+this.lineup.campLabel(source))
    const tools=el('div','vs-seat-tools')
    if(!self){
      this.field<Seat['role']>('席位',{cpu:'电脑',open:'空位',empty:'关闭'},draft.role,k=>{
        draft.role=k
        update()
      })
      if(this.callbacks && canInviteSeat(source)){
        const invite=button('邀请好友到此席')
        invite.onclick=()=>this.invite(source.team,source)
        tools.append(invite)
        if(this.room){
          const move=button('换到此席')
          move.onclick=()=>{this.close();this.move(source)}
          tools.append(move)
        }
      }
    }
    const fixed=this.field<'replace'|'fixed'>('电脑席位',{replace:'可替换',fixed:'固定电脑'},draft.fixedCpu?'fixed':'replace',k=>{
      draft.fixedCpu=k==='fixed'
      update()
    })
    const race=this.field<Seat['race']>('种族',seatRaceChoices(!self),draft.race,k=>{
      draft.race=k
      update()
    },true)
    const roster=this.field<Seat['rosterMode']>('人族编制',ROSTER_TITLE,draft.rosterMode,k=>draft.rosterMode=k)
    const strategies=this.field<Seat['profile']>('电脑策略',BRAINS,draft.profile,k=>draft.profile=k)
    const hint=el('p','vs-editor-note')
    this.options.append(tools,hint)
    const update=()=>{
      fixed.hidden=draft.role!=='cpu'
      race.hidden=draft.role!=='cpu'&&!self
      roster.hidden=race.hidden || (draft.race!=='terran'&&draft.race!=='random')
      roster.querySelector('h4')!.textContent=draft.race==='random'?'抽到泰伦帝国时使用':'人族编制'
      strategies.hidden=draft.role!=='cpu' || !this.showStrategy
      tools.hidden=!tools.childElementCount || draft.role!==source.role || !!draft.fixedCpu
      hint.textContent=draft.role==='empty'?'关闭后无人参战，也不允许玩家加入此席。':
        draft.role==='open'?'该席不安排电脑，可邀请玩家加入。':
        draft.role==='cpu'?draft.fixedCpu?'固定电脑保留到开战，不接受邀请或匹配。':
          '真人入席后电脑让位。公开招募时会等待真人入席。':''
    }
    update()
    this.apply.onclick=()=>{
      this.close()
      this.save(draft)
      if(!this.room)this.change(self?'self':'seats')
      this.list.querySelector<HTMLElement>('[data-slot="'+draft.team+'-'+draft.index+'"]')?.focus({preventScroll:true})
    }
    this.picker.showModal()
  }

  private batch(){
    if(!this.host || this.scripted || this.locked)return
    this.start('批量设置电脑')
    const state:Batch={task:'fill',side:'both'}
    let profile:Seat['profile']='full'
    let rosterMode:Seat['rosterMode']|'keep'='keep'
    let lock:'keep'|'replace'|'fixed'='keep'
    this.field<Batch['side']>('队伍',{both:'全部',first:this.lineup.sideLabel(0),second:this.lineup.sideLabel(1)},state.side,key=>state.side=key)
    this.field<Batch['task']>('操作',{fill:'填补空位',set:'统一设置',clear:'移除电脑'},state.task,key=>{
      state.task=key
      settings.hidden=key==='clear'||!this.showStrategy
      roster.hidden=fixed.hidden=key==='clear'
    })
    const fixed=this.field<'keep'|'replace'|'fixed'>('电脑席位',{keep:'保持各自',replace:'可替换',fixed:'固定电脑'},lock,k=>lock=k)
    const roster=this.field<Seat['rosterMode']|'keep'>('人族编制',{keep:'保持各自',...ROSTER_TITLE},rosterMode,k=>rosterMode=k)
    const settings=this.field<Seat['profile']>('电脑策略',BRAINS,profile,k=>profile=k)
    settings.hidden=!this.showStrategy
    this.options.append(el('p','vs-editor-note','仅修改电脑和空位。真人、关闭和等待匹配确认的席位保持不变。'))
    this.apply.onclick=()=>{
      this.close()
      for(const seat of this.lineup.current){
        if(!canBatch(seat) || (state.side==='first'&&seat.team!==0) || (state.side==='second'&&seat.team!==1))continue
        if(state.task==='fill' ? seat.role!=='open' : seat.role!=='cpu')continue
        const draft={...seat}
        draft.role=state.task==='clear'?'open':'cpu'
        if(lock!=='keep')draft.fixedCpu=lock==='fixed'
        if(rosterMode!=='keep'&&(seat.race==='terran'||seat.race==='random'))draft.rosterMode=rosterMode
        draft.profile=profile
        this.save(draft)
      }
      if(!this.room)this.change('seats')
    }
    this.picker.showModal()
  }

  private status(s:Seat) {
    if(s.pending)return '待确认'
    if(this.scripted)return '本人'
    if(s.role==='cpu')return this.showStrategy?BRAINS[s.profile]:'默认'
    if(s.role==='open')return this.room && !this.room.isPrivate?'招募中':'待邀请'
    if(s.role==='empty')return '—'
    if(!this.room)return '—'
    return !s.connected?'断线':s.isHost?'房主':s.ready?'已准备':'未准备'
  }

  private row(s:Seat,name:string) {
    const row=el('div','vs-slot '+s.role)
    const empty=s.role==='empty'||s.role==='open'||s.pending
    const who=el('span','vs-who')
    const seatType=s.role==='cpu'&&!s.pending?(s.fixedCpu?'固定电脑':'可替换电脑'):''
    const text=el('b','vs-player-name',name)
    text.title=seatType?name+' · '+seatType:name
    const badge=el('i','vs-slot-number',String(this.lineup.campNumber(s)))
    badge.style.setProperty('--shield',colorForTeam(teamId(s)))
    who.append(badge,text)
    const species=el('span','vs-species')
    if(!empty){
      species.append(raceBadge(s.race),el('span','',raceLabel(s.race,s.rosterMode,true)))
      species.title=raceLabel(s.race,s.rosterMode)
    }else species.textContent='—'
    const status=this.status(s)
    const label=el('span','vs-brain',status==='—'?'':status)
    if(s.pending){
      row.classList.add('vs-pending')
      row.title='匹配玩家正在确认，此席暂不可调整'
    }else if(s.role==='cpu' && s.fixedCpu)row.classList.add('vs-fixed')
    if(this.room && (s.role==='player'||s.role==='self')){
      label.dataset.state=!s.connected?'offline':s.isHost?'host':s.ready?'ready':'waiting'
    }
    row.append(who,species,label)
    if(this.locked||s.pending)return row
    if(!this.host && s.role!=='self' && !canInviteSeat(s))return row
    const key=button('','vs-edit-slot')
    key.dataset.slot=s.team+'-'+s.index
    key.setAttribute('aria-haspopup','dialog')
    const action=s.role==='player'?'管理玩家':
      canInviteSeat(s)?(this.host?'编辑或邀请好友':'换到此席'):'编辑'
    key.title=[this.lineup.campLabel(s),name,seatType,species.title,status,action].filter(Boolean).join('，')
    key.setAttribute('aria-label',key.title)
    key.onclick=()=>this.edit(s)
    row.append(key)
    if(!this.room && s===this.lineup.opponent && s.role==='cpu'){
      const cycle=button('','vs-cycle-race')
      cycle.dataset.lobbyCmd='cycle-ai'
      cycle.title='点击图标快速换族，点击席位选择编制 · '+species.title
      cycle.setAttribute('aria-label',cycle.title)
      species.append(cycle)
    }
    return row
  }

  private tray(side:Side,names:ReadonlyMap<Seat,string>) {
    const name=this.lineup.sideLabel(side)
    const group=this.lineup.group(side)
    const tray=el('section','vs-team '+(side===0?'vs-ally':'vs-enemy'))
    const header=el('header','vs-team-header')
    header.append(el('h3','',name))
    if(this.host && this.callbacks){
      const add=button('＋ 邀请','vs-key vs-add v19-btn')
      add.dataset.inviteSide=String(side)
      const candidate=this.lineup.candidate(side)
      add.disabled=this.locked || !candidate
      add.title=add.disabled?(group.some(s=>s.role==='empty')?'可先开启已关闭的席位':name+'暂无可邀请的席位'):'邀请好友加入'+name
      add.setAttribute('aria-label',add.title)
      add.onclick=()=>this.invite(side,candidate)
      header.append(add)
    }
    const labels=el('div','vs-columns')
    for(const label of ['席位','种族 / 编制',this.room?'状态':'策略'])labels.append(el('span','',label))
    tray.append(header,labels,...group.map(s=>this.row(s,names.get(s)!)))
    return tray
  }

  render(normalGame:boolean,room?:RoomStateSnapshot|null,playerId?:string,scripted=false) {
    this.normalGame=normalGame
    this.room=room??undefined
    this.host=!room || room.hostPlayerId===playerId
    this.scripted=scripted
    const current=this.lineup.current
    const structure=JSON.stringify([room?.code,room?.hostPlayerId,room?.mapRevision,room&&playerId,this.locked,scripted,
      current.map(s=>[s.team,s.index,s.role,s.playerId,s.pending,s.fixedCpu])])
    // Never send an open edit to a replacement player after an incoming join, swap or map change.
    if(this.structure!==structure){
      this.close()
      this.structure=structure
    }
    const sig=JSON.stringify([structure,normalGame,room?.isPrivate,current])
    if(this.last===sig)return
    this.last=sig
    const names=occupantNames(current)
    this.roster.dataset.size=String(this.lineup.size)
    this.list.style.setProperty('--vs-slot-count',String(this.lineup.capacity))
    this.batchButton.hidden=!this.host||scripted
    this.batchButton.disabled=this.locked||!current.some(canBatch)
    if(scripted){
      const tray=el('section','vs-team vs-ally')
      const header=el('header','vs-team-header')
      header.append(el('h3','','我的阵营'))
      tray.append(header,this.row(this.lineup.self,names.get(this.lineup.self)!))
      this.list.replaceChildren(tray)
    }else this.list.replaceChildren(this.tray(0,names),this.tray(1,names))
  }
}
