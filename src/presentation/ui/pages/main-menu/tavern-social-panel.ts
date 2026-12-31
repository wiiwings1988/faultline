import {regularCards,regularCardExamples,type RoomSummary,type TavernConnection,type TavernContact,type TavernSnapshot} from '../../../../application/contracts.ts'
import {escapeHtml as esc} from '../../shared/top-bar.ts'
import {storedAppearance} from './tavern-avatars.ts'
import {renderTavernCard} from './tavern-card.ts'

export type SocialPanel = 'lines'|'friends'|'party'|'board'|'person'
export type SocialView = {
  panel:Exclude<SocialPanel,'friends'>; person:string; connection:TavernConnection; playerName:string
  rooms:readonly RoomSummary[]; occupied:boolean; confirming:boolean
  size:number; editing:boolean; cardFailed:boolean; previewRegular:boolean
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
  if (!p.online || s.party?.members.some(a=>a.id===p.id) || (s.party && (s.party.leader!==s.self.id || s.party.members.length>=8))) return ''
  return action('invite','邀请组队',p.id,true)
}
function request(id:string) {
  return action('accept','通过申请',id,true)+action('decline','拒绝申请',id)
}
function roomButton(view:SocialView,code:string|undefined,label:string) {
  if (!code || !view.rooms.some(r=>r.code===code)) return ''
  return action('join',label,code,true,view.occupied)
}
export {member,follow,invites,request,action}
function person(view:SocialView,s:TavernSnapshot) {
  const {person:id, connection, editing, size, cardFailed:failed} = view
  const online=connection.status==='online'
  const self=s.self.id===id
  const regular=regularCards.get(id)
  const card=regular ?? (connection.card?.id===id ? connection.card : undefined)
  const friend=s.friends.find(p=>p.id===id)
  const projection=s.tables.flatMap(t=>t.seats).find(p=>p.id===id) ??
    s.tables.flatMap(t=>t.lineup??[]).find(row=>row.identity?.id===id)?.identity
  const sender=connection.chat.slice().reverse().find(m=>m.from===id)
  const other=s.duel?.peer.id===id ? s.duel.peer : s.seatInvite?.from.id===id ? s.seatInvite.from : undefined
  // The sender can leave before someone clicks the message. Keep its
  // identity as a fallback, but never infer current presence from chat.
  const snapshot=card ?? (sender && {id,name:sender.name,avatar:sender.avatar??''})
  const p:TavernContact|undefined=friend ?? s.party?.members.find(p=>p.id===id) ??
    [...s.incoming,...s.outgoing,...s.invites,...sameLine(s)].find(p=>p.id===id) ??
    (projection && {...projection,online:true,line:null}) ??
    (other && {...other,online:true,line:null}) ??
    (snapshot && {...snapshot,online:false,line:null})
  if (!p) return hint('这位客人已离开本线。')
  let actions=''
  if(self){
    actions=editing ? action('rename','保存','',true)+action('cancel-edit','取消')
      : action('edit','编辑资料','',true,online&&!card)+action('friends','好友管理')
  }else if(view.previewRegular && regular){
    // A preview must not register as an arrival or expose friendship actions.
    const index=regularCardExamples.indexOf(regular)
    const count=regularCardExamples.length
    const adjacent=(delta:number)=>regularCardExamples[(index+delta+count)%count].id
    actions=action('preview-regular','‹ 上一族',adjacent(-1))+action('preview-regular','下一族 ›',adjacent(1),true)
  }else if(friend&&view.confirming){
    actions=action('remove','确认删除好友',id)+action('keep','取消')
  }else if(p.simulated){
    if(friend)actions=action('confirm-remove','删除好友',id)
    else if(s.people.some(guest=>guest.id===id))actions=action('friend','加好友',id,true)
  }else{
    const incoming=s.incoming.some(f=>f.id===id)
    const outgoing=s.outgoing.some(f=>f.id===id)
    actions=friend ? action('confirm-remove','删除好友',id)
      : incoming ? request(id) : outgoing ? action('remove','撤回申请',id)
      : action('friend','加好友',id)
    if(online){
      actions+=invites(s,p)
      if(other && s.duel){
        actions+=s.duel.incoming ? action('accept_duel','接受约战',s.duel.code,true,view.occupied)+action('decline_duel','拒绝',s.duel.code)
          : action('cancel_duel','撤回约战',s.duel.code)
      }else if(p.online&&!p.roomCode && !projection && !s.seatInvite && (p.line===s.line||friend||s.party?.members.some(m=>m.id===id))){
        actions+=action('challenge','邀请对战',id,false,view.occupied||!!s.duel)
      }
      actions+=follow(s,p)+roomButton(view,p.roomCode,'加入公开桌')
    }
  }
  if(failed&&!card&&online&&!p.simulated)actions+=action('card-retry','重新读取',id)
  return renderTavernCard({person:p,card,self,online,friend:!!friend,size,actions,editing,localName:view.playerName,failed})
}

function simulatedList(s:TavernSnapshot) {
  const people = sameLine(s).filter(p=>p.simulated)
  return people.length ? section('模拟酒客 · '+people.length)+people.map(p=>member(s,p)).join('') : ''
}

export function panelContents(view:SocialView) {
  const {connection,rooms,occupied} = view
  const {state:s,status} = connection
  if (view.panel==='person') return s ? person(view,s) : hint('正在连接酒馆…')
  if (status!=='online' || !s) {
    const connecting = status==='connecting'
    const note = connecting ? '正在连接酒馆…' : connection.notice || '酒馆离线，仍可单机游玩。'
    return hint(note)+'<div class="tv-social-actions">'+
      action('reconnect',connecting?'连接中':'重新连接','',true,connecting)+
      action('me','我的名片')+'</div>'+(s ? simulatedList(s) : '')
  }
  switch (view.panel) {
    case 'lines':
      return '<div class="tv-social-lines">'+s.lines.map(l=>{
        const here = l.id===s.line, full = l.count>=l.capacity
        const invited=s.friends.some(p=>!p.simulated&&p.line===l.id)||s.party?.members.some(p=>p.line===l.id)
        const reserved=!here && !invited && l.count>=l.openLimit
        const mark=here?'当前':full?'已满':reserved?'预留':invited?'汇合':''
        return action('line',l.id+' 线　'+l.count+'/'+l.capacity+(mark?' · '+mark:''),String(l.id),here,here||full||reserved)
      }).join('')+'</div>'+(s.lines.some(l=>l.count>=l.openLimit)?hint('预留座位供好友和队友汇合。招募榜可跨线入桌。'):'')+
        section('本线玩家')+sameLine(s).filter(p=>!p.simulated).map(p=>member(s,p)).join('')+simulatedList(s)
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
          <small>${r.rules==='warcraft'?'魔兽':'星际'} · ${r.mapBased?(r.starts??r.maxHumans)+' 人图':r.teamSize+'v'+r.teamSize} · ${esc(r.mapTitle)}</small>
          <small>房主 ${esc(r.hostName)} · #${esc(r.code)}</small></span>
          ${action('join',r.humanCount+'/'+r.maxHumans+(r.hasPassword?' · 需密码':' · 入座'),r.code,true,occupied)}</div>`).join('') || hint('还没有招募中的公开桌。'))
  }
}
