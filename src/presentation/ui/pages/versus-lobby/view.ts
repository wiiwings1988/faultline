import {renderTopBar} from '../../shared/top-bar.ts'
import {v19UiArt} from '../../shared/v19-art.ts'
import type {UIPageContext} from '../../types.ts'
import {RACES, RACE_TITLE} from './lineup.ts'

const badges = {terran:v19UiArt.crestTerran,zerg:v19UiArt.crestZerg,protoss:v19UiArt.crestProtoss}
const units = {terran:'火蝠',zerg:'刺蛇',protoss:'高阶圣堂武士'}
const places = {terran:'战舰整备舱',zerg:'母巢孵化室',protoss:'星舰圣殿'}

function tool(cmd:string,title:string,path:string) {
  return `<button type="button" class="v19-btn vs-tool" data-vs="${cmd}" title="${title}" aria-label="${title}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>
  </button>`
}

export function renderVersusLobbyView(ctx:UIPageContext):string {
  return `${renderTopBar(ctx)}
    <main class="vs-hall shell-stage-versus">
      <div class="vs-shadow"></div>
      <section class="versus-hero-viewport" aria-label="三族整备场景，拖动可旋转单位">
        <div class="vs-identity"><small></small><h2></h2><span></span></div>
        <div class="vs-stage-note" role="status">正在载入整备场景…</div>
        <div class="vs-unit-dock">
          <div class="vs-unit-options">
            <button type="button" class="v19-btn" data-lobby-cmd="cycle-roster"></button>
            <button type="button" class="v19-btn" data-lobby-cmd="cycle-lang" title="切换单位中英文语音"></button>
          </div>
          <nav class="vs-factions v19-plate-box" aria-label="出战种族">
            ${RACES.map(id=>`<button type="button" class="versus-plaque" data-lobby-race="${id}" title="${RACE_TITLE[id]} · ${units[id]}">
              <img src="${badges[id]}" alt="" draggable="false"><b>${RACE_TITLE[id]}</b>
            </button>`).join('')}
          </nav>
        </div>
      </section>
      <div class="vs-instruments">
        <section class="vs-map v19-plate-box" aria-label="战场地图与雷达"></section>
        <section class="vs-roster v19-boiler-box" aria-label="对战席位">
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
    ${tool('replay','重播入场 (R)','M3 4V10H9M3 10A9 9 0 1 1 4 16')}
    ${tool('cinema','纯画面 (H)','M1 12Q12 -2 23 12Q12 26 1 12Z M15.5 12A3.5 3.5 0 1 0 8.5 12A3.5 3.5 0 0 0 15.5 12Z')}
    ${tool('mute','声音 (M)','M2 9H6L12 4V20L6 15H2Z M15 8Q20 12 15 16M18 5Q26 12 18 19')}
    ${tool('fullscreen','全屏 (F)','M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15')}`)
  controls.querySelector<HTMLElement>('[data-vs="mute"]')!.dataset.uiCmd='toggle-mute'
}

export function syncControls(root:HTMLElement,ctx:UIPageContext) {
  const {playerRace:race,scenario,rosterMode,voiceLang,settingsOpen,hotkeyPreset,busy}=ctx.state
  const find=(selector:string)=>root.querySelector<HTMLElement>(selector)!
  find('.vs-identity small').textContent=places[race]
  find('.vs-identity h2').textContent=RACE_TITLE[race]
  find('.vs-identity span').textContent=units[race]
  root.querySelectorAll<HTMLButtonElement>('[data-lobby-race]').forEach(b=>{
    const selected=b.dataset.lobbyRace===race
    b.classList.toggle('active',selected)
    b.setAttribute('aria-pressed',String(selected))
  })
  const roster=root.querySelector<HTMLButtonElement>('[data-lobby-cmd="cycle-roster"]')!
  roster.disabled=race!=='terran'
  roster.textContent=race!=='terran'?RACE_TITLE[race]+'全科技':scenario==='training'?'训练编制':rosterMode==='sc2'?'原版兵种':'自研兵种'
  roster.title=roster.disabled?'本种族使用完整科技树':'切换自研兵种、原版兵种和训练编制'
  find('[data-lobby-cmd="cycle-lang"]').textContent=voiceLang==='en'?'英文原声':'中文配音'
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
