// Dialogue stays independent of the model. Each beat can be replaced by
// a voiced line later without changing the hall input or avatar lifecycle.
import {avatarCard,storedAppearance,type TavernAvatar as Avatar} from './tavern-avatars.ts'

type WelcomeSound = (cue:'click'|'tab'|'confirm'|'error')=>void

export const keeperTitle='刺蛇老板'
export const welcomeKey = 'wc-sc.tavern.welcome.v1'

export type KeeperCue = {
  viewport: HTMLElement
  line: string
  beat: number
  choicePosition?: number
}

const lines = [
  {text:'欢迎来两界酒馆！我是这儿的老板，小刺刺。\n刀枪带着，火气留在门口。有恩怨，咱们上桌解决。',reply:'怎么开局？'},
  {text:'点空桌备战，点有人的桌子看看谁在玩。\n想找对手就点「快速匹配」，也能开桌公开招募。',reply:'能玩自己的地图吗？'},
  {text:'当然！点我头上的「创作工坊」，就能选本地地图。\n想重温经典战役？点吧台旁边的书架，挑一章吧。',reply:'明白了'},
]
const prompt='最后，在名册上签个名吧。你想让我怎么称呼你？'

export function hasMetKeeper(){
  try{return localStorage.getItem(welcomeKey)==='done'}catch{return false}
}

export class TavernWelcome {
  private readonly dialog=document.createElement('dialog')
  private readonly viewport:HTMLElement
  private readonly avatars:Avatar[]
  private readonly cue:(cue:KeeperCue|null)=>void
  private readonly name:HTMLInputElement
  private readonly confirm:(id:string,name:string)=>void
  private readonly playSound:WelcomeSound
  private beat=0
  private selected:string
  private readonly events=new AbortController()

  constructor(container:HTMLElement,avatars:Avatar[],current:string,cue:(cue:KeeperCue|null)=>void,
    confirm:(id:string,name:string)=>void,playSound:WelcomeSound,initialName:string,skipToRegister=false){
    this.avatars=avatars
    this.selected=storedAppearance(current)?.id??avatars[0].id
    this.cue=cue
    this.confirm=confirm
    this.playSound=playSound
    const root=this.dialog
    root.className='keeper-welcome'
    root.setAttribute('aria-labelledby','keeper-name')
    root.setAttribute('aria-describedby','keeper-line')
    root.innerHTML=`<div class="keeper-layout">
      <div class="keeper-scene"></div>
      <section class="keeper-ledger">
        <header><i></i><h2 id="keeper-name">${keeperTitle}</h2><i></i></header>
        <p id="keeper-line" aria-live="polite"></p>
        <div class="keeper-pick" hidden>
          <label class="keeper-signature"><span>你的名字</span><input type="text" maxlength="18" autocomplete="off" spellcheck="false" aria-describedby="keeper-hint" placeholder="输入你的昵称" required></label>
          <div class="keeper-cards" role="group" aria-label="选择酒馆形象"></div>
          <p id="keeper-hint">联网后保存昵称和形象，在本浏览器自动认回。出战阵营另选。</p>
        </div>
        <footer>
          <button type="button" data-keeper="prev">上一句</button>
          <div class="keeper-beads" aria-hidden="true">${Array.from({length:lines.length+1},()=>'<i></i>').join('')}</div>
          <button type="button" class="v19-btn amber" data-keeper="next"></button>
        </footer>
      </section>
      <button type="button" data-keeper="pick">直接选角色</button>
    </div>`
    this.name=root.querySelector<HTMLInputElement>('.keeper-signature input')!
    this.name.value=initialName
    this.name.addEventListener('input',()=>this.name.setCustomValidity(''),{signal:this.events.signal})
    this.viewport=root.querySelector<HTMLElement>('.keeper-scene')!
    this.viewport.setAttribute('role','img')
    this.viewport.setAttribute('aria-label',`站在柜台后向你打招呼的${keeperTitle}`)
    const cards=root.querySelector<HTMLElement>('.keeper-cards')!
    for(const a of avatars){
      const button=document.createElement('button')
      button.type='button'
      button.dataset.keeper='character'
      button.dataset.avatar=a.id
      button.innerHTML=avatarCard(a)
      cards.append(button)
    }
    container.append(root)
    const signal=this.events.signal
    root.addEventListener('click',e=>{
      e.stopPropagation()
      const target=(e.target as Element).closest<HTMLButtonElement>('[data-keeper]')
      if(!target||!this.open)return
      if(target.dataset.keeper!=='next' || this.beat!==lines.length)
        this.playSound(target.dataset.keeper==='character'?'click':'tab')
      switch(target.dataset.keeper){
        case 'prev':this.showBeat(this.beat-1);break
        case 'next':
          if(this.beat===lines.length)this.finish()
          else this.showBeat(this.beat+1)
          break
        case 'pick':this.showBeat(lines.length);break
        case 'character':this.select(target.dataset.avatar!);break
      }
    },{signal})
    root.addEventListener('cancel',e=>{
      e.preventDefault()
      if(this.beat!==lines.length){this.playSound('tab');this.showBeat(lines.length)}
    },{signal})
    root.addEventListener('keydown',e=>{
      e.stopPropagation()
      if(e.isComposing||e.metaKey||e.ctrlKey||e.altKey)return
      if(e.target===this.name){
        if(e.key==='Enter'&&!e.repeat){e.preventDefault();this.finish()}
        return
      }
      if(e.repeat&&(e.key==='Enter'||e.code==='Space')){e.preventDefault();return}
      if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return
      e.preventDefault()
      this.playSound(this.beat===lines.length?'click':'tab')
      const step=e.key==='ArrowLeft'?-1:1
      if(this.beat===lines.length){
        const i=this.avatars.findIndex(a=>a.id===this.selected)
        const start=i<0&&step<0?0:i
        this.select(this.avatars[(start+step+this.avatars.length)%this.avatars.length].id)
      }else this.showBeat(this.beat+step)
    },{signal})
    this.showBeat(skipToRegister?lines.length:0)
    root.showModal()
    this.focusNext()
    this.notify()
  }

