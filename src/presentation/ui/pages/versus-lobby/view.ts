import {wc3ModelPacks} from '../../../models/wc3/assets.ts'
import {renderTopBar} from '../../shared/top-bar.ts'
import type {UIPageContext} from '../../types.ts'
import {RACES, RACE_TITLE, ROSTER_HINT, ROSTER_TITLE} from './lineup.ts'
import {applyTavernArt, factionSeal} from './tavern-art.ts'
export {raceCrests as badges} from '../../shared/race-crests.ts'
import {ruleMarkup} from './rule-switch.ts'

export const hasWcAssets = Boolean(wc3ModelPacks.wc3_hpea)
export const availableRaces = RACES.filter(id => hasWcAssets || !id.startsWith('wc_'))

// Only the seat editor groups the two games. Keep DOM and tab order identical.
const seatOrder = [
  ...availableRaces.filter(id => id.startsWith('wc_')),
  ...availableRaces.filter(id => !id.startsWith('wc_')),
]
export function seatRaceChoices(includeRandom:boolean) {
  const choices:Partial<Record<keyof typeof RACE_TITLE,string>> = {}
  for(const id of seatOrder) choices[id]=RACE_TITLE[id]
  if(includeRandom) choices.random=RACE_TITLE.random
  return choices
}

function tool(cmd:string,title:string,path:string) {
  return `<button type="button" class="vs-tool v19-btn" data-vs="${cmd}" title="${title}" aria-label="${title}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>
  </button>`
}

const crossedSwords=`<svg viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
  <path d="M2 2 10 4 30 25 25 30 4 10ZM20 31l11-11 2 2-3 5 6 5 2-1 2 3-6 6-3-2 1-2-5-6-5 3Z"/>
  <path transform="translate(40 0) scale(-1 1)" d="M2 2 10 4 19 14 14 19 4 10ZM21 26 26 21 30 25 25 30ZM20 31l11-11 2 2-3 5 6 5 2-1 2 3-6 6-3-2 1-2-5-6-5 3Z"/>
</svg>`

export function renderVersusLobbyView(ctx:UIPageContext):string {
  return `${renderTopBar(ctx)}
    <main class="vs-hall shell-stage-versus">
      <div class="vs-shadow"></div>
      <section class="versus-hero-viewport" aria-label="阵营整备场景，拖动可旋转查看">
        <div class="vs-stage-note" role="status">正在载入整备场景…</div>
        <nav class="vs-race-switch vs-identity" aria-label="切换出战阵营">
          <button type="button" data-vs="race-prev" aria-keyshortcuts="ArrowLeft" aria-label="上一个阵营">
            <svg aria-hidden="true" viewBox="0 0 24 32"><path d="M21 2H14L1 16l13 14h7L9 16Z"/></svg>
          </button>
          <h2 aria-live="polite" aria-atomic="true"></h2>
          <button type="button" data-vs="race-next" aria-keyshortcuts="ArrowRight" aria-label="下一个阵营">
            <svg aria-hidden="true" viewBox="0 0 24 32"><path d="M3 2h7l13 14-13 14H3l12-14Z"/></svg>
          </button>
        </nav>
        <div class="vs-unit-dock">
          <div class="vs-personal-roster" role="group" aria-label="我的人族编制" hidden>
            ${(['sc2','custom'] as const).map(id=>`<button type="button" data-lobby-roster="${id}" aria-label="${ROSTER_TITLE[id]}" title="${ROSTER_HINT[id]}" aria-pressed="false">
              ${ROSTER_TITLE[id]}
            </button>`).join('')}
          </div>
          <nav class="vs-crests" aria-label="选择出战阵营"></nav>
        </div>
      </section>
      <div class="vs-instruments">
        <section class="vs-map vs-frame v19-plate-box" aria-label="战场地图与雷达"></section>
        <section class="vs-roster vs-frame v19-plate-box" aria-label="对战信息">
          <div class="vs-top-controls">
            <div class="vs-room-title">
              <button type="button" class="vs-mode-label" data-desk="settings" title="房间名称、密码与同步方式">对战信息</button>
              <span data-room-code hidden></span>
            </div>
            ${hasWcAssets?ruleMarkup:''}
          </div>
          <div class="vs-offline-body">
            <div class="vs-table-actions">
              <button type="button" data-desk="recruit" aria-pressed="false">
                <svg class="vs-action-icon" viewBox="0 0 24 21" aria-hidden="true"><path d="M12 1a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM5 20v-2a7 7 0 0 1 14 0v2ZM5 4a3 3 0 1 0 0 6q2 0 2-1A7 7 0 0 1 6 4Zm14 0a3 3 0 1 1 0 6q-2 0-2-1a7 7 0 0 0 1-5ZM0 19v-2a5 5 0 0 1 6-5q-3 3-3 7Zm24 0v-2a5 5 0 0 0-6-5q3 3 3 7Z"/></svg>
                <span>公开招募</span>
              </button>
              <button type="button" data-desk="link">
                <svg class="vs-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="m8 10-4 4a4 4 0 0 0 6 6l4-4M10 8l4-4a4 4 0 0 1 6 6l-4 4m-7 1 6-6"/></svg>
                <span>邀请链接</span>
              </button>
              <button type="button" data-desk="chat" hidden>聊天</button>
              <button type="button" data-desk="leave" hidden>离桌</button>
              <span data-desk-info>仅限邀请</span>
            </div>
            <div class="vs-teams"></div>
            <footer class="vs-bottom">
              <div class="vs-summary">
                <span data-vs-status role="status"></span>
                <button type="button" data-vs-batch class="vs-key v19-btn" title="填补空位、调整或移除电脑">批量设置</button>
              </div>
              <button type="button" class="versus-start-trigger v19-btn amber" data-lobby-cmd="launch-match">
                <span class="vs-inscription">${crossedSwords}<b>开始游戏</b></span>
              </button>
            </footer>
          </div>
        </section>
      </div>
      <div class="vs-photo-tip" hidden></div>
    </main>`
}

