import type {TavernTable,TavernTableSeat} from '../../../../application/contracts.ts'
import type {UIPageContext} from '../../types.ts'
import {el,mkBtn,plainMapTitle,raceBadge,RACE_TITLE,RULE_TITLE} from '../multiplayer/helpers.ts'

type Options={
  context:()=>UIPageContext
  back:()=>void
  join:(code:string,team:number)=>void
  person:(id:string)=>void
  resume:()=>void
  leave:()=>void
}

const maps={ashes:'灰烬之地',coastal:'断潮矿湾',storm:'风暴矿脊',training:'训练场',lab:'训练场',local:'自定义地图'}
const sides=['蓝方','橙方']
const canTake=(table:TavernTable,s:TavernTableSeat)=>
  !!table.code && !table.locked && table.status==='lobby' && !table.countdownEndsAt &&
  s.joinable===true && !s.fixedCpu && (s.role==='cpu'||s.role==='open')

/** A read-only lens on a public snapshot. The only admission path is a
 * deliberate click on an available seat, through the normal room flow. */
export class TavernInspector {
  private readonly root=el('aside','tv-table-inspector v19-plate-box')
  private readonly head=el('div','tv-inspector-head')
  private readonly roster=el('div','tv-inspector-roster')
  private readonly footer=el('footer')
  private readonly timer=el('time')
  private signature=''
  private interval=0
  private table?:TavernTable

  constructor(container:HTMLElement,private readonly opts:Options){
    this.root.hidden=true
    this.root.setAttribute('aria-label','桌边详情')
    this.head.setAttribute('role','status')
    this.root.append(this.head,this.roster,this.footer)
    this.root.addEventListener('click',event=>event.stopPropagation())
    container.append(this.root)
  }

  private stopTimer(){
    window.clearInterval(this.interval)
    this.interval=0
    this.timer.remove()
  }
  private count(until:number,starting:boolean){
    const tick=()=>{
      const seconds=Math.max(0,Math.ceil((until-(this.opts.context().services.multiplayer?.serverNow?.()??Date.now()))/1000))
      const next=seconds ? (starting?'开战 ':'确认 ')+seconds+' 秒' : starting?'即将开战':'等待结果'
      if(this.timer.textContent!==next)this.timer.textContent=next
      if(!seconds)window.clearInterval(this.interval)
    }
    this.interval=window.setInterval(tick,250)
    tick()
  }
  private available(){
    const ctx=this.opts.context()
    const st=ctx.services.multiplayer?.getState()
    return !ctx.state.busy && st?.status==='connected' && st.transport==='server' && !st.room &&
      !st.inMatch && !st.matchmaking.ticket && !st.matchmaking.proposal
  }

