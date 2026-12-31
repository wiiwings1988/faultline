import type {MatchmakingProposalState, MultiplayerStateSnapshot} from '../../../../application/contracts.ts'
import type {MatchRules} from '../../../../domain/shared.ts'
import type {RaceId, UIPageContext, UIServices} from '../../types.ts'
import {el, mkBtn, plainMapTitle, raceBadge, RACES, RACE_TITLE, ROSTER_SHORT, RULES, RULE_TITLE, hasCrosscraftPacks} from '../multiplayer/helpers.ts'

type Selection = {rules:MatchRules; race:RaceId|'random'}
const choices=new WeakMap<UIServices,Selection>()
const elapsed=(since:number,now:number)=>{
  const seconds=Math.max(0,Math.floor((now-since)/1000))
  return [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}

/** The queue survives menu changes. Only the server ticket or proposal changes
 * the current phase. Neither opening this panel nor changing a choice enqueues. */
export class TavernMatch {
  private readonly controller=new AbortController()
  private readonly panel=el('section','qm-panel v19-plate-box')
  private readonly setup=el('div','qm-setup')
  private readonly ruleRow=el('div','qm-rules')
  private readonly raceRow=el('div','qm-races')
  private readonly detail=el('small','qm-detail')
  private readonly info=el('p','qm-info')
  private readonly start=mkBtn('开始匹配','v19-btn amber qm-start')
  private readonly queue=el('div','qm-queue')
  private readonly searching=el('b')
  private readonly meta=el('span')
  private readonly timer=el('time')
  private readonly cancel=mkBtn('取消匹配','v19-btn qm-cancel')
  private readonly dialog=el('dialog','qm-proposal v19-boiler-box')
  private readonly heading=el('h2')
  private readonly map=el('strong','qm-map')
  private readonly sides=el('div','qm-sides')
  private readonly confirmed=el('p','qm-confirmed')
  private readonly progress=el('progress')
  private readonly seconds=el('time')
  private readonly yes=mkBtn('接受对局','v19-btn amber')
  private readonly no=mkBtn('拒绝')
  private readonly mp: UIServices['multiplayer']
  private readonly selection:Selection
  private expanded=false
  private pending=false
  private timeout=0
  private interval=0
  private proposal=''
  private lastExpiry=0
  private requeued=false
  private roster=''
  private prevError=''
  private error=''
  private queued=false
  private previousPartySize=0
  private disposed=false

  constructor(
    private readonly root:HTMLElement,
    private readonly context:()=>UIPageContext,
    private readonly onStart?:()=>void,
    private readonly onProposal?:()=>void,
    private readonly inline=false,
  ){
    const {services,state}=context()
    this.mp=services.multiplayer
    this.selection=choices.get(services)??{rules:'starcraft',race:state.playerRace}
    choices.set(services,this.selection)
    const {signal}=this.controller
    this.panel.setAttribute('aria-label','快速匹配')
    this.panel.classList.toggle('qm-inline',inline)
    const head=el('header')
    head.append(el('h3','','快速匹配'),this.detail)
    if(!inline){
      const close=mkBtn('×','qm-close','收起匹配选项')
      close.setAttribute('aria-label',close.title)
      close.onclick=()=>this.close()
      head.append(close)
    }
    this.ruleRow.setAttribute('role','group')
    this.ruleRow.setAttribute('aria-label','选择对战规则')
    for(const rule of RULES){
      const b=mkBtn(RULE_TITLE[rule])
      b.dataset.rule=rule
      b.disabled=rule==='warcraft'&&!hasCrosscraftPacks
      b.onclick=()=>{
        this.selection.rules=rule
        services.playSound('tab')
        this.refreshSelection()
      }
      this.ruleRow.append(b)
    }
    this.raceRow.setAttribute('role','group')
    this.raceRow.setAttribute('aria-label','选择出战阵营')
    for(const race of [...RACES,'random'] as const){
      const b=mkBtn(RACE_TITLE[race])
      b.dataset.race=race
      b.prepend(raceBadge(race))
      b.onclick=()=>{
        this.selection.race=race
        if(race==='random')services.playSound('tab')
        else services.playSound('faction',race)
        this.refreshSelection()
      }
      this.raceRow.append(b)
    }
    this.info.setAttribute('role','status')
    this.start.onclick=()=>this.enqueue()
    this.setup.append(head,this.ruleRow,this.raceRow,this.info,this.start)
    const status=el('div')
    status.append(this.searching,this.meta)
    this.cancel.onclick=()=>{
      if(!this.mp?.getState().matchmaking.ticket)return
      services.playSound('close')
      this.mp.leaveMatchmaking()
    }
    this.queue.append(status,this.timer,this.cancel)
    this.panel.append(this.setup,this.queue)
    this.panel.addEventListener('click',e=>e.stopPropagation())
    this.panel.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')e.stopPropagation()})
    if(!inline){
      document.addEventListener('pointerdown',e=>{
        if(this.expanded&&!this.panel.contains(e.target as Node))this.close()
      },{capture:true,signal})
      window.addEventListener('keydown',e=>{
        if(e.key!=='Escape'||(!this.modalOpen&&!this.expanded))return
        e.preventDefault()
        e.stopImmediatePropagation()
        if(!this.modalOpen)this.close()
      },{capture:true,signal})
    }
    this.dialog.setAttribute('aria-label','确认匹配对局')
    this.dialog.addEventListener('cancel',e=>e.preventDefault())
    this.dialog.addEventListener('click',e=>e.stopPropagation())
    this.dialog.addEventListener('keydown',e=>e.stopPropagation())
    this.heading.tabIndex=-1
    this.heading.autofocus=true
    this.confirmed.setAttribute('aria-live','polite')
    this.progress.max=10000
    this.progress.setAttribute('aria-label','剩余确认时间')
    const time=el('div','qm-time')
    time.append(this.progress,this.seconds)
    const actions=el('footer')
    this.no.onclick=()=>this.respond(false)
    this.yes.onclick=()=>this.respond(true)
    actions.append(this.no,this.yes)
    this.dialog.append(this.heading,this.map,this.sides,this.confirmed,time,actions)
    root.append(this.panel,this.dialog)
    const detach=this.mp?.subscribe(st=>this.sync(st))
    if(detach)signal.addEventListener('abort',detach,{once:true})
    const presence=this.mp?.tavern?.subscribe(({state})=>{
      if(!this.setup.hidden&&(state?.party?.members.length??1)!==this.previousPartySize)this.refreshSelection()
    })
    if(presence)signal.addEventListener('abort',presence,{once:true})
    this.prevError=this.mp?.getState().error??''
    this.refreshSelection()
    this.sync(this.mp?.getState())
  }

  private get now(){return this.mp?.serverNow?.()??Date.now()}
  get modalOpen(){return this.dialog.open}

  open(){
    const st=this.mp?.getState()
    if(st?.room||st?.inMatch)return
    if(!st?.matchmaking.ticket&&!st?.matchmaking.proposal){
      this.expanded=true
      this.context().services.playSound('popup')
      this.error=''
    }
    this.sync(st)
    if(!this.setup.hidden)this.ruleRow.querySelector<HTMLButtonElement>('button[aria-pressed=true]')?.focus({preventScroll:true})
  }

  close(){
    if(!this.expanded)return
    this.context().services.playSound('close')
    this.expanded=false
    this.sync(this.mp?.getState())
  }

  dispose(){
    this.disposed=true
    this.controller.abort()
    window.clearInterval(this.interval)
    window.clearTimeout(this.timeout)
    this.dialog.close()
    this.dialog.remove()
    this.panel.remove()
    this.root.classList.remove('tv-match-active')
  }

  private refreshSelection(){
    const {rules,race}=this.selection
    this.setup.querySelectorAll<HTMLButtonElement>('[data-race],[data-rule]').forEach(b=>{
      const chosen=b.dataset.race===race||b.dataset.rule===rules
      b.classList.toggle('amber',chosen)
      b.setAttribute('aria-pressed',String(chosen))
    })
    const count=this.mp?.tavern?.snapshot().state?.party?.members.length??1
    this.previousPartySize=count
    const roster=race==='random'||race==='terran'?' · '+ROSTER_SHORT[this.context().state.rosterMode]:''
    this.detail.textContent=(count>1?count+' 人组队':'单人')+roster
    const st=this.mp?.getState()
    const reason=count>4?'同队最多 4 人，请调整队伍或自行开桌。':!st?'未启用联机服务':st.transport!=='server'?'请先退出直连房间':
      st.status!=='connected'?(st.status==='disconnected'?'尚未连接房间服':'正在连接房间服…'):
      !st.supportsQuickMatch?'当前房间服不支持快速匹配，请更新房间服。':''
    this.ruleRow.inert=this.raceRow.inert=this.pending
    this.start.disabled=count>4||this.pending||!!reason&&st?.status!=='disconnected'
    this.start.textContent=this.pending?'正在报名…':st?.status==='disconnected'?'连接服务器':'开始匹配'
    const message=reason||this.error||(count>1?'队员各自选择相同规则并报名，全员到齐后一起匹配。':'自动寻找对局，找到后有 10 秒确认。')
    if(this.info.textContent!==message)this.info.textContent=message
    this.info.classList.toggle('error',!!reason||!!this.error)
  }

  private enqueue(){
    const st=this.mp?.getState()
    if(!st||!this.mp||this.pending||st.room||st.inMatch||st.matchmaking.ticket||st.matchmaking.proposal)return
    if(st.status==='disconnected'){this.mp.connect();return}
    if(st.status!=='connected'||st.transport!=='server'||!st.supportsQuickMatch)return
    this.pending=true
    this.requeued=false
    this.error=''
    this.prevError=''
    this.refreshSelection()
    const {rules,race}=this.selection
    const ctx=this.context()
    ctx.services.playSound('confirm')
    this.onStart?.()
    this.timeout=window.setTimeout(()=>{
      this.pending=false
      this.error='未收到报名确认，请检查连接。'
      this.sync(this.mp?.getState())
    },10000)
    this.mp.joinMatchmaking({rules,teamSize:1,race,rosterMode:ctx.state.rosterMode,fillCpuOnTimeout:false,timeoutSec:0})
  }

  private respond(accept:boolean){
    const st=this.mp?.getState()
    const proposal=st?.matchmaking.proposal
    if(!this.mp||!proposal||proposal.proposalId!==this.proposal||st?.status!=='connected'||this.now>=proposal.expiresAt)return
    if(accept){
      if(proposal.acceptedByMe)return
      this.context().services.playSound('ready')
      this.mp.acceptMatchmaking(proposal.proposalId)
    }else{
      this.context().services.playSound('close')
      this.lastExpiry=0
      this.mp.declineMatchmaking(proposal.proposalId)
    }
  }

  private sync(state?:MultiplayerStateSnapshot){
    if(this.disposed)return
    const active=!state?.room&&!state?.inMatch
    const ticket=active?state?.matchmaking.ticket:null
    const proposal=active?state?.matchmaking.proposal:null
    if(this.proposal && ticket)this.requeued=true
    if(this.proposal && active && !ticket && !proposal && this.lastExpiry && this.now>=this.lastExpiry-100) {
      this.error='确认已超时，请重新匹配。'
      this.expanded=true
    }
    const error=state?.error??''
    if(error && (this.pending||this.queued||!!this.proposal) && error!==this.prevError){
      this.error=error
      if(active&&!ticket&&!proposal)this.expanded=true
    }
    this.prevError=error
    if(!active||ticket||proposal)this.expanded=false
    if(this.pending && (ticket||proposal||!active||this.error||state?.status!=='connected')){
      this.pending=false
      window.clearTimeout(this.timeout)
    }
    this.queued=!!ticket
    this.setup.hidden=!active||!!ticket||!!proposal||(!this.inline&&!this.expanded)
    this.queue.hidden=!ticket||!!proposal
    this.panel.hidden=this.setup.hidden&&this.queue.hidden
    if(!this.inline)this.root.classList.toggle('tv-match-active',!this.panel.hidden)
    if(!this.setup.hidden)this.refreshSelection()
    if(ticket){
      const waiting=ticket.waitingForParty??0
      this.searching.textContent=(waiting?'等队友':this.requeued?'继续匹配':'匹配中')+' · '+RULE_TITLE[ticket.rules??'starcraft']
      this.meta.textContent=state?.status!=='connected'?'正在恢复连接':waiting?'等待 '+waiting+' 名队友选择相同规则并报名':
        ((ticket.partySize??1)>1?ticket.partySize+' 人队伍 · ':'')+RACE_TITLE[ticket.race]
      this.cancel.disabled=state?.status!=='connected'
    }
    if(proposal){
      if(this.proposal!==proposal.proposalId){
        this.proposal=proposal.proposalId
        this.lastExpiry=proposal.expiresAt
        this.onProposal?.()
        this.context().services.playSound('popup')
      }
      this.showProposal(proposal)
    }else{
      this.proposal=''
      if(this.dialog.open)this.dialog.close()
    }
    if(ticket||proposal){
      if(!this.interval)this.interval=window.setInterval(()=>this.tick(),200)
      this.tick()
    }else if(this.interval){
      window.clearInterval(this.interval)
      this.interval=0
    }
  }

  private showProposal(p:MatchmakingProposalState){
    this.heading.textContent=p.fromPublic?'找到公开桌':'找到对局'
    this.map.textContent=plainMapTitle(p.mapTitle)+' · '+RULE_TITLE[p.rules??'starcraft']
    const roster=JSON.stringify(p.lineup)
    if(this.roster!==roster){
      this.roster=roster
      this.sides.replaceChildren()
      for(const side of [0,1]){
        const rows=p.lineup?.filter(s=>s.side===side)
        if(!rows?.length)continue
        const team=el('section','qm-team')
        team.append(el('h3','',side?'橙方':'蓝方'))
        for(const s of rows){
          const row=el('div','qm-player')
          const who=el('div')
          const label=s.role==='open'?'空位':s.name||'电脑'
          const status=s.role==='open'?'待加入':s.role==='cpu'?s.fixedCpu?'固定电脑':'可替换':s.accepted?'已确认':'待确认'
          who.append(el('b','',label),el('small','',s.role==='open'?'':RACE_TITLE[s.race]))
          who.title=label
          row.dataset.ready=String(s.role==='human'&&s.accepted)
          row.append(s.role==='open'?el('i'):raceBadge(s.race),who,el('span','',status))
          team.append(row)
        }
        this.sides.append(team)
      }
    }
    this.confirmed.textContent='本次匹配 · '+p.acceptedCount+' / '+p.totalHumans+' 人已确认'
    this.yes.textContent=p.acceptedByMe?'已确认，等待其他人':'接受对局'
    if(!this.dialog.open&&this.dialog.isConnected)this.dialog.showModal()
  }

  private tick(){
    const st=this.mp?.getState()
    const proposal=st?.matchmaking.proposal
    const ticket=st?.matchmaking.ticket
    if(ticket){
      const time=elapsed(ticket.startedAt,this.now)
      if(this.timer.textContent!==time)this.timer.textContent=time
    }
    if(proposal&&this.dialog.open){
      const remaining=Math.max(0,proposal.expiresAt-this.now)
      this.seconds.textContent=Math.ceil(remaining/1000)+' 秒'
      this.progress.value=remaining
      this.no.disabled=remaining===0||st?.status!=='connected'
      this.yes.disabled=this.no.disabled||proposal.acceptedByMe
    }
  }
}
