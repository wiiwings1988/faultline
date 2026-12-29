import type {TavernChat, TavernConnection, TavernService, TavernSnapshot} from '../../../../application/contracts.ts'
import type {UIPageContext} from '../../types.ts'
import {TavernHeads, type TavernPlate} from './tavern-social-heads.ts'
import {panelContents, type SocialPanel} from './tavern-social-panel.ts'

type Options = {
  context:()=>UIPageContext
  tavern:TavernService
  blocked:()=>boolean
  stopWalking:()=>void
  joinRoom:(code:string)=>void
}
const titles = {lines:'酒馆分线',friends:'好友',party:'队伍',board:'招募公告板',person:'酒馆名片'}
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
  private confirming = false
  private lastHtml = ''
  private noticeTimer = 0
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
        <header><h3 id="tv-social-heading"></h3><button type="button" data-social="close" aria-label="关闭" title="关闭 (Esc)">×</button></header>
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
      <div class="tv-social-notice" role="status" hidden></div>`
    this.sheet = this.find('.tv-social-sheet')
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
    this.root.addEventListener('click',event=>{
      event.stopPropagation()
      if (this.opts.blocked()) return
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-social]:not(:disabled)')
      if (!button) return
      this.opts.context().services.playSound('click')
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
        this.close()
      } else if (e.key==='Enter' && e.target instanceof HTMLInputElement) {
        e.preventDefault()
        if (!e.repeat) this.typing ? this.submit() : this.rename()
      }
    },{signal})
    this.root.addEventListener('keyup',e=>e.stopPropagation(),{signal})
    window.addEventListener('keydown',e=>{
      if (this.opts.blocked() || e.defaultPrevented || composing(e) || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.target instanceof Node && this.root.contains(e.target)) return
      if (e.key==='Escape' && this.modalOpen) {
        e.preventDefault()
        e.stopImmediatePropagation()
        this.close()
      } else if (e.key==='Enter' && this.online && !this.modalOpen && !e.repeat &&
        !(e.target instanceof Element && e.target.closest('input,textarea,select,button,a,[contenteditable=true]'))) {
        e.preventDefault()
        e.stopImmediatePropagation()
        this.write()
      }
    },{signal,capture:true})
    window.addEventListener('pointerdown',e=>{
      if (this.modalOpen && !this.root.contains(e.target as Node)) {
        this.close()
        // Dismissing the panel on the floor must not also walk or take a seat.
        if (e.target instanceof HTMLCanvasElement) e.stopPropagation()
      }
    },{signal,capture:true})
    this.offTavern = this.tavern.subscribe(data=>this.sync(data))
    this.offRooms = this.mp?.subscribe(()=>{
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
    window.clearTimeout(this.noticeTimer)
    this.root.remove()
  }

  tick(plates:TavernPlate[]) {
    const blocked = this.opts.blocked()
    if (blocked && this.modalOpen) this.close()
    if (this.root.hidden!==blocked) this.root.hidden = blocked
    if (!blocked) this.heads.tick(plates)
  }

  openPerson(id:string) {
    if (!id || this.opts.blocked()) return
    this.person = id
    this.show('person')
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
    if (old?.state && old.state.self.id!==s?.self.id && this.panel==='person') {
      // Keep a nickname draft, but never carry a pending deletion across accounts.
      if (this.person===old.state.self.id) this.person = s?.self.id ?? 'local'
      else this.close()
    }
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
    if (this.panel) this.drawSheet()
    const repeatNotice = old?.state===s && old?.chat===data.chat
    if (data.notice && (old?.notice!==data.notice || old?.error!==data.error || repeatNotice)) this.flash(data.notice,data.error)
    else if (!data.notice && old?.notice) this.notice.hidden = true
    if (old?.chat!==data.chat) this.messages(data.chat,!!old)
  }

  private flash(text:string,error=false) {
    this.notice.textContent = text
    this.notice.hidden = false
    this.notice.classList.toggle('error',error)
    window.clearTimeout(this.noticeTimer)
    this.noticeTimer = window.setTimeout(()=>{this.notice.hidden=true},error ? 6500 : 3400)
  }

  private close() {
    if (this.root.contains(document.activeElement) && document.activeElement instanceof HTMLElement) document.activeElement.blur()
    this.panel = undefined
    this.typing = false
    this.field.value = ''
    this.sheet.hidden = this.form.hidden = true
    this.hint.hidden = false
    this.chat.classList.remove('writing')
    this.content.replaceChildren()
    this.lastHtml = ''
    this.nav.querySelectorAll('button').forEach(b=>b.setAttribute('aria-expanded','false'))
  }
  private show(panel:SocialPanel) {
    this.close()
    this.opts.stopWalking()
    this.panel = panel
    this.confirming = false
    this.drawSheet()
    this.sheet.hidden = false
    this.nav.querySelector('[data-social='+panel+']')?.setAttribute('aria-expanded','true')
    this.find('[data-social=close]').focus({preventScroll:true})
    if ((panel==='board'||panel==='party') && this.online) this.mp?.refreshRooms()
  }
  private drawSheet() {
    if (!this.panel) return
    const html = panelContents({
      panel:this.panel,person:this.person,connection:this.tavern.snapshot(),playerName:this.playerName,
      rooms:this.rooms,occupied:this.occupied,confirming:this.confirming,
    })
    if (html===this.lastHtml) return
    this.lastHtml = html
    setText(this.find('#tv-social-heading'),this.panel==='lines' && !this.online ? '酒馆连接' : titles[this.panel])
    const scroll = this.content.scrollTop
    const prev = this.content.querySelector<HTMLButtonElement>('button:focus')
    const input = this.content.querySelector<HTMLInputElement>('input:focus')
    this.content.innerHTML = html
    this.content.scrollTop = scroll
    if (prev) Array.from(this.content.querySelectorAll('button')).find(b=>
      b.dataset.social===prev.dataset.social && b.dataset.value===prev.dataset.value &&
      b.dataset.person===prev.dataset.person)?.focus({preventScroll:true})
    const edit = this.content.querySelector<HTMLInputElement>('input')
    if (input && edit) {
      edit.value = input.value
      edit.focus({preventScroll:true})
    }
  }

  private rename() {
    const field = this.content.querySelector<HTMLInputElement>('input')
    const name = field?.value.trim()
    if (!name) {
      this.flash('请填写昵称。',true)
      field?.focus()
      return
    }
    this.mp?.setPlayerName(name)
    this.close()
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
      sender.textContent = (m.scope==='party'?'[队伍] ':'[本线] ')+m.name
      sender.title = m.name+' · '+m.from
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
      this.tavern.send({action:'say',scope:this.scope,text})
    }
    this.close()
  }

  private click(cmd:string,value:string) {
    const s = this.state
    switch (cmd) {
      case 'lines': case 'friends': case 'party': case 'board':
        if (cmd===this.panel) this.close()
        else this.show(cmd)
        return
      case 'cancel': case 'close': this.close();return
      case 'person': this.openPerson(value);return
      case 'me': this.openPerson(s?.self.id ?? 'local');return
      case 'rename': this.rename();return
      case 'reconnect': this.tavern.reconnect();return
      case 'refresh': this.mp?.refreshRooms();return
      case 'chat': this.write();return
      case 'party-chat': this.write('party');return
      case 'scope':
        if (s?.party) {
          this.scope = this.scope==='line' ? 'party' : 'line'
          this.drawScope(s)
          this.field.focus()
        }
        return
      case 'send': this.submit();return
      case 'confirm-remove': case 'keep':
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
        this.tavern.send({action:'line',line:Number(value)})
        this.close()
        return
      case 'leave_party':
        if (s?.party) this.tavern.send({action:'leave_party'})
        return
      case 'friend': case 'accept': case 'decline': case 'remove':
      case 'invite': case 'join_party': case 'decline_party':
        if (!s || !value || value===s.self.id) return
        this.confirming = false
        this.tavern.send({action:cmd,id:value})
        return
    }
  }
}
