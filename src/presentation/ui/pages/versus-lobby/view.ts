import {wc3Icons,wc3ModelPacks} from '../../../models/wc3/assets.ts'
import {renderTopBar} from '../../shared/top-bar.ts'
import {v19UiArt} from '../../shared/v19-art.ts'
import type {UIPageContext} from '../../types.ts'
import {RACES, RACE_TITLE, ROSTER_HINT, ROSTER_TITLE} from './lineup.ts'

export const hasWcAssets = Boolean(wc3ModelPacks.wc3_hpea)
export const availableRaces = RACES.filter(id => hasWcAssets || !id.startsWith('wc_'))
export const badges = {
  wc_human:wc3Icons.Hpal, wc_orc:wc3Icons.Obla, wc_undead:wc3Icons.Udea, wc_nightelf:wc3Icons.Edem,
  terran:v19UiArt.crestTerran, zerg:v19UiArt.crestZerg, protoss:v19UiArt.crestProtoss,
}
const units = {
  wc_human:'圣骑士', wc_orc:'剑圣', wc_undead:'死亡骑士', wc_nightelf:'恶魔猎手',
  terran:'火蝠', zerg:'刺蛇', protoss:'狂热者',
}
const places = {
  wc_human:'联盟整备', wc_orc:'部落整备', wc_undead:'亡灵整备', wc_nightelf:'暗夜整备',
  terran:'战舰整备舱', zerg:'母巢孵化室', protoss:'星舰圣殿',
}

function tool(cmd:string,title:string,path:string) {
  return `<button type="button" class="v19-btn vs-tool" data-vs="${cmd}" title="${title}" aria-label="${title}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>
  </button>`
}

export function renderVersusLobbyView(ctx:UIPageContext):string {
  const launch = ctx.state.tavernLaunch ?? 'solo'
  const mode = {solo:'单机对战', room:'创建房间', match:'自动匹配'}[launch]
  return `${renderTopBar(ctx)}
    <main class="vs-hall shell-stage-versus">
      <div class="vs-shadow"></div>
      <section class="versus-hero-viewport" aria-label="阵营整备场景，拖动可旋转单位">
        <div class="vs-identity" aria-live="polite" aria-atomic="true"><small></small><h2></h2><span></span></div>
        <div class="vs-stage-note" role="status">正在载入整备场景…</div>
        <nav class="vs-race-switch" aria-label="切换出战阵营">
          <button type="button" class="v19-btn" data-vs="race-prev" aria-keyshortcuts="ArrowLeft" aria-label="上一个阵营">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M16 4 8 12 16 20"/></svg>
          </button>
          <button type="button" class="v19-btn" data-vs="race-next" aria-keyshortcuts="ArrowRight" aria-label="下一个阵营">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M8 4 16 12 8 20"/></svg>
          </button>
        </nav>
        <div class="vs-unit-dock">
          <div class="vs-personal-roster" role="group" aria-label="我的人族编制" hidden>
            ${(['sc2','custom'] as const).map(id=>`<button type="button" class="v19-btn" data-lobby-roster="${id}" aria-label="${ROSTER_TITLE[id]}" title="${ROSTER_HINT[id]}" aria-pressed="false">
              <b>${ROSTER_TITLE[id]}</b><small>${ROSTER_HINT[id]}</small>
            </button>`).join('')}
          </div>
        </div>
      </section>
      <div class="vs-instruments">
        <section class="vs-map v19-plate-box" aria-label="战场地图与雷达"></section>
        <section class="vs-roster v19-boiler-box" aria-label="对战席位">
          <div class="vs-top-controls">
            <nav class="vs-net-tabs" aria-label="对战模式">
            <span class="vs-mode-label">${mode}</span>
            <button type="button" class="v19-btn" data-ui-nav="multiplayer" title="前往独立多人联机大厅（1V1–4V4 房间浏览与整备室）">联机大厅 ↗</button>
            </nav>
          <label class="vs-rules" ${hasWcAssets && launch !== 'match' ? '' : 'hidden'}>规则
            <select data-match-rules aria-label="对战规则">
              <option value="">训练开局 · 星际三族</option>
              <option value="starcraft">星际 · 200 人口 · 无英雄</option>
              <option value="warcraft">魔兽 · 100 人口 · 英雄与维护费</option>
            </select>
          </label>
          ${launch==='match'?'<div class="vs-match-info">匹配采用星际规则，系统分队和选图。等候 20 秒后可补电脑。</div>':''}
          </div>
          <div class="vs-offline-body">
            <nav class="vs-modes" aria-label="对战人数"></nav>
            <div class="vs-teams"></div>
            <footer class="vs-bottom">
              <div class="vs-summary">
                <span data-vs-status role="status"></span>
                <button type="button" data-vs-batch class="v19-btn" title="填补空位、调整或移除电脑">批量设置</button>
              </div>
              <div class="vs-ignition">
                <button type="button" data-vs="preview" class="v19-btn">出战预演</button>
                <div class="v19-hazard-collar"><button type="button" class="versus-start-trigger v19-btn amber" data-lobby-cmd="launch-match">开始游戏</button></div>
              </div>
            </footer>
          </div>
        </section>
      </div>
      <div class="vs-lobby-notice v19-crt" role="status" hidden></div>
      <div class="vs-photo-tip" hidden></div>
    </main>
    <dialog class="vs-plan" aria-label="出战预演">
      <div class="vs-deployment v19-boiler-box">
        <h2></h2>
        <div class="vs-sides">
          <section class="vs-ally"><h3>我方</h3><div data-team="0"></div></section>
          <div class="vs-plan-radar v19-radar-box"><canvas aria-label="预排出生点"></canvas></div>
          <section class="vs-enemy"><h3>敌方</h3><div data-team="1"></div></section>
        </div>
        <button type="button" class="v19-btn amber" data-vs="return">返回整备</button>
      </div>
    </dialog>`
}

