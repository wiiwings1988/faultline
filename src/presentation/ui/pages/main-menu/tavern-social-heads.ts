import type {TavernChat, TavernIdentity, TavernSnapshot} from '../../../../application/contracts.ts'

export type TavernPlate = {id:string; x:number; y:number; feet:number; projected:boolean}
type Head = {
  holder:HTMLDivElement; priority:number; expires:number
  button:HTMLButtonElement; name:HTMLSpanElement; simulated:boolean; speech:HTMLSpanElement
}
type Box = {left:number; top:number; right:number; bottom:number}

const obstacles = [
  '.tv-dock','.tv-tools','.tv-profile','.tv-tables','.tv-pin','.tv-owner','.tv-bookshelf','.tv-record-pin',
  '.tv-social-nav','.tv-social-duel','.tv-social-sheet','.tv-table-inspector','.tv-social-chat:is(.writing,.recent)',
  '.tv-social-chat [data-social=chat]','.tv-social-notice',
].map(selector => selector+':not([hidden])').join(',')

/** The scene owns projection. Only labels participate in this screen-space layout. */
export class TavernHeads {
  private readonly heads = new Map<string,Head>()
  constructor(private readonly container:HTMLElement) {}

  sync(state:TavernSnapshot|null, localName:string) {
    const people = new Map<string,TavernIdentity>()
    const me = state?.self ?? {id:'local', name:localName, avatar:''}
    people.set(me.id,me)
    for (const person of state?.people ?? []) people.set(person.id,person)
    for (const table of state?.tables ?? []) {
      for (const seat of table.seats) if (!people.has(seat.id)) people.set(seat.id,seat)
    }
    for (const [id,head] of this.heads) {
      if (people.has(id)) continue
      head.holder.remove()
      this.heads.delete(id)
    }
    for (const [id,person] of people) {
      let head = this.heads.get(id)
      if (!head) {
        const holder = document.createElement('div')
        holder.className = 'tv-head-label'
        holder.style.visibility = 'hidden'
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'tv-nameplate'
        button.dataset.social = 'person'
        button.dataset.person = id
        const name = document.createElement('span')
        button.append(name)
        if (person.simulated) {
          const badge = document.createElement('small')
          badge.className = 'tv-simulated'
          badge.textContent = '模拟'
          button.append(badge)
        }
        const speech = document.createElement('span')
        speech.className = 'tv-speech'
        speech.hidden = true
        holder.append(speech,button)
        this.container.append(holder)
        this.heads.set(id,head={holder,button,name,simulated:!!person.simulated,speech,priority:0,expires:0})
      }
      const party = state?.party?.members.some(member => member.id===id)
      const friend = state?.friends.some(member => member.id===id)
      const kind = id===me.id ? 'self' : party ? 'party' : friend ? 'friend' : 'guest'
      head.priority = kind==='self' ? 4 : party ? 2 : friend ? 1 : person.simulated ? -1 : 0
      if (head.holder.dataset.kind!==kind) head.holder.dataset.kind = kind
      if (head.name.textContent!==person.name) head.name.textContent = person.name
      const title = person.name + (person.simulated ? ' · 模拟酒客' : id==='local' ? ' · 本机' : ' · '+id) +
        (kind==='self' ? ' · 我' : kind==='party' ? ' · 队友' : friend ? ' · 好友' : '')
      if (head.button.title!==title) head.button.title = title
    }
  }

  say(message:TavernChat) {
    const head = this.heads.get(message.from)
    if (!head || head.simulated) return
    head.speech.textContent = (message.scope==='party' ? '队伍 · ' : '') + message.text
    head.speech.dataset.scope = message.scope
    head.speech.hidden = false
    head.expires = performance.now() + 5200
  }

  clearSpeech() {
    for (const head of this.heads.values()) {
      head.speech.hidden = true
      head.expires = 0
    }
  }

  tick(plates:TavernPlate[]) {
    const now = performance.now()
    for (const head of this.heads.values()) {
      if (head.expires && now >= head.expires) {
        head.speech.hidden = true
        head.expires = 0
      }
    }
    // Measure before changing any transforms. Expanded menus, room pins and
    // the player's chat history reserve their actual bounds, including on zoom.
    const visible = new Set<Head>()
    if (plates.length) {
      const occupied:Box[] = []
      this.container.parentElement?.querySelectorAll<HTMLElement>(obstacles).forEach(el=>{
        const box = el.getBoundingClientRect()
        if (box.width && box.height) occupied.push(box)
      })
      for (const p of plates) {
        const button = this.heads.get(p.id)?.button
        if (button && button.hasAttribute('data-projection')!==p.projected) button.toggleAttribute('data-projection',p.projected)
      }
      const labels = plates.flatMap(p=>{
        const head = this.heads.get(p.id)
        if (!head || !Number.isFinite(p.x+p.y) || p.x<0 || p.x>innerWidth || p.y<0 || p.y>innerHeight) return []
        return [{p,head,w:head.holder.offsetWidth,h:head.holder.offsetHeight,
          priority:head.priority+(head.expires ? 3 : 0)}]
      }).sort((a,b)=>b.priority-a.priority || a.p.y-b.p.y || a.p.id.localeCompare(b.p.id))
      for (const {p,head,w,h} of labels) {
        if (!w || !h || visible.has(head)) continue
        const headY = p.y - (head.holder.dataset.kind==='self' ? 19 : 4)
        // Pack up from the head, then try its two shoulders. Avoid covering
        // another person's name even when several avatars stand on one spot.
        const positions = [headY-h,headY-h-27,headY-h-54,headY-h-81,headY-h-108]
        // Near the top edge, keep the guest selectable below their feet.
        if (Number.isFinite(p.feet)) positions.push(p.feet+6)
        let placed = false
        for (const offset of [0,-1,1]) {
          const x = Math.round(Math.max(4,Math.min(innerWidth-w-4,p.x-w/2 + offset*(w/2+12))))
          for (const candidate of positions) {
            const y = Math.round(candidate)
            if (y<4 || y+h>innerHeight-4) continue
            if (occupied.some(r=>x<r.right+3 && x+w>r.left-3 && y<r.bottom+3 && y+h>r.top-3)) continue
            occupied.push({left:x,right:x+w,top:y,bottom:y+h})
            const transform = 'translate3d('+x+'px,'+y+'px,0)'
            if (head.holder.style.transform!==transform) head.holder.style.transform = transform
            visible.add(head)
            placed = true
            break
          }
          if (placed) break
        }
      }
    }
    this.heads.forEach(head => {
      const value = visible.has(head) ? 'visible' : 'hidden'
      if (head.holder.style.visibility!==value) head.holder.style.visibility = value
    })
  }
}