  update(table:TavernTable|null):void {
    this.table=table??undefined
    if(!table){
      this.stopTimer()
      this.root.hidden=true
      this.signature=''
      return
    }
    const mp=this.opts.context().services.multiplayer
    const st=mp?.getState()
    const self=mp?.tavern?.snapshot().state?.self.id
    const mine=!!(table.code && st?.room?.code===table.code || self && table.seats.some(p=>p.id===self))
    const canLeave=st?.room?.mapBased && st.room.code===table.code && !table.locked
    const playing=table.status==='playing'
    const lineup=table.lineup??[]
    const seats=table.lineup?.length?lineup:table.seats
    const waiting=!!(st?.matchmaking.ticket || st?.matchmaking.proposal)
    const allowed=!mine && this.available()
    const signature=JSON.stringify([table.tableId,table.slot,table.code,table.mapTitle,table.mapId,table.rules,
      table.status,table.countdownEndsAt,table.proposalId,table.expiresAt,table.locked,table.scripted,
      seats,self,mine,allowed,canLeave,waiting])
    if(this.signature===signature)return
    const active=this.root.querySelector<HTMLButtonElement>('button:focus')?.dataset.inspect
    const scroll=table.tableId===this.root.dataset.table ? this.roster.scrollTop : 0
    this.signature=signature
    this.root.dataset.table=table.tableId??''
    this.root.hidden=false
    this.stopTimer()
    const stage=playing?'对战中':table.countdownEndsAt?'即将开战':table.proposalId?'集结中':
      table.locked?'仅限邀请':'公开招募'
    const title=el('header')
    title.append(el('b','',String(table.slot+1).padStart(2,'0')+' 号桌'),el('span','',stage))
    if(!playing && (table.countdownEndsAt || table.expiresAt)){
      title.append(this.timer)
      this.count((table.countdownEndsAt??table.expiresAt)!,!!table.countdownEndsAt)
    }
    const map=el('h3','',plainMapTitle(table.mapTitle || (table.mapId && maps[table.mapId]) || '正在选图'))
    map.title=map.textContent??''
    const details=[table.scripted?'自定义玩法':table.rules ? RULE_TITLE[table.rules] : '训练规则']
    const need=lineup.filter(s=>canTake(table,s)).length
    const pending=lineup.filter(s=>s.role==='pending')
    if(!playing){
      details.push('已入座 '+(lineup.length?lineup.filter(s=>s.role==='human').length:table.seats.length))
      if(pending.length)details.push('待确认 '+pending.filter(s=>!s.ready).length)
      if(!table.locked && !table.countdownEndsAt && (need || !pending.length))
        details.push(need?'可加入 '+need+' 席':'已满员')
    }
    this.head.replaceChildren(title,map,el('p','',details.join(' · ')))
    this.roster.replaceChildren()
    for (const side of [0,1] as const){
      const list=lineup.filter(s=>s.side===side && !(playing && (s.role==='empty'||s.role==='open')))
        .sort((a,b)=>a.slotIndex-b.slotIndex)
      if(!list.length)continue
      const group=el('section','tv-inspector-side')
      group.dataset.side=String(side)
      const label=el('h4','',sides[side])
      const open=list.filter(s=>canTake(table,s)).length
      if(open)label.append(el('small','','可加入 '+open+' 席'))
      group.append(label,...list.map(s=>this.row(table,s,self,allowed)))
      this.roster.append(group)
    }
    // Older rooms may supply only the list of people. Never infer a side
    // or a vacant seat from the order in which their models were loaded.
    if(!lineup.length){
      for(const person of table.seats)this.roster.append(this.name(person.id,person.name))
    }
    const back=mkBtn('返回全景','v19-btn')
    back.dataset.inspect='back'
    back.onclick=()=>this.opts.back()
    this.footer.replaceChildren(back)
    if(canLeave&&!playing){
      const leave=mkBtn('离桌','v19-btn','退出当前对战桌，释放席位')
      leave.dataset.inspect='leave'
      leave.onclick=()=>this.opts.leave()
      this.footer.append(leave)
    }
    if(mine&&!playing&&!table.countdownEndsAt){
      const resume=mkBtn('继续备战','v19-btn amber')
      resume.dataset.inspect='resume'
      resume.onclick=()=>this.opts.resume()
      this.footer.append(resume)
    }else if(!mine && waiting && need)this.footer.append(el('small','','取消匹配后可入座'))
    this.roster.scrollTop=scroll
    if(active)Array.from(this.root.querySelectorAll('button')).find(b=>b.dataset.inspect===active)?.focus({preventScroll:true})
  }

  private name(id:string,label:string){
    const b=mkBtn(label,'tv-inspector-person','查看 '+label+' 的名片与战绩')
    b.dataset.inspect='person-'+id
    b.setAttribute('aria-label',b.title)
    b.onclick=()=>this.opts.person(id)
    return b
  }

  private row(table:TavernTable,s:TavernTableSeat,self:string|undefined,allowed:boolean){
    const row=el('div','tv-inspector-seat')
    const playing=table.status==='playing'
    row.dataset.role=s.role
    const identity=s.identity
    const title=identity?.name || s.name || (s.role==='cpu'?'电脑':s.role==='empty'?'关闭':'空位')
    const race=el('span','tv-inspector-race')
    if(s.role!=='open' && s.role!=='empty')race.append(raceBadge(s.race),RACE_TITLE[s.race])
    if(identity?.id && identity.id===self)row.dataset.mine='true'
    row.append(el('i','',String(s.slotIndex)),identity?this.name(identity.id,title):el('b','',title),race)
    if(allowed && canTake(table,s)){
      const join=mkBtn('入座','v19-btn amber','加入'+sides[s.side]+' '+s.slotIndex+' 号席')
      join.dataset.inspect='join-'+s.team
      join.setAttribute('aria-label',join.title)
      join.onclick=()=>{
        const current=this.table
        const seat=current?.lineup?.find(item=>item.team===s.team)
        if(current?.code===table.code && current.tableId===table.tableId &&
            seat && canTake(current,seat) && this.available())this.opts.join(current.code,seat.team)
      }
      row.append(join)
    }else{
      const status=playing?'':s.role==='pending'?(s.ready?'已确认':'待确认'):
        s.role==='cpu'?(s.fixedCpu?'固定电脑':canTake(table,s)?'可替换':''):
        s.role!=='human'?'':s.connected===false?'断线':s.isHost?'房主':!table.locked?'已入座':s.ready?'已准备':'未准备'
      row.append(el('small','',status))
    }
    return row
  }

  dispose(){
    this.stopTimer()
    this.root.remove()
    this.table=undefined
  }
}
