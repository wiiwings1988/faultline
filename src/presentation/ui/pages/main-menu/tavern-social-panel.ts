import type {RoomSummary,TavernConnection,TavernContact,TavernSnapshot} from '../../../../application/contracts.ts'
import {escapeHtml as esc} from '../../shared/top-bar.ts'
import {storedAppearance} from './tavern-avatars.ts'

export type SocialPanel = 'lines'|'friends'|'party'|'board'|'person'
export type SocialView = {
  panel:SocialPanel; person:string; connection:TavernConnection; playerName:string
  rooms:readonly RoomSummary[]; occupied:boolean; confirming:boolean
}

const action = (cmd:string,label:string,value='',primary=false,disabled=false) =>
  `<button type="button" data-social="${cmd}" data-value="${esc(value)}" class="v19-btn${primary?' amber':''}"${disabled?' disabled':''}>${esc(label)}</button>`
const hint = (text:string) => '<p class="tv-social-hint">'+esc(text)+'</p>'
const section = (text:string) => '<h4>'+esc(text)+'</h4>'
const shortId = (id:string) => id==='local' ? '本机' : '#'+id.slice(-6)
const where = (p:TavernContact,s:TavernSnapshot) => !p.online ? '离线' : p.line===s.line ? '本线' : p.line!==null ? p.line+' 线' : '在线'
const visiting = (p:TavernContact,s:TavernSnapshot) => s.people.some(g=>g.id===p.id) ? '在本厅' : '暂离'
const sameLine = (s:TavernSnapshot):TavernContact[] => {
  const people = new Map([[s.self.id,s.self]])
  for (const p of s.people) people.set(p.id,p)
  return [...people.values()].map(p=>({...p,online:!p.simulated,line:p.simulated ? null : s.line}))
}
const appearance = (p:TavernContact) => storedAppearance(p.avatar) ?? (p.simulated ? storedAppearance('marine') : undefined)
const name = (p:TavernContact) => (p.simulated ? '<i class="tv-simulated">模拟</i>' : '')+esc(p.name)
function face(p:TavernContact) {
  const avatar = appearance(p)
  return avatar ? `<img src="${esc(avatar.art)}" alt="" draggable="false">` : ''
}
function member(s:TavernSnapshot,p:TavernContact,actions='') {
  const self = s.self.id===p.id
  const party = s.party?.members.some(m=>m.id===p.id)
  const role = s.party?.leader===p.id ? '队长' : self ? '我' : party ? '队友' : ''
  const detail = p.simulated
    ? [appearance(p)?.title,s.friends.some(f=>f.id===p.id)?visiting(p,s):'']
    : [role,where(p,s),shortId(p.id)]
  return `<div class="tv-social-row">
    <button class="tv-social-member" type="button" data-social="person" data-person="${esc(p.id)}" title="${esc(p.name+' · '+(p.simulated?'模拟酒客':p.id))}">
      ${face(p)}<span><b>${name(p)}</b><small class="${p.online&&!p.simulated?'online':''}">${esc(detail.filter(Boolean).join(' · '))}</small></span>
    </button>${actions}</div>`
}
function follow(s:TavernSnapshot,p:TavernContact) {
  if (p.simulated || !p.online || p.line===null || p.line===s.line) return ''
  const line = s.lines.find(l=>l.id===p.line)
  const full = !!line && line.count>=line.capacity
  return action('line',full?'已满':'去 '+p.line+' 线',String(p.line),false,full)
}
function invites(s:TavernSnapshot,p:TavernContact) {
  if (p.simulated) return ''
  if (s.invites.some(a=>a.id===p.id)) {
    return action('join_party','入队',p.id,true,!!s.party)+action('decline_party','拒绝',p.id)
  }
  if (!p.online || s.party?.members.some(a=>a.id===p.id) || (s.party && s.party.leader!==s.self.id)) return ''
  return action('invite','邀组队',p.id)
}
function request(id:string) {
  return action('accept','同意',id,true)+action('decline','拒绝',id)
}
function roomButton(view:SocialView,code:string|undefined,label:string) {
  if (!code || !view.rooms.some(r=>r.code===code)) return ''
  return action('join',label,code,true,view.occupied)
}
function person(view:SocialView,s:TavernSnapshot) {
  const {person:id} = view
  const friend = s.friends.find(p=>p.id===id)
  const projection = s.tables.flatMap(t=>t.seats).find(p=>p.id===id)
  const p:TavernContact|undefined = friend ?? s.party?.members.find(p=>p.id===id) ??
    [...s.incoming,...s.outgoing,...s.invites,...sameLine(s)].find(p=>p.id===id) ??
    (projection && {...projection,online:true,line:null})
  if (!p) return hint('这位客人已离开本线。')
  const incoming = !p.simulated && s.incoming.some(f=>f.id===id)
  const outgoing = !p.simulated && s.outgoing.some(f=>f.id===id)
  const friendAction = friend
    ? view.confirming ? action('remove','确认删除好友',id)+action('keep','取消') : action('confirm-remove','删除好友',id)
    : incoming ? request(id) : outgoing ? action('remove','撤回申请',id) : action('friend','加好友',id,true)
  const room = p.simulated ? '' : roomButton(view,p.roomCode,'加入公开桌')
  const status = p.simulated ? visiting(p,s) : where(p,s)
  return `<div class="tv-social-person">${face(p)}<span><b>${name(p)}</b>
      <small>${esc([friend?'好友':'',status,appearance(p)?.title].filter(Boolean).join(' · '))}</small></span></div>
    ${p.simulated ? hint(view.connection.status==='online' ? '模拟酒客可以加为好友，不能聊天或组队。' : localFriends)
      : '<p class="tv-social-id">酒馆 ID　'+esc(p.id)+'</p>'}
    ${incoming ? hint('对方向你发来了好友申请。') : ''}
    <div class="tv-social-actions">${friendAction}${invites(s,p)}${follow(s,p)}${room}</div>
    ${room && view.occupied ? hint('先离开当前房间或取消匹配，再加入另一桌。') : ''}`
}
function self(view:SocialView) {
  const {connection,playerName} = view
  const s = connection.status==='online' ? connection.state : null
  return `<p class="tv-social-id">${s ? '酒馆 ID　'+esc(s.self.id) : '本机形象 · 连接后显示酒馆 ID'}</p>
    <div class="tv-social-rename"><label for="tv-social-name">${s?'昵称':'本机昵称'}</label>
      <input type="text" maxlength="18" id="tv-social-name" autocomplete="off" value="${esc(playerName)}">
      ${action('rename','保存','',true)}</div>`
}