export function addRoomTools(room:HTMLElement) {
  applyTavernArt(room)
  // The shared shell still handles every data-ui-nav and data-ui-cmd action.
  room.querySelector('.shell-home-emblem')?.remove()
  const status=room.querySelector<HTMLElement>('.shell-rail-spacer')!
  status.removeAttribute('aria-hidden')
  status.innerHTML='<div class="vs-lobby-notice" role="status" hidden></div>'
  const controls=room.querySelector<HTMLElement>('.shell-tools')!
  controls.querySelector<HTMLElement>('.shell-settings-trigger')!.textContent='设置'
  controls.insertAdjacentHTML('afterbegin',`
    ${tool('classic','双单位机库 · 拖动旋转，Esc 返回','M2 20V8l10-5 10 5v12H2ZM6 20V10h12v10M12 10v10')}
    ${tool('cinema','纯画面 (H)','M1 12Q12 -2 23 12Q12 26 1 12Z M15.5 12A3.5 3.5 0 1 0 8.5 12A3.5 3.5 0 0 0 15.5 12Z')}
    ${tool('mute','声音 (M)','M2 9H6L12 4V20L6 15H2Z M15 8Q20 12 15 16M18 5Q26 12 18 19')}
    ${tool('fullscreen','全屏 (F)','M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15')}`)
  controls.querySelector<HTMLElement>('[data-vs="mute"]')!.dataset.uiCmd='toggle-mute'
  controls.insertAdjacentHTML('beforeend',`
    <button type="button" class="vs-back vs-key v19-btn" data-ui-nav="main-menu" title="回到酒馆查看桌面投影">
      <svg viewBox="0 0 26 22" aria-hidden="true"><path d="M11 2 1 10l10 9v-5c6-1 10 0 14 6-1-10-5-13-14-13Z"/></svg>返回酒馆
    </button>`)
  const tray=room.querySelector<HTMLElement>('.vs-crests')!
  for(const [i,race] of availableRaces.entries()){
    const button=document.createElement('button')
    button.type='button'
    button.className='vs-crest'
    button.dataset.vsRace=race
    button.setAttribute('aria-label',RACE_TITLE[race])
    button.setAttribute('aria-keyshortcuts',String(i+1))
    button.append(factionSeal(race))
    tray.append(button)
  }
}

export function syncControls(root:HTMLElement,ctx:UIPageContext) {
  const {playerRace:race,rosterMode,settingsOpen,hotkeyPreset,busy}=ctx.state
  const find=(selector:string)=>root.querySelector<HTMLElement>(selector)!
  find('.vs-identity h2').textContent=RACE_TITLE[race]
  find('.versus-hero-viewport').dataset.faction=race
  find('.vs-personal-roster').hidden=race!=='terran'
  root.querySelectorAll<HTMLButtonElement>('[data-lobby-roster]').forEach(b=>{
    b.setAttribute('aria-pressed',String(b.dataset.lobbyRoster===rosterMode))
  })
  root.querySelectorAll<HTMLButtonElement>('[data-vs-race]').forEach(b=>{
    b.setAttribute('aria-pressed',String(b.dataset.vsRace===race))
  })
  const index=availableRaces.indexOf(race)
  for(const [action,delta,arrow] of [['prev',-1,'←'],['next',1,'→']] as const){
    const target=availableRaces[(index+delta+availableRaces.length)%availableRaces.length]
    const key=find('[data-vs="race-'+action+'"]')
    key.title=arrow+' '+RACE_TITLE[target]+' · 数字键 '+(availableRaces.indexOf(target)+1)
    key.setAttribute('aria-label','切换至'+RACE_TITLE[target])
  }
  find('.vs-race-switch').inert=busy
  const settings=find('.shell-settings-trigger')
  settings.setAttribute('aria-expanded',String(settingsOpen))
  settings.classList.toggle('amber',settingsOpen)
  settings.title='打开游戏设置 · '+(hotkeyPreset==='standard'?'星际标准':'左手分区')
  const sound=find('[data-vs="mute"]')
  sound.setAttribute('aria-pressed',String(!ctx.services.isMuted()))
  sound.title=ctx.services.isMuted()?'开启声音 (M)':'关闭声音 (M)'
  find('.vs-instruments').inert=busy
  find('.vs-unit-dock').inert=busy
}
