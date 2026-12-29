import {badges as crests,hasWcAssets} from './view.ts'
import {BRAINS, LEVELS, Lineup, RACE_CHOICES, RACE_TITLE, ROSTER_TITLE, occupant, raceLabel, type Seat, type Side} from './lineup.ts'

const sides = ['我方','敌方']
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
  const badge = document.createElement('img')
  badge.src = crests[race]
  badge.alt = ''
  badge.draggable = false
  return badge
}

type Change = 'seats' | 'mode' | 'self'
type Batch = {task:'fill'|'set'|'clear', side:'both'|'ally'|'foe'}

/** Roster editing stays inside the panel. The native dialog traps focus;
 * select and key events from here are not lobby or battlefield commands. */
export class SeatPanel {
  private readonly picker: HTMLDialogElement
  private readonly form: HTMLElement
  private readonly options: HTMLElement
  private readonly title: HTMLElement
  private readonly error: HTMLElement
  private readonly apply: HTMLButtonElement
  private readonly roster: HTMLElement
  private readonly panel: HTMLElement
  private readonly list: HTMLElement
  private normalGame = true
  private last = ''

  constructor(
    private readonly root: HTMLElement,
    private readonly lineup: Lineup,
    private readonly change: (type:Change)=>void,
    private readonly mode: 'solo'|'room'|'match' = 'solo',
  ) {
    this.roster=root.querySelector<HTMLElement>('.vs-roster')!
    this.panel=root.querySelector<HTMLElement>('.vs-offline-body')!
    this.list=this.panel.querySelector<HTMLElement>('.vs-teams')!
    this.picker=document.createElement('dialog')
    this.picker.className='vs-seat-editor'
    this.picker.setAttribute('aria-label','席位配置')
    this.form=el('section','vs-editor-body v19-boiler-box')
    const header=el('header','vs-editor-title')
    this.title=el('h3','')
    const close=button('×','v19-btn vs-editor-close')
    close.setAttribute('aria-label','关闭')
    const cancel=button('取消')
    close.onclick=cancel.onclick=()=>this.picker.close()
    header.append(this.title,close)
    this.options=el('div','vs-options')
    this.error=el('div','vs-editor-error')
    this.error.setAttribute('role','alert')
    const actions=el('footer','')
    this.apply=button('确定','v19-btn amber')
    actions.append(cancel,this.apply)
    this.form.append(header,this.options,this.error,actions)
    this.picker.append(this.form)
    this.picker.onclick=e=>{if(e.target===this.picker)this.close()}
    root.append(this.picker)
    const modes=this.panel.querySelector<HTMLElement>('.vs-modes')!
    for (let n=1;n<=4;n++){
      const b=button(n+'V'+n)
      b.dataset.teamSize=String(n)
      b.onclick=()=>{
        if(n===lineup.size)return
        lineup.resize(n)
        change('mode')
      }
      modes.append(b)
    }
    const batch=this.panel.querySelector<HTMLButtonElement>('[data-vs-batch]')!
    batch.hidden=this.mode!=='solo'
    batch.onclick=()=>this.batch()
  }

  get editing(){return this.picker.open}
  close(){if(this.editing)this.picker.close()}
  dispose(){this.close();this.picker.remove()}