const localFriends = '离线添加的模拟好友仅保存在本机。'
function simulatedList(s:TavernSnapshot,friends=false) {
  const people = (friends ? s.friends : sameLine(s)).filter(p=>p.simulated)
  if (!people.length) return ''
  return section((friends?'模拟好友':'模拟酒客')+' · '+people.length)+people.map(p=>member(s,p)).join('')
}

export function panelContents(view:SocialView) {
  const {connection,rooms,occupied} = view
  const {state:s,status} = connection
  if (view.panel==='person' && (view.person==='local'||view.person===s?.self.id)) return self(view)
  if (status!=='online' || !s) {
    if (s && view.panel==='person') return person(view,s)
    if (s && view.panel==='friends') return hint(localFriends)+
      (simulatedList(s,true) || hint('点击模拟酒客或头顶的昵称，加为好友。'))
    const connecting = status==='connecting'
    const note = connecting ? '正在连接酒馆…' : connection.notice || '酒馆离线，仍可单机游玩。'
    return hint(note)+'<div class="tv-social-actions">'+
      action('reconnect',connecting?'连接中':'重新连接','',true,connecting)+
      action('me','我的昵称')+'</div>'+(s ? simulatedList(s) : '')
  }
  switch (view.panel) {
    case 'person': return person(view,s)
    case 'lines':
      return '<div class="tv-social-lines">'+s.lines.map(l=>{
        const here = l.id===s.line, full = l.count>=l.capacity
        const invited=s.friends.some(p=>!p.simulated&&p.line===l.id)||s.party?.members.some(p=>p.line===l.id)
        const reserved=!here && !invited && l.count>=l.openLimit
        const mark=here?'当前':full?'已满':reserved?'预留':invited?'汇合':''
        return action('line',l.id+' 线　'+l.count+'/'+l.capacity+(mark?' · '+mark:''),String(l.id),here,here||full||reserved)
      }).join('')+'</div>'+(s.lines.some(l=>l.count>=l.openLimit)?hint('预留座位供好友和队友汇合。招募榜可跨线入桌。'):'')+
        section('本线玩家')+sameLine(s).filter(p=>!p.simulated).map(p=>member(s,p)).join('')+simulatedList(s)
    case 'friends': {
      const players = s.friends.filter(p=>!p.simulated)
      return (s.incoming.length ? section('好友申请 · '+s.incoming.length)+s.incoming.map(p=>member(s,p,request(p.id))).join('') : '')+
        section('玩家好友 · '+players.filter(p=>p.online).length+'/'+players.length+' 在线')+
        (players.sort((a,b)=>Number(b.online)-Number(a.online)).map(p=>
          member(s,p,follow(s,p)+invites(s,p))).join('') || hint('点击玩家或头顶的昵称，发送好友申请。'))+
        (s.outgoing.length ? section('等待对方确认')+s.outgoing.map(p=>member(s,p,action('remove','撤回',p.id))).join('') : '')+
        simulatedList(s,true)
    }
    case 'party': {
      const {party} = s
      const incoming = s.invites.length ? section('组队邀请 · '+s.invites.length)+
        s.invites.map(p=>member(s,p,invites(s,p))).join('')+(party ? hint('先离开当前队伍，才能接受新邀请。') : '') : ''
      if (!party) return incoming+hint('尚未组队。点击其他玩家，邀请对方一起玩。')
      const leader = party.leader===s.self.id
      const captain = party.members.find(p=>p.id===party.leader)
      const mine = party.members.find(p=>p.id===s.self.id)
      const code = captain?.roomCode ?? party.roomCode
      const room = rooms.find(r=>r.code===code)
      const whose = captain?.roomCode===code ? '队长' : '队友'
      const here = mine?.roomCode===code
      const roomNote = room ? '<div class="tv-social-row"><span><b>'+esc(room.name)+'</b><small>'+whose+'的公开桌 · '+
        room.humanCount+'/'+room.maxHumans+'</small></span>'+(here ? '<small>已在桌边</small>' : roomButton(view,room.code,'加入'+whose+'的桌'))+'</div>'
        : hint(code ? '队伍的公开桌暂时没有空位。' : leader ? '开一张公开桌，队友就能从这里加入。' : '队长开公开桌后，可在这里加入。')
      return incoming+section('我的队伍 · '+party.members.length)+roomNote+
        (room && occupied && !here ? hint('已在房间或匹配中，暂不能加入另一桌。') : '')+
        party.members.map(p=>member(s,p,follow(s,p))).join('')+
        '<div class="tv-social-actions">'+action('party-chat','队伍聊天','',true)+action('leave_party','离开队伍')+'</div>'
    }
    case 'board':
      return '<div class="tv-social-row"><b>全服公开桌 · '+rooms.length+'</b>'+action('refresh','刷新')+'</div>'+
        (occupied ? hint('先离开当前房间或取消匹配，再加入另一桌。') : '')+
        (rooms.map(r=>`<div class="tv-social-row"><span><b>${esc(r.name)}</b>
          <small>${r.rules==='warcraft'?'魔兽':'星际'} · ${r.teamSize}v${r.teamSize} · ${esc(r.mapTitle)}</small>
          <small>房主 ${esc(r.hostName)} · #${esc(r.code)}</small></span>
          ${action('join',r.humanCount+'/'+r.maxHumans+(r.hasPassword?' · 需密码':' · 入座'),r.code,true,occupied)}</div>`).join('') || hint('还没有招募中的公开桌。'))
  }
}