  get open(){return this.dialog.open}
  private finish(){
    const name=this.name.value.trim().replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim()
    if(!name){
      this.playSound('error')
      this.name.setCustomValidity('请先写下你的名字')
      this.name.reportValidity()
      this.name.focus()
      return
    }
    this.playSound('confirm')
    this.confirm(this.selected,name)
  }
  private focusNext(){
    if(this.beat===lines.length&&!this.name.value.trim()){
      this.name.focus({preventScroll:true})
      return
    }
    this.dialog.querySelector<HTMLButtonElement>('[data-keeper=next]')!.focus({preventScroll:true})
  }
  private notify(){
    if(!this.open)return
    const index=this.beat===lines.length?this.avatars.findIndex(a=>a.id===this.selected):-1
    this.cue({viewport:this.viewport,line:lines[this.beat]?.text??prompt,beat:this.beat,
      choicePosition:index<0?undefined:index/Math.max(1,this.avatars.length-1)})
  }
  private showBeat(beat:number){
    this.beat=Math.max(0,Math.min(lines.length,beat))
    const picking=this.beat===lines.length
    const d=this.dialog
    d.dataset.beat=String(this.beat)
    d.classList.toggle('is-picking',picking)
    d.querySelector<HTMLElement>('.keeper-pick')!.hidden=!picking
    d.querySelector<HTMLElement>('[data-keeper=pick]')!.hidden=picking
    d.querySelector<HTMLElement>('[data-keeper=prev]')!.style.visibility=this.beat?'visible':'hidden'
    d.querySelectorAll('.keeper-beads i').forEach((el,i)=>el.classList.toggle('is-current',i===this.beat))
    const text=d.querySelector<HTMLElement>('#keeper-line')!
    text.textContent=lines[this.beat]?.text??prompt
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      text.animate([{opacity:.15,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:210})
    this.syncChoice()
    if(this.open){this.focusNext();this.notify()}
  }
  private select(id:string){
    this.selected=id
    this.syncChoice()
    this.focusNext()
    this.notify()
  }
  private syncChoice(){
    const choice=this.avatars.find(a=>a.id===this.selected)
    for(const el of Array.from(this.dialog.querySelectorAll<HTMLButtonElement>('[data-avatar]')))
      el.setAttribute('aria-pressed',String(el.dataset.avatar===this.selected))
    this.dialog.querySelector('[data-keeper=next]')!.textContent=lines[this.beat]?.reply??
      (choice?'以'+choice.title+'入馆':'继续用'+(storedAppearance(this.selected)?.title??'当前形象'))
  }
  dispose(){
    this.events.abort()
    this.dialog.close()
    this.cue(null)
    this.dialog.remove()
  }
}
