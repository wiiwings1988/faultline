import {v19UiArt} from '../../shared/v19-art.ts'

/** The shell routes home, versus, settings and master sound via its normal delegates. */
export function renderCampaignView(): string {
  return `<div class="campaign-screen">
  <header class="shell-header">
    <button type="button" class="brand shell-home-emblem" data-ui-nav="main-menu" title="Craft Chronicles · 返回酒馆" aria-label="返回主页"><img class="top-brand-logo" src="${v19UiArt.starcraftLogo}" alt="Craft Chronicles"></button>
    <nav class="shell-nav" aria-label="主导航">
      <button type="button" class="shell-tab v19-btn" data-ui-nav="main-menu" aria-current="false"><b>主页</b></button>
      <button type="button" class="shell-tab v19-btn active amber" id="campaign-nav-tab" data-ui-nav="campaign" aria-current="page"><b>战役</b></button>
      <button type="button" class="shell-tab v19-btn" data-ui-nav="versus" aria-current="false"><b>对战</b></button>
    </nav>
    <div class="shell-rail-spacer"></div>
    <aside class="shell-tools" aria-label="视听设置">
      <button class="v19-btn wallpaper-key" type="button" id="campaign-wallpaper" aria-label="收起菜单，欣赏动态壁纸" aria-pressed="false" title="纯画面 (H) · 点击画面返回">
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">
          <path d="M2 16Q16 -3 30 16Q16 35 2 16Z"/><circle cx="16" cy="16" r="5.4"/>
          <circle cx="16" cy="16" r="1.6" fill="currentColor" stroke="none"/>
        </svg><b>纯画面</b>
      </button>
      <button class="v19-btn shell-icon-key" type="button" id="campaign-sound" data-ui-cmd="toggle-mute" aria-label="游戏声音" aria-pressed="true" title="关闭音效 (M)">
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round">
          <path d="M4 12H9L16 6V26L9 20H4Z" fill="currentColor" fill-opacity=".2"/>
          <path class="on" d="M20 11Q25 16 20 21M24 7Q33 16 24 25"/>
          <path class="off" d="M21 12L29 20M29 12L21 20"/>
        </svg>
      </button>
      <button class="v19-btn shell-icon-key" type="button" id="campaign-full" aria-label="全屏" aria-pressed="false" title="全屏 (F)">
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.9">
          <path class="off" d="M5 13V6H13M19 6H27V13M27 19V26H19M13 26H5V19"/>
          <path class="on" d="M12 5V12H4M28 12H20V5M20 27V20H28M4 20H12V27"/>
        </svg>
      </button>
      <button type="button" class="v19-btn shell-icon-key" id="campaign-settings" data-ui-cmd="toggle-settings" aria-label="游戏设置" title="游戏设置" aria-expanded="false">⚙</button>
    </aside>
  </header>
  <main id="campaign-stage" aria-label="Craft Chronicles 战役选择">
    <canvas aria-hidden="true"></canvas>
    <div id="campaign-chapters" role="group" aria-label="战役舱门"></div>
    <div id="campaign-deck">
      <section id="campaign-story" class="console v19-boiler-box" aria-labelledby="campaign-title">
        <div class="identity">
          <div class="badge v19-plate-box"><img class="v19-crest-img" id="campaign-badge" alt=""></div>
          <div>
            <div class="eyebrow"><span id="campaign-race"></span><span id="campaign-faction"></span></div>
            <h1 id="campaign-title"></h1>
          </div>
        </div>
        <div class="v19-crt terminal"><span id="campaign-pitch"></span></div>
        <nav class="commands" aria-label="战役指令">
          <button class="v19-btn cycle" id="campaign-prev" title="上一战役 (←)" aria-label="上一战役" type="button"><svg viewBox="0 0 24 24"><path d="M17 4L7 12L17 20Z" fill="currentColor"/></svg></button>
          <div class="v19-hazard-collar"><button type="button" id="campaign-enter" class="v19-btn amber"><b>开始战役</b></button></div>
          <button class="v19-btn cycle" id="campaign-next" title="下一战役 (→)" aria-label="下一战役" type="button"><svg viewBox="0 0 24 24"><path d="M7 4L17 12L7 20Z" fill="currentColor"/></svg></button>
        </nav>
      </section>
      <article id="campaign-brief" class="console v19-hydraulic-box" hidden aria-labelledby="campaign-operation">
        <div class="eyebrow"><span id="campaign-page-title">星图与任务简报</span><span id="campaign-location"></span></div>
        <div id="campaign-hyperion-bar" class="camp-hyperion-bar" hidden>
          <div class="camp-hub-tabs" role="tablist" aria-label="休伯利安号舱室">
            <button type="button" class="camp-hub-tab active" data-hub-tab="bridge">星图简报</button>
            <button type="button" class="camp-hub-tab" data-hub-tab="armory">军械库</button>
            <button type="button" class="camp-hub-tab" data-hub-tab="lab">实验室</button>
            <button type="button" class="camp-hub-tab" data-hub-tab="cantina">雇佣兵</button>
          </div>
          <div class="camp-credits-pill" id="campaign-credits">信用点 0</div>
        </div>
        <h2 id="campaign-operation"></h2>
        <div id="campaign-mission-picker" class="camp-mission-picker" hidden></div>
        <div id="campaign-brief-body" class="v19-crt message">
          <p id="campaign-log"></p>
          <div class="objective"><b>主要目标</b><span id="campaign-objective"></span></div>
          <div class="objective bonus" id="campaign-bonus-row" hidden><b>奖励目标</b><span id="campaign-bonus"></span></div>
        </div>
        <div id="campaign-hub-panel" class="v19-crt camp-hub-panel" hidden></div>
        <div id="campaign-dlc-bar" class="camp-dlc-bar" hidden></div>
        <div class="camp-brief-footer">
          <div class="camp-diff-group" id="campaign-diff-group" role="group" aria-label="战役难度" hidden>
            <button type="button" class="v19-btn camp-diff-btn" data-diff="casual">休闲</button>
            <button type="button" class="v19-btn camp-diff-btn active" data-diff="normal">普通</button>
            <button type="button" class="v19-btn camp-diff-btn" data-diff="hard">困难</button>
            <button type="button" class="v19-btn camp-diff-btn" data-diff="brutal">残酷</button>
          </div>
          <div class="camp-brief-actions">
            <button type="button" id="campaign-back" class="v19-btn"><b>返回选择</b></button>
            <div class="v19-hazard-collar" id="campaign-launch-wrap" hidden>
              <button type="button" id="campaign-launch" class="v19-btn amber"><b>出击任务</b></button>
            </div>
          </div>
        </div>
      </article>
    </div>
    <div id="campaign-notice" role="status" aria-atomic="true"></div>
    <div id="campaign-boot"><span>正在载入战役</span></div>
    <div id="campaign-wall-hint" aria-hidden="true">轻点画面返回　·　左右切换</div>
  </main>
</div>`
}
