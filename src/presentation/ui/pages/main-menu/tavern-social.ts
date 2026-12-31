import type {TavernChat, TavernConnection, TavernService, TavernSnapshot} from '../../../../application/contracts.ts'
import type {UIPageContext} from '../../types.ts'
import {prepareDesk} from '../../shared/preparation.ts'
import {TavernHeads, type TavernPlate} from './tavern-social-heads.ts'
import {panelContents, type SocialPanel} from './tavern-social-panel.ts'
import {renderFriends, type FriendTab} from './tavern-friends.ts'
import {storedAppearance,defaultAvatar} from './tavern-avatars.ts'
import {wc3ModelPacks,wc3TavernPortraits} from '../../../models/wc3/assets.ts'
import cardArt from '../../../../../assets/ui/tavern/player-card-landscapes-01.webp'

type Options = {
  context:()=>UIPageContext
  tavern:TavernService
  blocked:()=>boolean
  stopWalking:()=>void
  joinRoom:(code:string)=>void
}
const titles = {lines:'酒馆分线',friends:'好友管理',party:'队伍',board:'招募公告板',person:'酒馆名片'}
const setText = (el:HTMLElement,text:string)=>{
  if (el.textContent!==text) el.textContent = text
}
const composing = (e:KeyboardEvent) => e.isComposing || e.keyCode===229

/** Ephemeral hall controls. Room passwords and admission stay in TavernUI. */
export class TavernSocial {
  private readonly root = document.createElement('div')
  private readonly heads = new TavernHeads(this.root)
  private readonly controller = new AbortController()
  private readonly offTavern:()=>void
  private readonly offRooms?:()=>void
  private readonly sheet:HTMLElement
  private readonly content:HTMLElement
  private readonly log:HTMLElement
  private readonly field:HTMLInputElement
  private readonly nav:HTMLElement
  private readonly notice:HTMLElement
  private readonly chat:HTMLElement
  private readonly form:HTMLElement
  private readonly hint:HTMLButtonElement
  private readonly entries = new Map<string,HTMLElement>()
  private previous?:TavernConnection
  private panel?:SocialPanel
  private person = ''
  private cardSize = 0
  private previewRegular = false
  private editing = false
  private cardFailed = false
  private cardTimer = 0
  private friendTab:FriendTab = 'all'
  private friendQuery = ''
  private returnTo?:{panel:Exclude<SocialPanel,'person'>;scroll:number}|{panel:'chat';text:string;scope:TavernChat['scope']}
  private composingField = false
  private confirming = false
  private lastHtml = ''
  private noticeTimer = 0
  private seatTimer = 0
  private joiningSeat = ''
  private fadeTimer = 0
  private scope:TavernChat['scope'] = 'line'
  private typing = false
  private get mp() { return this.opts.context().services.multiplayer }
  private get tavern() { return this.opts.tavern }
  private get state() { return this.tavern.snapshot().state }
  private get online() { return this.tavern.snapshot().status==='online' }
  get modalOpen() { return this.typing || !!this.panel }

