import {regularCardExamples,type TavernConnection,type TavernContact} from '../../../../application/contracts.ts'
import {raceTitle} from '../../../roster.ts'
import {raceCrests} from '../../shared/race-crests.ts'
import {escapeHtml as esc} from '../../shared/top-bar.ts'
import {action,follow,invites,member,request} from './tavern-social-panel.ts'

export type FriendTab = 'all'|'requests'|'regulars'

function controls(tab:FriendTab,query:string,online:boolean,pending:number) {
  const button = (key:FriendTab,label:string) =>
    `<button type="button" data-social="friend-tab" data-value="${key}" aria-pressed="${key===tab}">${label}</button>`
  const badge = pending ? `<span class="tv-friend-badge" aria-label="${pending} 条待处理申请">${pending}</span>` : ''
  const placeholder = tab==='regulars' ? '搜索模拟好友昵称' : '搜索昵称或酒馆 ID'
  return `<div class="tv-friend-controls">
    ${online ? `<div class="tv-friend-tabs" role="group" aria-label="好友分类">
      ${button('all','玩家好友')}${button('requests','好友申请'+badge)}${button('regulars','模拟好友')}
    </div>` : ''}
    <div class="tv-friend-tools">
      <label class="tv-friend-search">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5"/><path d="m12 12 5.5 5.5"/>
        </svg>
        <input id="tv-friend-search" type="search" value="${esc(query)}" autocomplete="off" spellcheck="false"
          aria-label="${placeholder}" placeholder="${placeholder}">
      </label>
      ${action('me','我的名片')}
    </div>
  </div>`
}

const heading = (text:string) => '<h4>'+esc(text)+'</h4>'
const empty = (text:string) => '<p class="tv-friend-empty">'+esc(text)+'</p>'
const note = (text:string) => '<p class="tv-friend-note">'+esc(text)+'</p>'

function regularGallery() {
  const buttons = regularCardExamples.map(card=>{
    const race = card.races[0].race
    const label = raceTitle(race)
    const title = esc(label+' · 查看模拟常客「'+card.name+'」的名片')
    return `<button type="button" data-social="preview-regular" data-person="${esc(card.id)}" title="${title}" aria-label="${title}">
      <img src="${esc(raceCrests[race])}" alt="" draggable="false">${esc(label)}
    </button>`
  })
  return heading('七族名片 · 模拟常客预览')+
    '<div class="tv-regular-gallery" role="group" aria-label="七族名片">'+buttons.join('')+'</div>'
}

export function renderFriends(connection:TavernConnection,tab:FriendTab,query:string):string {
  const s = connection.state
  const online = connection.status==='online' && !!s
  const current = online ? tab : 'regulars'
  // TavernPresence keeps the local roster under its own identity, separate from network friends.
  if (!s || (!online && s.self.id!=='local')) return empty('暂时无法读取本机模拟好友。')+action('me','我的名片')

  const incoming = online ? s.incoming.filter(p=>!p.simulated) : []
  const tools = controls(current,query,online,incoming.length)
  const term = query.trim().toLowerCase()
  const id = term.replace(/^#/,'')
  const matches = (p:TavernContact) => p.name.toLowerCase().includes(term) || (!!id && p.id.toLowerCase().includes(id))
  const noMatch = empty('当前列表中没有匹配的结果。')
  if (current==='requests') {
    const received = incoming.filter(matches)
    const sent = s.outgoing.filter(p=>!p.simulated && matches(p))
    if (!received.length && !sent.length) return tools+(term ? noMatch : empty('暂无收到或发出的好友申请。'))
    return tools+heading('收到的申请 · '+received.length)+
      received.map(p=>member(s,p,request(p.id))).join('')+
      heading('发出的申请 · '+sent.length)+
      sent.map(p=>member(s,p,action('remove','撤回申请',p.id))).join('')
  }

  if (current==='regulars') {
    const regulars = s.friends.filter(p=>p.simulated && matches(p))
    const label = online ? '模拟好友' : '本机模拟好友'
    const hint = online ? '模拟酒客不能聊天、组队或对战。' : '离线时，好友列表仅显示本机保存的模拟好友。'
    return tools+heading(label+' · '+regulars.length)+
      (regulars.map(p=>member(s,p)).join('') || (term ? noMatch : empty('在大厅点击模拟酒客，可将对方加为好友。')))+
      note(hint)+(term ? '' : regularGallery())
  }

  const players = s.friends.filter(p=>!p.simulated)
  const count = players.filter(p=>p.online).length
  const roster = players.filter(matches).sort((a,b)=>Number(b.online)-Number(a.online))
  const title = heading('玩家好友 · '+count+'/'+players.length+' 在线'+(term ? ' · 找到 '+roster.length+' 人' : ''))
  if (!roster.length) return tools+title+(term ? noMatch : empty('点击酒馆里的玩家或昵称，在名片中发送好友申请。'))
  return tools+title+roster.map(p=>member(s,p,follow(s,p)+invites(s,p))).join('')+
    note('点击头像或昵称，可在名片中删除好友。')
}