  private field<T extends string>(label:string, values:Partial<Record<T,string>>, selected:T, update:(k:T)=>void, badges=false) {
    const section=el('section','vs-option-row')
    const group=el('div','vs-radio')
    group.setAttribute('role','group')
    group.setAttribute('aria-label',label)
    section.append(el('h4','',label),group)
    for(const key of Object.keys(values) as T[]){
      if (badges && !hasWcAssets && key.startsWith('wc_')) continue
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
        update(key)
      }
      group.append(b)
    }
    this.options.append(section)
    return section
  }

  private start(title:string) {
    this.options.replaceChildren()
    this.title.textContent=title
    this.error.textContent=''
    this.apply.textContent='确定'
  }

  private edit(source:Seat,adding=false) {
    const draft={...source}
    const self=draft.role==='self',wasSize=this.lineup.size
    const replacement=adding && source.index<=wasSize && source.role==='cpu'
    this.start((adding?'新增玩家':'编辑席位')+' · '+sides[draft.team]+' '+draft.index)
    if(adding){
      draft.role='player'
      draft.name=''
      this.apply.textContent='添加'
    }
    const field=el('label','vs-name-field')
    const input=document.createElement('input')
    input.type='text'
    input.autocomplete='off'
    input.maxLength=14
    input.placeholder='输入玩家名称'
    input.value=draft.name
    field.append(el('span','','玩家名称'),input)
    const update=()=>{
      field.hidden=draft.role!=='player'
      race.hidden=draft.role==='empty'
      roster.hidden=race.hidden||draft.role==='open'||(draft.race!=='terran'&&draft.race!=='random')
      roster.querySelector('h4')!.textContent=draft.race==='random'?`抽到${RACE_TITLE.terran}时使用`:'人族编制'
      difficulty.hidden=draft.role!=='cpu' || !strategies && draft.index===1 && wasSize===1
      this.error.textContent=''
      const msg=draft.role==='player'?'玩家名称仅用于本地排阵，不发送邀请。':
        draft.role==='open'?'为稍后加入的玩家保留此位置。':''
      hint.textContent=(adding && draft.index>wasSize?'队伍将扩为 '+draft.index+'V'+draft.index+'。':
        replacement?'确认后将替换本席电脑。':'')+msg
    }
    if(!self)this.field<Seat['role']>('席位',{player:'玩家',cpu:'电脑',open:'预留',empty:'空位'},draft.role,k=>{
      draft.role=k
      update()
      if(k==='player')input.focus()
    })
    this.options.append(field)
    const race=this.field<Seat['race']>('种族',self?RACE_CHOICES:RACE_TITLE,draft.race,k=>{
      draft.race=k
      update()
    },true)
    const roster=this.field<Seat['rosterMode']>('人族编制',ROSTER_TITLE,draft.rosterMode,k=>draft.rosterMode=k)
    const strategies=wasSize===1 && source.index===1 && this.normalGame
    const difficulty=strategies
      ?this.field('电脑策略',BRAINS,draft.profile,k=>draft.profile=k)
      :this.field('预演难度',LEVELS,draft.level,k=>draft.level=k)
    const hint=el('p','vs-editor-note')
    this.options.append(hint)
    update()
    this.apply.onclick=()=>{
      draft.name=input.value.trim()
      const err=this.lineup.checkName(draft)
      if(err){this.error.textContent=err;input.focus();return}
      this.close()
      this.lineup.save(draft)
      this.change(self?'self':wasSize!==this.lineup.size?'mode':'seats')
      this.list.querySelector<HTMLElement>('[data-slot="'+draft.team+'-'+draft.index+'"]')?.focus({preventScroll:true})
    }
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();this.apply.click()}}
    this.picker.showModal()
    if(!field.hidden)input.focus()
  }

  private batch(){
    this.start('批量设置电脑')
    const state:Batch={task:'fill',side:'both'}
    let profile:Seat['profile']='full', level:Seat['level']='normal'
    let rosterMode:Seat['rosterMode']|'keep'='keep'
    this.field<Batch['side']>('队伍',{both:'双方',ally:'我方',foe:'敌方'},state.side,key=>state.side=key)
    this.field<Batch['task']>('操作',{fill:'填补空位',set:'统一设置',clear:'移除电脑'},state.task,key=>{
      state.task=key
      settings.hidden=key==='clear'||(this.lineup.size===1&&!this.normalGame)
      roster.hidden=key==='clear'
    })
    const roster=this.field<Seat['rosterMode']|'keep'>('人族编制',{keep:'保持各自',...ROSTER_TITLE},rosterMode,k=>rosterMode=k)
    const settings=this.lineup.size===1
      ?this.field<Seat['profile']>('电脑策略',BRAINS,profile,k=>profile=k)
      :this.field<Seat['level']>('预演难度',LEVELS,level,k=>level=k)
    settings.hidden=this.lineup.size===1&&!this.normalGame
    this.options.append(el('p','vs-editor-note','保留已命名的玩家。填补空位时，预留席也将改为电脑。'))
    this.apply.onclick=()=>{
      for(const s of this.lineup.current){
        if(s.role==='self'||s.role==='player'||(state.side==='ally'&&s.team!==0)||(state.side==='foe'&&s.team!==1))continue
        if(state.task==='clear'){if(s.role==='cpu')s.role='empty';continue}
        if(state.task==='fill' && s.role==='cpu' || state.task==='set' && s.role!=='cpu')continue
        s.role='cpu'
        if(rosterMode!=='keep'&&(s.race==='terran'||s.race==='random'))s.rosterMode=rosterMode
        if(this.lineup.size===1)s.profile=profile
        else s.level=level
      }
      this.close()
      this.change('seats')
    }
    this.picker.showModal()
  }

  private row(s:Seat,summary=false) {
    const row=el('div','vs-slot '+s.role)
    const waiting=this.mode!=='solo' && s.role!=='self'
    const empty=s.role==='empty'||waiting
    const id=s.team+'-'+s.index
    const who=el('span','vs-who')
    who.append(el('i','vs-slot-number',String(s.index)),el('b','vs-player-name',waiting?(this.mode==='match'?'待匹配':'空位'):occupant(s)))
    const species=el('span','vs-species')
    const label=raceLabel(s.race,s.rosterMode)
    if(!empty)species.append(raceBadge(s.race),el('span','',raceLabel(s.race,s.rosterMode,true)))
    else species.textContent='—'
    if(!empty)species.title=label
    const brain=this.mode!=='solo'?(waiting?(this.mode==='match'?'自动':'开放'):(this.mode==='match'?'自己':'房主')):s.role!=='cpu'?'—':this.lineup.size>1?LEVELS[s.level]:this.normalGame?BRAINS[s.profile]:'默认'
    const level=el('span','vs-brain',brain)
    row.append(who,species,level)
    if(summary||waiting)return row
    const key=button('','vs-edit-slot')
    key.dataset.slot=id
    key.setAttribute('aria-haspopup','dialog')
    key.setAttribute('aria-label',[sides[s.team]+s.index+'号席',occupant(s),empty?'':label,brain,'编辑'].join('，'))
    key.title='编辑 '+occupant(s)+' · '+sides[s.team]+s.index+'号席'+(empty?'':' · '+label)
    key.onclick=()=>this.edit(s,empty)
    row.append(key)
    if(s===this.lineup.opponent && s.role==='cpu'){
      const cycle=button('','vs-cycle-race')
      cycle.dataset.lobbyCmd='cycle-ai'
      cycle.title='点击图标快速换族，点击席位选择编制 · '+label
      cycle.setAttribute('aria-label',cycle.title)
      species.append(cycle)
    }
    return row
  }

  render(normalGame:boolean) {
    this.normalGame=normalGame
    const sig=JSON.stringify([normalGame,this.lineup.current])
    if(this.last===sig)return
    this.last=sig
    if (!this.panel.hidden) this.roster.dataset.size=String(this.lineup.size)
    this.panel.querySelectorAll<HTMLButtonElement>('[data-team-size]').forEach(b=>{
      const selected=Number(b.dataset.teamSize)===this.lineup.size
      b.setAttribute('aria-pressed',String(selected))
      b.classList.toggle('amber',selected)
    })
    this.list.replaceChildren(...([0,1] as Side[]).map(side=>{
      const tray=el('section','vs-team '+(side?'vs-enemy':'vs-ally'))
      const header=el('header','vs-team-header')
      const candidate=this.lineup.candidate(side)
      const add=button('＋ 新增玩家','v19-btn vs-add')
      add.dataset.addPlayer=String(side)
      add.disabled=!candidate
      add.title=candidate?'在'+sides[side]+'新增玩家':'队伍已满'
      add.setAttribute('aria-label',add.title)
      add.onclick=()=>{if(candidate)this.edit(candidate,true)}
      header.append(el('h3','',sides[side]))
      if(this.mode==='solo')header.append(add)
      const labels=el('div','vs-columns')
      for(const label of ['席位','种族 / 编制',this.mode!=='solo'?'状态':this.lineup.size===1?'策略':'难度'])labels.append(el('span','',label))
      tray.append(header,labels,...this.lineup.group(side).map(s=>this.row(s)))
      return tray
    }))
  }

  summary(scope: HTMLElement){
    for(const side of [0,1] as Side[]){
      const rows=this.lineup.group(side).map(s=>this.row(s,true))
      scope.querySelector('[data-team="'+side+'"]')!.replaceChildren(...rows)
    }
  }
}