  constructor(container:HTMLElement,private readonly opts:Options) {
    this.root.className = 'tv-social'
    this.root.innerHTML = `
      <nav class="tv-social-nav" aria-label="酒馆社交">
        <button type="button" data-social="lines" title="查看分线与本线客人"><i></i><span></span></button>
        <button type="button" data-social="friends">好友<b hidden></b></button>
        <button type="button" data-social="party">队伍<span></span><b hidden></b></button>
        <button type="button" data-social="board" title="全服公开桌">招募榜</button>
      </nav>
      <section class="tv-social-sheet v19-plate-box" aria-labelledby="tv-social-heading" hidden>
        <header><h3 id="tv-social-heading"></h3>
          <button type="button" data-social="back" hidden>返回</button>
          <button type="button" data-social="close" aria-label="关闭" title="关闭 (Esc)">×</button></header>
        <div class="tv-social-body"></div>
      </section>
      <div class="tv-social-chat">
        <div class="tv-social-log" role="log" aria-label="酒馆聊天" aria-live="polite"></div>
        <button type="button" data-social="chat" title="按 Enter 聊天"><kbd>Enter</kbd> 聊天</button>
        <div class="tv-social-write" hidden>
          <button type="button" data-social="scope" title="切换本线与队伍频道"></button>
          <input type="text" class="tv-social-input" autocomplete="off" maxlength="120" spellcheck="false" enterkeyhint="send">
          <button type="button" data-social="send" class="v19-btn amber">发送</button>
          <button type="button" data-social="cancel" title="收起 (Esc)" aria-label="收起聊天">×</button>
        </div>
      </div>
      <div class="tv-social-duel" role="status" hidden>
        <button type="button" data-social="person"></button>
        <button type="button" class="v19-btn amber" data-social="accept_duel">接受</button>
        <button type="button" class="v19-btn" data-social="decline_duel">拒绝</button>
        <button type="button" class="v19-btn" data-social="cancel_duel">撤回</button>
      </div>
      <div class="tv-social-duel tv-seat-offer" role="status" hidden>
        <button type="button" data-social="person"><b></b><small></small></button>
        <input type="password" aria-label="房间密码" autocomplete="off" maxlength="32" placeholder="房间密码" hidden>
        <button type="button" class="v19-btn amber" data-social="accept_seat">入座</button>
        <button type="button" class="v19-btn" data-social="decline_seat">拒绝</button>
      </div>
      <div class="tv-social-notice" role="status" hidden></div>`
    this.sheet = this.find('.tv-social-sheet')
    this.sheet.style.setProperty('--tv-card-atlas','url("'+cardArt+'")')
    this.content = this.find('.tv-social-body')
    this.nav = this.find('.tv-social-nav')
    this.log = this.find('.tv-social-log')
    this.field = this.find('.tv-social-input')
    this.notice = this.find('.tv-social-notice')
    this.chat = this.find('.tv-social-chat')
    this.form = this.find('.tv-social-write')
    this.hint = this.find('[data-social=chat]')
    this.root.hidden = opts.blocked()
    container.append(this.root)

    const {signal} = this.controller
    const search=(e:Event)=>{
      if(this.panel!=='friends'||this.composingField||!(e.target instanceof HTMLInputElement)||
        e.target.id!=='tv-friend-search')return
      this.friendQuery=e.target.value
      this.content.scrollTop=0
      this.drawSheet()
    }
    this.content.addEventListener('compositionstart',()=>{this.composingField=true},{signal})
    this.content.addEventListener('compositionend',e=>{
      this.composingField=false
      search(e)
      this.drawSheet()
    },{signal})
    this.content.addEventListener('input',search,{signal})
    this.root.addEventListener('click',event=>{
      event.stopPropagation()
      if (this.opts.blocked()) return
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-social]:not(:disabled)')
      if (!button) return
      this.click(button.dataset.social!,button.dataset.person ?? button.dataset.value ?? '')
      if (!this.modalOpen) button.blur()
    },{signal})
    // Stop the game's global key handlers without swallowing native text
    // input, caret movement, the IME's candidate selection or tab navigation.
    this.root.addEventListener('keydown',e=>{
      e.stopPropagation()
      if (this.opts.blocked() || composing(e) || e.defaultPrevented) return
      if (e.key==='Escape') {
        e.preventDefault()
        this.back()
      } else if (e.key==='Enter' && e.target instanceof HTMLInputElement) {
        e.preventDefault()
        if (!e.repeat && e.target.closest('.tv-seat-offer')) this.find<HTMLButtonElement>('[data-social=accept_seat]').click()
        else if (!e.repeat && this.typing) this.submit()
        else if (!e.repeat && this.editing) this.rename()
      }
    },{signal})
    this.root.addEventListener('keyup',e=>e.stopPropagation(),{signal})
    window.addEventListener('keydown',e=>{
      if (this.opts.blocked() || e.defaultPrevented || composing(e) || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.target instanceof Node && this.root.contains(e.target)) return
      if (e.key==='Escape' && this.modalOpen) {
        e.preventDefault()
        e.stopImmediatePropagation()
        this.back()
      } else if (e.key==='Enter' && this.online && !this.modalOpen && !e.repeat &&
        !(e.target instanceof Element && e.target.closest('input,textarea,select,button,a,[contenteditable=true]'))) {
        e.preventDefault()
        e.stopImmediatePropagation()
        this.opts.context().services.playSound('popup')
        this.write()
      }
    },{signal,capture:true})
    window.addEventListener('pointerdown',e=>{
      if (this.modalOpen && !this.root.contains(e.target as Node)) {
        this.opts.context().services.playSound('close')
        this.close()
        // Dismissing the panel on the floor must not also walk or take a seat.
        if (e.target instanceof HTMLCanvasElement) e.stopPropagation()
      }
    },{signal,capture:true})
    this.offTavern = this.tavern.subscribe(data=>this.sync(data))
    this.offRooms = this.mp?.subscribe(state=>{
      if(this.joiningSeat && (state.room || state.error || state.status!=='connected')){
        const code=this.joiningSeat
        this.resetSeatRequest()
        if(state.room?.code===code && state.room.mapBased){
          const ctx=this.opts.context()
          this.close()
          prepareDesk(ctx)
          ctx.services.playSound('nav')
          ctx.patchState({tavernLaunch:'room'})
          void ctx.navigate('versus')
          return
        }
        this.flash(state.error || '未能入座，请检查连接和邀请状态。',true)
      }
      if (!this.online) this.heads.sync(this.state,this.playerName)
      if (this.panel) this.drawSheet()
    })
    this.sync(this.tavern.snapshot())
  }

  private find<T extends HTMLElement>(selector:string) { return this.root.querySelector<T>(selector)! }
  private get playerName() { return this.mp?.getState().playerName || '指挥官' }
  private get rooms() {
    const lobby = this.mp?.getState()
    return lobby?.status==='connected' && lobby.transport==='server'
      ? lobby.rooms.filter(r=>!r.isPrivate && r.status==='lobby' && r.humanCount<r.maxHumans) : []
  }
  private get occupied() {
    const lobby = this.mp?.getState()
    return !!(lobby?.room || lobby?.matchmaking.ticket || lobby?.matchmaking.proposal)
  }

  dispose() {
    this.controller.abort()
    this.offRooms?.()
    this.offTavern()
    window.clearTimeout(this.fadeTimer)
    window.clearTimeout(this.cardTimer)
    window.clearTimeout(this.noticeTimer)
    window.clearTimeout(this.seatTimer)
    this.root.remove()
  }

  tick(plates:TavernPlate[]) {
    const blocked = this.opts.blocked()
    if (blocked && this.modalOpen) this.close()
    if (this.root.hidden!==blocked) this.root.hidden = blocked
    if (!blocked) this.heads.tick(plates)
  }

  openPerson(id:string,previewRegular=false) {
    if (!id || this.opts.blocked()) return
    if(this.panel!=='person')this.returnTo=this.typing ? {panel:'chat',text:this.field.value,scope:this.scope}
      : this.panel ? {panel:this.panel,scroll:this.content.scrollTop} : undefined
    this.person = id
    this.previewRegular = previewRegular
    this.cardSize = 0
    this.cardFailed = false
    this.opts.context().services.playSound(this.modalOpen?'tab':'popup')
    this.show('person')
    this.requestCard()
  }

  private requestCard(){
    window.clearTimeout(this.cardTimer)
    if(!this.online || this.person==='local'||this.person.startsWith('regular-'))return
    this.cardFailed=false
    const id=this.person
    this.cardTimer=window.setTimeout(()=>{
      if(this.panel!=='person'||this.person!==id||this.tavern.snapshot().card?.id===id)return
      this.cardFailed=true
      this.drawSheet()
    },5000)
    this.tavern.send({action:'card',id})
  }

  private back(){
    this.opts.context().services.playSound('close')
    if(this.editing){this.editing=false;this.drawSheet();return}
    const from=this.panel==='person'?this.returnTo:undefined
    this.close()
    if(!from)return
    if(from.panel==='chat'){
      if(!this.online||from.scope==='party'&&!this.state?.party)return
      this.write(from.scope)
      this.field.value=from.text
    }else{
      this.show(from.panel)
      this.content.scrollTop=from.scroll
    }
  }

  private sync(data:TavernConnection) {
    const s = data.state
    const old = this.previous
    this.previous = data
    const online = data.status==='online' && !!s
    const lineChanged = old?.state?.line!==s?.line || old?.state?.self.id!==s?.self.id
    const partyChanged = old?.state?.party?.leader!==s?.party?.leader
    if (lineChanged || partyChanged) {
      this.heads.clearSpeech()
      if (this.typing && (this.scope==='line' ? lineChanged : partyChanged)) this.close()
      if (!s?.party || partyChanged) this.scope = 'line'
    }
    if (old?.state && old.state.self.id!==s?.self.id) {
      this.friendTab='all'
      this.friendQuery=''
      if(this.panel==='person')this.close()
    }
    if(this.panel==='person' && data.card?.id===this.person)window.clearTimeout(this.cardTimer)
    if(this.returnTo?.panel==='chat' && (this.returnTo.scope==='line'?lineChanged:partyChanged)){
      this.returnTo=undefined
      this.find('[data-social=back]').hidden=true
    }
    this.syncDuel(online?s?.duel:undefined)
    this.syncSeatInvite(online?s?.seatInvite:undefined)
    if (!online && (this.typing || this.panel==='party' || this.panel==='board')) this.close()
    this.heads.sync(s,this.playerName)
    this.nav.dataset.status = data.status
    const line = s?.lines.find(l=>l.id===s.line)
    this.find('[data-social=lines]').title = online ? '查看分线与本线客人' : '连接状态与模拟酒客'
    setText(this.find('[data-social=lines] span'),online ? s.line+' 线 · '+(line?.count ?? s.people.filter(p=>!p.simulated).length)+' 人'
      : data.status==='connecting' ? '连接中' : '离线')
    for (const [key,count] of [['friends',s?.incoming.length],['party',s?.invites.length]] as const) {
      const button = this.find<HTMLButtonElement>('[data-social='+key+']')
      const badge = button.querySelector('b')!
      badge.hidden = !count
      if (count) setText(badge,String(count))
      button.title = key==='friends' ? (!online ? '本机模拟好友' : count ? count+' 个好友申请' : '好友和申请') : (count ? count+' 个组队邀请' : '我的队伍')
    }
    setText(this.find('[data-social=party] span'),s?.party ? String(s.party.members.length) : '')
    this.chat.hidden = !online
    if (this.typing) this.drawScope(s)
    if(old?.state?.duel&&!s?.duel&&this.mp?.getState().room&&this.panel==='person')this.close()
    if (this.panel) this.drawSheet()
    const repeatNotice = old?.state===s && old?.chat===data.chat && old?.card===data.card
    if (data.notice && (old?.notice!==data.notice || old?.error!==data.error || repeatNotice)) this.flash(data.notice,data.error)
    else if (!data.notice && old?.notice) this.notice.hidden = true
    if (old?.chat!==data.chat) this.messages(data.chat,!!old)
  }

  private flash(text:string,error=false) {
    if(error && (this.notice.hidden || this.notice.textContent!==text))this.opts.context().services.playSound('error')
    this.notice.textContent = text
    this.notice.hidden = false
    this.notice.classList.toggle('error',error)
    window.clearTimeout(this.noticeTimer)
    this.noticeTimer = window.setTimeout(()=>{this.notice.hidden=true},error ? 6500 : 3400)
  }

  private close() {
    window.clearTimeout(this.cardTimer)
    this.editing=false
    this.composingField=false
    if (this.root.contains(document.activeElement) && document.activeElement instanceof HTMLElement) document.activeElement.blur()
    this.panel = undefined
    this.typing = false
    this.field.value = ''
    this.sheet.hidden = this.form.hidden = true
    this.hint.hidden = false
    this.chat.classList.remove('writing')
    this.content.replaceChildren()
    this.content.scrollTop=0
    this.lastHtml = ''
    this.nav.querySelectorAll('button').forEach(b=>b.setAttribute('aria-expanded','false'))
  }
  private show(panel:SocialPanel) {
    this.close()
    this.opts.stopWalking()
    this.panel = panel
    this.sheet.dataset.panel=panel
    const back=this.find<HTMLButtonElement>('[data-social=back]')
    back.hidden=panel!=='person'||!this.returnTo
    if(!back.hidden && this.returnTo)back.textContent='‹ 返回'+(this.returnTo.panel==='chat'?'聊天':titles[this.returnTo.panel])
    this.confirming = false
    this.drawSheet()
    this.sheet.hidden = false
    this.nav.querySelector('[data-social='+panel+']')?.setAttribute('aria-expanded','true')
    this.find('[data-social=close]').focus({preventScroll:true})
    if ((panel==='board'||panel==='party') && this.online) this.mp?.refreshRooms()
  }
  private syncDuel(duel:TavernSnapshot['duel']) {
    const bar=this.find('.tv-social-duel:not(.tv-seat-offer)')
    bar.hidden=!duel
    if(!duel)return
    const peer=bar.querySelector<HTMLButtonElement>('[data-social=person]')!
    peer.dataset.person=duel.peer.id
    const label=duel.incoming ? duel.peer.name+' 邀请你 1V1 对战' : '等待 '+duel.peer.name+' 接受约战'
    setText(peer,label)
    peer.title=label+' · 双方确认后进入私密房间整备'
    for(const button of Array.from(bar.querySelectorAll<HTMLButtonElement>('button:not([data-social=person])'))){
      button.hidden=duel.incoming===(button.dataset.social==='cancel_duel')
      button.dataset.value=duel.code
    }
  }

  private syncSeatInvite(invite:TavernSnapshot['seatInvite']) {
    const bar=this.find('.tv-seat-offer')
    bar.hidden=!invite
    const password=bar.querySelector('input')!
    if(!invite || password.dataset.offer!==String(invite.expiresAt))password.value=''
    if(!invite)return
    password.hidden=!invite.hasPassword
    password.dataset.offer=String(invite.expiresAt)
    const peer=bar.querySelector<HTMLButtonElement>('[data-social=person]')!
    peer.dataset.person=invite.from.id
    const title=invite.from.name+' 邀请你入座'
    const detail=(invite.allied?'队友':'对手')+' · '+invite.slotIndex+' 号席 · '+invite.mapTitle
    setText(peer.querySelector('b')!,title)
    setText(peer.querySelector('small')!,detail)
    peer.title=title+' · '+detail
    for(const b of Array.from(bar.querySelectorAll<HTMLButtonElement>('.v19-btn'))){
      b.disabled=!!this.joiningSeat
      b.dataset.value=String(invite.expiresAt)
    }
  }

  private resetSeatRequest(){
    this.joiningSeat=''
    window.clearTimeout(this.seatTimer)
    this.syncSeatInvite(this.state?.seatInvite)
  }

  private drawSheet() {
    if (!this.panel || this.composingField) return
    const connection=this.tavern.snapshot()
    const html=this.panel==='friends'
      ? renderFriends(connection,this.friendTab,this.friendQuery)
      : panelContents({
          panel:this.panel,person:this.person,connection,playerName:this.playerName,
          rooms:this.rooms,occupied:this.occupied,confirming:this.confirming,
          size:this.cardSize,editing:this.editing,cardFailed:this.cardFailed,previewRegular:this.previewRegular,
        })
    if (html===this.lastHtml) return
    this.lastHtml = html
    setText(this.find('#tv-social-heading'),this.panel==='lines' && !this.online ? '酒馆连接' : titles[this.panel])
    const scroll = this.content.scrollTop
    const prev = this.content.querySelector<HTMLButtonElement>('button:focus')
    // A late profile response or presence refresh must not replace either
    // field's draft. Move the live inputs back instead of resetting the IME.
    const fields=Array.from(this.content.querySelectorAll<HTMLInputElement>('input[id]'))
    const focused=fields.find(field=>field===document.activeElement)
    const caret=focused && [focused.selectionStart,focused.selectionEnd] as const
    this.content.innerHTML = html
    for(const field of fields){
      const next=this.content.querySelector<HTMLInputElement>('#'+field.id)
      if(!next)continue
      if(field.id==='tv-friend-search'){
        field.value=this.friendQuery
        field.placeholder=next.placeholder
        field.setAttribute('aria-label',next.placeholder)
      }
      next.replaceWith(field)
    }
    if(focused?.isConnected && caret){
      focused.focus({preventScroll:true})
      focused.setSelectionRange(caret[0],caret[1])
    }
    this.content.scrollTop = scroll
    if (prev) Array.from(this.content.querySelectorAll('button')).find(b=>
      b.dataset.social===prev.dataset.social && b.dataset.value===prev.dataset.value &&
      b.dataset.person===prev.dataset.person)?.focus({preventScroll:true})
  }

  private rename() {
    const field=this.content.querySelector<HTMLInputElement>('#tv-social-name')
    const name=field?.value.trim()
    if(!this.editing || this.person!==this.state?.self.id)return
    if(!name){
      this.flash('请填写昵称。',true)
      field?.focus()
      return
    }
    this.opts.context().services.playSound('confirm')
    const signature=this.content.querySelector<HTMLInputElement>('#tv-card-signature')?.value.trim()
    this.editing=false
    if(name!==this.playerName)this.mp?.setPlayerName(name)
    if(this.online&&signature!==undefined)this.tavern.send({action:'signature',text:signature})
    this.drawSheet()
  }

  private messages(chat:TavernChat[],fresh:boolean) {
    const ids = new Set(chat.map(m=>m.id))
    for (const [id,node] of this.entries) {
      if (ids.has(id)) continue
      node.remove()
      this.entries.delete(id)
    }
    let added = false
    const atEnd = this.log.scrollHeight-this.log.clientHeight-this.log.scrollTop<20
    for (const m of chat) {
      if (this.entries.has(m.id)) continue
      const line = document.createElement('div')
      line.dataset.scope = m.scope
      const sender = document.createElement('button')
      sender.type = 'button'
      sender.dataset.social = 'person'
      sender.dataset.person = m.from
      const known=this.state?.people.find(p=>p.id===m.from)
      const avatar=storedAppearance(m.avatar??known?.avatar??'')??defaultAvatar
      const portrait=document.createElement('img')
      portrait.src=wc3TavernPortraits[avatar.id]??avatar.art
      portrait.alt=''
      portrait.draggable=false
      const channel=document.createElement('small')
      channel.textContent=m.scope==='party'?'队伍':'本线'
      sender.append(portrait,channel,m.name)
      sender.title='查看 '+m.name+' 的酒馆名片'
      sender.setAttribute('aria-label',sender.title)
      line.append(sender,'　'+m.text)
      this.entries.set(m.id,line)
      this.log.append(line)
      if (fresh) this.heads.say(m)
      added = true
    }
    if (!added) return
    if (!this.typing || atEnd) this.log.scrollTop = this.log.scrollHeight
    if (fresh) {
      this.chat.classList.add('recent')
      window.clearTimeout(this.fadeTimer)
      this.fadeTimer = window.setTimeout(()=>this.chat.classList.remove('recent'),9500)
    }
  }

  private drawScope(s:TavernSnapshot|null) {
    const party = this.scope==='party'
    const btn = this.find<HTMLButtonElement>('[data-social=scope]')
    btn.disabled = !s?.party
    setText(btn,party?'队伍 ▾':s?.party?'本线 ▾':'本线')
    this.form.dataset.scope = this.scope
    this.field.placeholder = party ? '仅队友可见' : '和本线客人聊聊'
    this.field.setAttribute('aria-label',party?'队伍聊天':'本线聊天')
  }
  private write(scope=this.scope) {
    const state = this.state
    if (!this.online || !state) {this.show('lines');return}
    this.close()
    this.opts.stopWalking()
    this.scope = scope==='party' && state.party ? 'party' : 'line'
    this.typing = true
    this.form.hidden = false
    this.hint.hidden = true
    this.chat.classList.add('writing')
    this.drawScope(state)
    this.log.scrollTop = this.log.scrollHeight
    this.field.focus({preventScroll:true})
  }
  private submit() {
    const text = this.field.value.trim()
    if (text && this.typing && this.online && this.state && (this.scope!=='party' || this.state.party)) {
      this.opts.context().services.playSound('chat')
      this.tavern.send({action:'say',scope:this.scope,text})
    } else this.opts.context().services.playSound('close')
    this.close()
  }

  private click(cmd:string,value:string) {
    const s = this.state
    const sound = this.opts.context().services.playSound
    switch (cmd) {
      case 'friends':
        sound(this.panel==='friends'?'close':this.modalOpen?'tab':'popup')
        if(this.panel==='friends'){this.close();return}
        this.friendTab=s?.incoming.length ? 'requests' : 'all'
        this.friendQuery=''
        this.show('friends')
        return
      case 'friend-tab':
        if(value!=='all'&&value!=='regulars'&&value!=='requests')return
        sound('tab')
        this.friendTab=value
        this.friendQuery=''
        this.content.scrollTop=0
        this.drawSheet()
        return
      case 'lines': case 'party': case 'board':
        sound(cmd===this.panel?'close':this.modalOpen?'tab':'popup')
        if (cmd===this.panel) this.close()
        else this.show(cmd)
        return
      case 'cancel': case 'close': sound('close');this.close();return
      case 'back': this.back();return
      case 'person': this.openPerson(value);return
      case 'preview-regular': this.openPerson(value,true);return
      case 'card-retry': sound('click');this.requestCard();this.drawSheet();return
      case 'card-mode':
        sound('tab')
        if(/^[1-4]$/.test(value))this.cardSize=Number(value)
        this.drawSheet()
        return
      case 'edit': case 'cancel-edit':
        if(this.person!==s?.self.id)return
        sound(cmd==='edit'?'click':'close')
        this.editing=cmd==='edit'
        this.drawSheet()
        this.content.querySelector<HTMLInputElement>('#tv-social-name')?.focus()
        return
      case 'accept_seat': case 'decline_seat': {
        const invite=s?.seatInvite, mp=this.mp
        if(!mp || !invite || !this.online || this.joiningSeat || String(invite.expiresAt)!==value)return
        if(cmd==='decline_seat'){
          sound('close')
          this.tavern.send({action:'decline_seat',invitation:invite.invitation})
          return
        }
        if(this.occupied)return this.flash('先离开当前房间或取消匹配。',true)
        const state=mp.getState()
        if(state.status!=='connected' || state.transport!=='server')return this.flash('请先连接房间服。',true)
        const {playerRace,rosterMode}=this.opts.context().state
        this.close()
        this.opts.stopWalking()
        sound('confirm')
        this.joiningSeat=invite.code
        this.syncSeatInvite(invite)
        this.seatTimer=window.setTimeout(()=>{
          this.resetSeatRequest()
          this.flash('未收到入座确认，请确认房间状态。',true)
        },10000)
        const password=this.find<HTMLInputElement>('.tv-seat-offer input')
        mp.joinRoom(invite.code,playerRace,rosterMode,invite.hasPassword?password.value:undefined,invite.invitation)
        return
      }
      case 'challenge': case 'accept_duel': case 'decline_duel': case 'cancel_duel': {
        if(!s||!this.online||!value)return
        if((cmd==='challenge'||cmd==='accept_duel')&&!wc3ModelPacks.wc3_hpea)
          return this.flash('约战需要支持七族对战的版本。',true)
        const {playerRace:race,rosterMode}=this.opts.context().state
        if(cmd==='challenge'){
          if(this.occupied||s.duel)return
          sound('confirm')
          this.tavern.send({action:'challenge',id:value,race,rosterMode})
        }else if(s.duel?.code===value){
          if(cmd==='accept_duel'){
            if(this.occupied)return this.flash('先离开当前房间或取消匹配。',true)
            sound('confirm')
            this.tavern.send({action:cmd,code:value,race,rosterMode})
          }else{
            sound('close')
            this.tavern.send({action:cmd,code:value})
          }
        }
        return
      }
      case 'me': this.openPerson(s?.self.id ?? 'local');return
      case 'rename': this.rename();return
      case 'reconnect': sound('click');this.tavern.reconnect();return
      case 'refresh': sound('click');this.mp?.refreshRooms();return
      case 'chat': sound('popup');this.write();return
      case 'party-chat': sound('popup');this.write('party');return
      case 'scope':
        if (s?.party) {
          sound('tab')
          this.scope = this.scope==='line' ? 'party' : 'line'
          this.drawScope(s)
          this.field.focus()
        }
        return
      case 'send': this.submit();return
      case 'confirm-remove': case 'keep':
        sound(cmd==='confirm-remove'?'popup':'close')
        this.confirming = cmd==='confirm-remove'
        this.drawSheet()
        return
      case 'join':
        if (!s || this.occupied || !this.rooms.some(r=>r.code===value)) {this.drawSheet();return}
        this.close()
        this.opts.joinRoom(value)
        return
      case 'line':
        if (!s?.lines.some(l=>l.id===Number(value) && l.count<l.capacity)) return
        sound('confirm')
        this.tavern.send({action:'line',line:Number(value)})
        this.close()
        return
      case 'leave_party':
        sound('close')
        if (s?.party) this.tavern.send({action:'leave_party'})
        return
      case 'friend': case 'accept': case 'decline': case 'remove':
      case 'invite': case 'join_party': case 'decline_party':
        if (!s || !value || value===s.self.id) return
        sound(cmd==='decline'||cmd==='decline_party'||cmd==='remove'?'close':'confirm')
        this.confirming = false
        this.tavern.send({action:cmd,id:value})
        return
    }
  }
}
