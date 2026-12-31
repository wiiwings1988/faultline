import type {TavernCard, TavernContact} from '../../../../application/contracts.ts'
import {wc3TavernPortraits} from '../../../models/wc3/assets.ts'
import {raceTitle} from '../../../roster.ts'
import {raceCrests} from '../../shared/race-crests.ts'
import {escapeHtml as esc} from '../../shared/top-bar.ts'
import type {RaceId} from '../../types.ts'
import {storedAppearance} from './tavern-avatars.ts'

type CardView = {
  person:TavernContact
  card?:TavernCard
  failed?:boolean
  self:boolean
  online:boolean
  friend:boolean
  size:number
  actions:string
  editing:boolean
  localName:string
}

const sizes = [1,2,3,4]
const crest = (race:RaceId) =>
  `<img src="${esc(raceCrests[race])}" alt="" draggable="false">`

function identity(view:CardView, backdrop:RaceId|'tavern') {
  const {person:p,card,self,online,friend} = view
  const avatar = storedAppearance(p.avatar)
  const name = self && !online ? view.localName : p.name
  const connected = online && p.online
  const presence = p.simulated ? '模拟 · '+(avatar?.title ?? '酒客') : !online ? '本机' : !connected ? '离线'
    : p.line===null ? '在线' : `在线 · ${p.line} 号酒馆`
  const signature = card?.signature
  const status = p.simulated ? 'regular' : connected ? 'online' : 'offline'
  const level = card ? `<strong title="${p.simulated?'模拟酒客等级':'每完成 10 场有效真人对战升 1 级'}">Lv. ${esc(String(card.level))}</strong>` : ''
  const id = !p.simulated && p.id!=='local'
    ? `<span class="tv-card-id" title="酒馆 ID　${esc(p.id)}">#${esc(p.id.slice(-6))}</span>` : ''
  const photo = avatar
    ? `<img data-face="${avatar.id}" src="${esc(wc3TavernPortraits[avatar.id] ?? avatar.art)}"
         alt="${esc(avatar.title)}" title="${esc(avatar.title)}" draggable="false">`
    : `<span>${esc([...name][0] ?? '客')}</span>`
  return `<div class="tv-card-identity">
    <div class="tv-card-art" data-race="${backdrop}" aria-hidden="true"></div>
    <div class="tv-card-photo v19-plaque-frame">${photo}</div>
    <div class="tv-card-copy">
      <div class="tv-card-name${[...name].length>8?' long':''}"><bdi title="${esc(name)}">${esc(name)}</bdi>${level}</div>
      <div class="tv-card-presence" data-state="${status}">${esc(presence)}${friend?' · 好友':''}${id}</div>
      ${signature ? `<div class="tv-card-signature" dir="auto">${esc(signature)}</div>` : ''}
    </div>
  </div>`
}

function editor({person,online,localName,card}:CardView) {
  return `<div class="tv-card-editor">
    <label for="tv-social-name">${online?'昵称':'本机昵称'}</label>
    <input id="tv-social-name" type="text" maxlength="18" autocomplete="off" value="${esc(localName)}">
    ${online ? `<label for="tv-card-signature">签名</label>
      <input id="tv-card-signature" type="text" maxlength="32" autocomplete="off"
        placeholder="写一句自我介绍（最多 32 字）" value="${esc(card?.signature ?? '')}">
      <span class="tv-social-id">酒馆 ID　${esc(person.id)}</span>` : ''}
  </div>`
}

function record(card:TavernCard, size:number) {
  const mostPlayed = card.modes.filter(m=>sizes.includes(m.teamSize)).sort((a,b)=>b.games-a.games)[0]
  const selected = sizes.includes(size) ? size : mostPlayed?.teamSize ?? 1
  const mode = card.modes.find(m=>m.teamSize===selected)
  const games = mode?.games ?? 0
  const winRate = mode && games ? (100*mode.wins/games).toFixed(1)+'%' : '—'
  const metric = (value:number|string,label:string) =>
    `<div><dt>${label}</dt><dd class="${String(value).length>6?'long':''}">${esc(String(value))}</dd></div>`
  return `<div class="tv-card-section">
    <div class="tv-card-title">
      <h4>${card.simulated?'模拟战绩':'经典对战'}</h4>
      <div class="tv-card-modes" role="group" aria-label="对战人数">
        ${sizes.map(n=>`<button type="button" data-social="card-mode" data-value="${n}"
          aria-pressed="${n===selected}">${n}V${n}</button>`).join('')}
      </div>
    </div>
    <dl class="tv-card-stats" aria-live="polite" aria-label="${selected}V${selected} 战绩">
      ${metric(games,'总场次')}${metric(winRate,'胜率')}${metric(mode && games ? mode.streak : '—','当前连胜')}
    </dl>
  </div>`
}

