import type {RoomStateSnapshot, MultiplayerStateSnapshot} from '../../../../application/contracts.ts'
import {teamIdForSlot,type MatchRules} from '../../../../domain/shared.ts'
import type {UIPageContext} from '../../types.ts'
import {escapeHtml as esc} from '../../shared/top-bar.ts'
import {currentDesk,releaseDesk} from '../../shared/preparation.ts'
import {buildInviteUrl} from '../multiplayer/helpers.ts'
import {requestOnlineStart} from './online-start.ts'
import {canInviteSeat,type Lineup,type Side} from './lineup.ts'

const btn=(cmd:string,label:string,primary=false)=>
  `<button type="button" class="v19-btn${primary?' amber':''}" data-desk="${cmd}">${label}</button>`

// Only sharing a seat or opening recruitment needs a real network room.
// The lobby, camera, map, and editable lineup stay mounted throughout.
export class TableControls {
  private readonly dialog=document.createElement('dialog')
  private readonly actions:HTMLElement
  private readonly mp
  private page?:'invite'|'chat'|'offer'|'leave'|'settings'
  private get preferences(){return currentDesk(this.ctx.services)?.preferences}
  private lastMessage=0
  private lastNotice=''
  private offer=''
  private pending=false
  private sharing=false
  private previousRoom=''
  private targets:number[]=[]
  private selection=0
  private friendSignature=''
  constructor(
    private root:HTMLElement,
    private ctx:UIPageContext,
    private lineup:Lineup,
    private signal:AbortSignal,
    private rules:()=>MatchRules|undefined,
    private notice:(text:string,error?:boolean)=>void,
  ){
    this.mp=ctx.services.multiplayer
    this.actions=root.querySelector<HTMLElement>('.vs-table-actions')!
    this.dialog.className='vs-table-dialog vs-frame v19-plate-box'
    this.dialog.setAttribute('aria-labelledby','vs-table-title')
    root.append(this.dialog)
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.close()},{signal})
    root.addEventListener('click',e=>{
      const b=(e.target as Element).closest<HTMLButtonElement>('button[data-desk]:enabled')
      if(!b)return
      e.stopPropagation()
      void this.action(b.dataset.desk!,b.dataset.friend)
    },{signal})
    const off=this.mp?.tavern?.subscribe(()=>this.social())
    if(off)signal.addEventListener('abort',off,{once:true})
    signal.addEventListener('abort',()=>this.dialog.close(),{once:true})
  }

  get open(){return this.dialog.open}
  close(cue:'close'|'confirm'='close'){
    if(!this.open||this.pending)return
    if(this.page==='offer' && this.offer && !this.mp?.getState().room && this.mp?.tavern?.snapshot().state?.seatInvite?.invitation===this.offer){
      this.mp.tavern.send({action:'decline_seat',invitation:this.offer})
    }
    this.dialog.close()
    this.dialog.replaceChildren()
    this.page=undefined
    this.ctx.services.playSound(cue)
  }
  private show(page:NonNullable<TableControls['page']>,title:string,body:string,actions=''){
    this.page=page
    this.dialog.innerHTML=`<h2 id="vs-table-title">${title}</h2>${body}
      <p class="vs-table-message" role="status"></p>
      <footer>${page==='offer'?'':btn('close','关闭')}${actions}</footer>`
    if(!this.open)this.dialog.showModal()
    this.ctx.services.playSound('popup')
  }

  private message(text:string,error=false){
    if(error && text)this.ctx.services.playSound('error')
    if(!this.open){this.notice(text,error);return}
    const el=this.dialog.querySelector<HTMLElement>('.vs-table-message')!
    el.textContent=text
    el.classList.toggle('error',error)
  }

  private social(){
    const view=this.mp?.tavern?.snapshot()
    if(!view)return
    if(this.lastNotice!==view.notice){
      this.lastNotice=view.notice
      if(view.notice && (this.sharing || this.page==='invite' || this.page==='offer'))this.message(view.notice,view.error)
    }
    if(this.page==='invite')this.friends()
    const offer=view.state?.seatInvite
    if(!offer){
      this.offer=''
      if(this.page==='offer')this.close()
      return
    }
    if(this.offer===offer.invitation || this.mp?.getState().room || this.ctx.state.busy ||
       this.open || this.root.querySelector('dialog[open]') || this.ctx.state.settingsOpen || this.ctx.state.guideOpen)return
    this.offer=offer.invitation
    this.show('offer','收到对战邀请',`<p>${esc(offer.from.name)} 邀请你加入「${esc(offer.mapTitle)}」，与对方${offer.allied?'并肩作战':'交手'}。接受后将离开当前备战桌。</p>${offer.hasPassword?'<input aria-label="房间密码" type="password" autocomplete="off" placeholder="房间密码" maxlength="32">':''}`,
      btn('decline','拒绝')+btn('accept','接受邀请',true))
  }

  private friends(){
    const hall=this.mp?.tavern?.snapshot().state
    const box=this.dialog.querySelector<HTMLElement>('.vs-invite-people')!
    const contacts=new Map([...(hall?.party?.members??[]),...(hall?.friends??[])]
      .filter(p=>p.online&&!p.simulated&&p.id!==hall?.self.id).map(p=>[p.id,p]))
    const html=[...contacts.values()].map(p=>
      `<button type="button" class="v19-btn" data-desk="friend" data-friend="${esc(p.id)}"><b>${esc(p.name)}</b><span>邀请</span></button>`
    ).join('') || '<small>暂无在线好友或队友。也可以复制链接邀请。</small>'
    if(this.friendSignature!==html){this.friendSignature=html;box.innerHTML=html}
  }

  invite(side?:Side,team?:number){
    const room=this.mp?.getState().room
    if(this.pending||this.ctx.state.busy||room?.countdownEndsAt||room&&room.hostPlayerId!==this.mp?.getState().playerId)return
    const seats=this.lineup.current.filter(s=>(side===undefined||s.team===side)&&canInviteSeat(s))
    if(!seats.length){this.notice('暂无空位或可替换的电脑。',true);return}
    this.targets=seats.map(s=>teamIdForSlot(s.team,s.index))
    this.selection=team!==undefined && this.targets.includes(team)?team:this.targets[0]
    this.show('invite','邀请入座',`
      <label>加入席位<select aria-label="邀请席位">${seats.map((s,i)=>
        `<option value="${this.targets[i]}" ${this.targets[i]===this.selection?'selected':''}>${this.lineup.campLabel(s)}</option>`).join('')}</select></label>
      <p>链接只适用于所选席位。对方入座时，该席的电脑会自动让位。</p>
      <div class="vs-invite-people"></div><input class="vs-share-url" aria-label="席位邀请链接" readonly hidden>`,btn('copy','复制邀请链接',true))
    this.friendSignature=''
    this.friends()
    this.dialog.querySelector('select')!.onchange=e=>{
      this.ctx.services.playSound('click')
      this.selection=Number((e.target as HTMLSelectElement).value)
      this.dialog.querySelector<HTMLInputElement>('input')!.hidden=true
      this.message('')
    }
  }

  private async ensureRoom(recruit:boolean) {
    const mp=this.mp
    if(!mp)throw Error('当前版本不支持联机。')
    const current=mp.getState().room
    if(!current){
      const seats=this.lineup.setupSeats()
      await requestOnlineStart(mp,this.ctx.state,this.lineup.size,this.rules(),this.signal,{...this.preferences,seats,recruit})
    }
    const {room,playerId,status}=mp.getState()
    if(!room?.mapBased || room.hostPlayerId!==playerId || status!=='connected')throw Error('未能建立备战桌，请检查房间服连接和版本。')
    return room
  }

  private async action(cmd:string,id?:string){
    if(this.pending || this.signal.aborted)return
    if(cmd==='close'){this.close();return}
    const mp=this.mp
    if(!mp){this.message('当前版本未启用联机。',true);return}
    const st=mp.getState()
    const room=st.room
    if(cmd==='accept'||cmd==='decline'){
      const invite=mp.tavern?.snapshot().state?.seatInvite
      if(!invite || invite.invitation!==this.offer || room)return
      if(cmd==='decline')this.close()
      else {
        const password=this.dialog.querySelector('input')?.value
        if(invite.hasPassword && !password){this.message('请输入房间密码。',true);return}
        mp.joinRoom(invite.code,this.ctx.state.playerRace,this.ctx.state.rosterMode,password,invite.invitation)
      }
      return
    }
    if(cmd==='settings' || cmd==='save-settings'){
      if(room && st.playerId!==room.hostPlayerId)return
      if(cmd==='settings'){
        const lockstep=(room?.syncMode??this.preferences?.syncMode)==='lockstep'
        this.show('settings','联机设置',`
          <label>房间名称<input name="room" maxlength="18" placeholder="默认使用你的名字" value="${esc(room?.name??this.preferences?.name??'')}"></label>
          <label>同步方式<select><option value="state">状态同步</option><option value="lockstep" ${lockstep?'selected':''}>帧同步</option></select></label>
          <label>房间密码<input type="password" autocomplete="off" maxlength="32" name="password" placeholder="${room?.hasPassword?'留空保留原密码':'可选'}"></label>
          ${room?.hasPassword?'<label><input type="checkbox">移除现有密码</label>':''}
          <p>${room?'更改密码后需要重新邀请。':'发送邀请、生成链接或公开招募时生效。保存设置不会公开这张桌。'}</p>`,
          (room&&!room.pendingTeams?.length?btn('shuffle','随机分队'):'')+btn('save-settings','保存',true))
        if(!room)this.dialog.querySelector<HTMLInputElement>('[name=password]')!.value=this.preferences?.password??''
      }else{
        const name=this.dialog.querySelector<HTMLInputElement>('[name=room]')!.value.trim()||undefined
        const syncMode=this.dialog.querySelector('select')!.value==='lockstep'?'lockstep':'state'
        const password=this.dialog.querySelector<HTMLInputElement>('[name=password]')!.value.trim()||undefined
        const clear=this.dialog.querySelector<HTMLInputElement>('[type=checkbox]')?.checked
        if(room)mp.updateRoom({name,syncMode:room.syncMode===syncMode?undefined:syncMode,password:clear?null:password})
        else {
          const desk=currentDesk(this.ctx.services)
          if(desk)desk.preferences={name,syncMode,password}
        }
        this.close('confirm')
      }
      return
    }
    if(cmd==='shuffle' && room && !room.pendingTeams?.length && room.hostPlayerId===st.playerId){
      mp.shuffleTeams()
      this.close('confirm')
      return
    }
    if(cmd==='link'){this.invite();return}
    if(cmd==='chat'&&room){
      this.show('chat','房间聊天','<div class="vs-room-log" role="log"></div><form><input aria-label="聊天内容" maxlength="120" placeholder="给房间里的玩家发消息" autocomplete="off"><button class="v19-btn amber">发送</button></form>')
      const input=this.dialog.querySelector('input')!
      this.dialog.querySelector('form')!.onsubmit=e=>{
        e.preventDefault()
        if(input.value.trim()){
          mp.sendChat(input.value.trim())
          this.ctx.services.playSound('chat')
        }
        input.value=''
      }
      this.lastMessage=-1
      this.chat(room)
      input.focus()
      return
    }
    if(cmd==='leave'&&room){
      this.show('leave','离开这张桌？','<p>离桌将释放你的席位。想暂时回酒馆，可以关闭此窗口后点「返回酒馆」。</p>',btn('confirm-leave','离桌',true))
      return
    }
    if(cmd==='confirm-leave'&&room){
      this.close()
      mp.leaveRoom()
      releaseDesk(this.ctx.services)
      void this.ctx.navigate('main-menu')
      return
    }
    if(cmd==='recruit' && room){
      if(room.isPrivate&&!st.supportsQuickMatch){this.message('公开招募需要新版房间服。',true);return}
      if(room.hostPlayerId===st.playerId){
        this.ctx.services.playSound('click')
        mp.updateRoom({isPrivate:!room.isPrivate})
      }
      return
    }
    if(!['recruit','copy','friend'].includes(cmd))return
    this.sharing=true
    this.pending=true
    this.dialog.querySelectorAll('button,select').forEach(el=>el.setAttribute('disabled',''))
    if(!room)this.ctx.patchState({busy:true,lobbyError:false,lobbyNotice:'正在建立备战桌…'})
    try{
      const joined=await this.ensureRoom(cmd==='recruit')
      if(this.signal.aborted)return
      if(cmd==='recruit'){this.ctx.services.playSound('confirm');return}
      const token=joined.seatInvites?.[this.selection]
      if(!token||joined.pendingTeams?.includes(this.selection)||joined.countdownEndsAt)throw Error('该席位已不可用，请重新选择。')
      if(cmd==='friend'&&id){
        mp.tavern?.send({action:'invite_seat',team:this.selection,id})
        this.ctx.services.playSound('confirm')
        this.message('已提交邀请，等候对方回应。')
      }else{
        const url=buildInviteUrl(joined.code,token)
        const field=this.dialog.querySelector<HTMLInputElement>('.vs-share-url')!
        field.value=url
        field.hidden=false
        try {
          if(!navigator.clipboard)throw Error()
          await navigator.clipboard.writeText(url)
          if(!this.signal.aborted)this.ctx.services.playSound('confirm')
          this.message('已复制邀请链接，请发给受邀玩家。')
        }catch{
          field.select()
          this.message('请复制上方链接，发给受邀玩家。')
        }
      }
    }catch(error){
      if(!this.signal.aborted)this.message(error instanceof Error?error.message:String(error),true)
    }finally{
      this.pending=false
      if(!this.signal.aborted){
        this.dialog.querySelectorAll('button,select').forEach(el=>el.removeAttribute('disabled'))
        if(!room)this.ctx.patchState({busy:false,lobbyNotice:''})
      }
    }
  }

  private chat(room:RoomStateSnapshot){
    const last=room.chat.at(-1)?.id??0
    if(last===this.lastMessage)return
    this.lastMessage=last
    const box=this.dialog.querySelector<HTMLElement>('.vs-room-log')!
    box.innerHTML=room.chat.slice(-60).map(row=>`<p><b>${esc(row.sender)}</b> ${esc(row.text)}</p>`).join('')
    box.scrollTop=box.scrollHeight
  }

  sync(state:MultiplayerStateSnapshot|undefined,scripted:boolean){
    const room=state?.room?.mapBased?state.room:undefined
    const host=!room||room.hostPlayerId===state?.playerId
    const recruiting=!!room&&!room.isPrivate
    const control=(id:string)=>this.actions.querySelector<HTMLButtonElement>('[data-desk="'+id+'"]')!
    control('recruit').hidden=control('link').hidden=!host||scripted
    control('recruit').setAttribute('aria-pressed',String(recruiting))
    control('recruit').querySelector('span')!.textContent=recruiting?'停止招募':'公开招募'
    control('recruit').title=recruiting?'停止招募后，改由房主手动开战':'真人到齐后倒计时自动开战，固定电脑保留。'
    control('recruit').classList.toggle('amber',recruiting)
    control('link').querySelector('span')!.textContent=room?'邀请':'邀请链接'
    control('chat').hidden=control('leave').hidden=!room
    const note=this.actions.querySelector<HTMLElement>('[data-desk-info]')!
    note.hidden=!!room && host
    note.toggleAttribute('data-private',!scripted&&!recruiting)
    note.textContent=scripted?'脚本地图 · 单人游玩':recruiting?'公开招募中':'仅限邀请'
    const title=this.root.querySelector<HTMLButtonElement>('.vs-mode-label')!
    title.disabled=!host||scripted||!!room?.countdownEndsAt
    const code=this.root.querySelector<HTMLElement>('[data-room-code]')!
    code.hidden=!room
    code.textContent=room?(room.isPrivate?'私密桌':'招募中')+' · '+room.code:''
    code.title=code.textContent
    if(this.page==='settings' && (!host||!!room?.countdownEndsAt))this.close()
    if(this.page==='offer' && state?.error)this.message(state.error,true)
    this.actions.inert=!!room&&(state?.status!=='connected'||room.status!=='lobby')
    control('recruit').disabled=!!room?.countdownEndsAt
    control('link').disabled=!!room?.countdownEndsAt||!this.lineup.current.some(canInviteSeat)
    const shuffle=this.dialog.querySelector<HTMLButtonElement>('[data-desk="shuffle"]')
    if(shuffle)shuffle.disabled=!!room?.pendingTeams?.length
    if(this.page==='invite' && room?.countdownEndsAt)this.close()
    if(this.previousRoom&&!room && this.open)this.close()
    this.previousRoom=room?.code??''
    if(room && this.page==='chat')this.chat(room)
    if(room && this.page==='offer')this.close('confirm')
    if(this.open && this.page==='invite' && room && !this.pending){
      if(!host||!room.seatInvites?.[this.selection]||room.pendingTeams?.includes(this.selection))this.close()
      else this.dialog.querySelectorAll('option').forEach(option=>{
        const team=Number(option.value)
        option.disabled=!room.seatInvites?.[team] || !!room.pendingTeams?.includes(team)
      })
    }
    this.social()
  }
}