export function addRoomTools(room:HTMLElement) {
  const controls=room.querySelector<HTMLElement>('.shell-tools')!
  controls.insertAdjacentHTML('afterbegin',`
    <button type="button" class="v19-btn vs-classic" data-vs="classic" title="查看原版双单位机库，拖动旋转，Esc 返回">双单位机库</button>
    ${tool('cinema','纯画面 (H)','M1 12Q12 -2 23 12Q12 26 1 12Z M15.5 12A3.5 3.5 0 1 0 8.5 12A3.5 3.5 0 0 0 15.5 12Z')}
    ${tool('mute','声音 (M)','M2 9H6L12 4V20L6 15H2Z M15 8Q20 12 15 16M18 5Q26 12 18 19')}
    ${tool('fullscreen','全屏 (F)','M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15')}`)
  controls.querySelector<HTMLElement>('[data-vs="mute"]')!.dataset.uiCmd='toggle-mute'
}

export function syncControls(root:HTMLElement,ctx:UIPageContext) {
  const {playerRace:race,rosterMode,settingsOpen,hotkeyPreset,busy}=ctx.state
  const find=(selector:string)=>root.querySelector<HTMLElement>(selector)!
  find('.vs-identity small').textContent=places[race]
  find('.vs-identity h2').textContent=RACE_TITLE[race]
  find('.vs-identity span').textContent=race==='terran'?units[race]+' · '+ROSTER_TITLE[rosterMode]:units[race]
  find('.vs-personal-roster').hidden=race!=='terran'
  root.querySelectorAll<HTMLButtonElement>('[data-lobby-roster]').forEach(b=>{
    const selected=b.dataset.lobbyRoster===rosterMode
    b.classList.toggle('amber',selected)
    b.setAttribute('aria-pressed',String(selected))
  })
  const index=availableRaces.indexOf(race)
  for(const [action,delta,arrow] of [['prev',-1,'←'],['next',1,'→']] as const){
    const target=availableRaces[(index+delta+availableRaces.length)%availableRaces.length]
    const key=find('[data-vs="race-'+action+'"]')
    key.title=arrow+' '+RACE_TITLE[target]+' · 数字键 '+(RACES.indexOf(target)+1)
    key.setAttribute('aria-label','切换至'+RACE_TITLE[target])
  }
  find('.vs-race-switch').inert=busy
  const settings=find('.shell-settings-trigger')
  settings.setAttribute('aria-expanded',String(settingsOpen))
  settings.classList.toggle('amber',settingsOpen)
  find('.shell-settings-trigger b').textContent=hotkeyPreset==='standard'?'星际标准':'左手分区'
  const sound=find('[data-vs="mute"]')
  sound.setAttribute('aria-pressed',String(!ctx.services.isMuted()))
  sound.title=ctx.services.isMuted()?'开启声音 (M)':'关闭声音 (M)'
  find('.vs-instruments').inert=busy
  find('.vs-unit-dock').inert=busy
}