function raceHistory(races:TavernCard['races']) {
  const total = races.reduce((sum,r)=>sum+r.games,0)
  if (!total) return quiet('常用种族','只统计服务器能确认结果的纯真人对战。战绩按模式分别计算，常用种族合并所有模式。')
  const top = races.slice(0,3)
  const rest = total - top.reduce((sum,r)=>sum+r.games,0)
  const percentage = (n:number) => n*100<total ? '&lt;1%' : n<total && Math.round(n*100/total)===100 ? '&gt;99%' : Math.round(n*100/total)+'%'
  const remaining = races.slice(3).map(r=>raceTitle(r.race)+' '+r.games+' 场').join(' · ')
  // Use raw counts for the bar. Labels are rounded only for display.
  const segments = top.map(r=>r.games)
  if (rest) segments.push(rest)
  return `<div class="tv-card-section">
    <div class="tv-card-title"><h4>常用种族<small>全部模式</small></h4>
      ${rest ? `<span class="tv-card-rest" title="${esc(remaining)}">其他 ${percentage(rest)}</span>` : ''}
    </div>
    <div class="tv-card-races">
      ${top.map(r=>`<div title="${raceTitle(r.race)} · ${r.games} 场">${crest(r.race)}
        <span>${raceTitle(r.race)}<strong>${percentage(r.games)}</strong></span></div>`).join('')}
    </div>
    <div class="tv-card-bar" aria-hidden="true">${segments.map(n=>`<i style="flex:${n}"></i>`).join('')}</div>
  </div>`
}

function rivalry({games,wins,together}:TavernCard['rivalry']) {
  const count = (n:number)=>`<strong>${esc(String(n))}</strong>`
  const history = games ? `你们交手 ${count(games)} 次，你赢了 ${count(wins)} 次`
    : together ? `你们并肩作战 ${count(together)} 次` : '你们还没有交手过'
  return `<div class="tv-card-rivalry"><span>${history}</span></div>`
}

function quiet(title:string,message:string) {
  return `<div class="tv-card-section">
    <div class="tv-card-title"><h4>${title}</h4></div>
    <div class="tv-card-quiet" role="status">
      <div aria-hidden="true">${(Object.keys(raceCrests) as RaceId[]).map(crest).join('')}</div>
      <span>${message}</span>
    </div>
  </div>`
}

export function renderTavernCard(view:CardView):string {
  const {person:p,card,self,online,size,actions,editing} = view
  const races = card?.races.filter(r=>Number.isSafeInteger(r.games) && r.games>0 && Object.hasOwn(raceCrests,r.race))
    .sort((a,b)=>b.games-a.games) ?? []
  const backdrop = races[0]?.race
  let body:string
  if (self && editing) body = editor(view)
  else if (p.simulated && !card) body = quiet('模拟酒客','暂时没有这位常客的资料。')
  else if (!card) {
    body = quiet('经典对战',!online ? '连接酒馆后可查看在线战绩。' :
      view.failed ? '暂未读取到战绩，请重试。' : '正在读取战绩…')
  } else {
    const total=card.modes.reduce((sum,m)=>sum+m.games,0)
    const history=p.simulated
      ? `<div class="tv-card-rivalry"><span>模拟常客 · 累计 <strong>${esc(String(total))}</strong> 场模拟对战</span></div>`
      : self ? '' : rivalry(card.rivalry)
    body = record(card,size)+raceHistory(races)+history
  }
  return `<div class="tv-card">${identity(view,backdrop ?? 'tavern')}${body}
    ${actions ? `<div class="tv-card-actions">${actions}</div>` : ''}</div>`
}
