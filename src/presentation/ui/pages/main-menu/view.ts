import {glyph} from '../../../hud/glyphs.ts'
// PLACEHOLDER_SC2: Main Menu official SC2 crest & painted mode shortcut card artwork
import {sc2UiArt} from '../../../sc2/ui-art.ts'
import {lockSvg, renderTopBar} from '../../shared/top-bar.ts'
import type {MainMenuWeather, UIPageContext} from '../../types.ts'

const weatherLabels: Record<MainMenuWeather, string> = {
  clear: '晴天',
  rain: '雷雨',
  snow: '降雪',
  wind: '阵风',
  sand: '沙尘',
}

export function renderMainMenuView(ctx: UIPageContext): string {
  const sceneTools = `
    <button type="button" class="shell-util" data-menu-cmd="cycle-weather" title="切换主菜单两军对垒场景五种原版天气">
      <span>天气：${weatherLabels[ctx.state.mainMenuWeather]}</span>
    </button>
    <button type="button" class="shell-util" data-menu-cmd="toggle-camera" title="切换主菜单两军对垒镜头景别">
      <span>机位：${ctx.state.mainMenuCloseup ? '交火近景' : '全景 1×'}</span>
    </button>`

  return `${renderTopBar(ctx, sceneTools)}
  <main class="shell-stage-home">
    <aside class="home-dock">
      <div class="home-spotlight sc2-frame-box">
        <img class="home-sc2-logo" src="${sc2UiArt.sc2_logo}" alt="StarCraft II">
        <div class="home-title-row">
          <span class="shell-kicker">TERRAN DOMINION · 20 HZ DETERMINISTIC</span>
          <h1>断层前线</h1>
        </div>
        <p>《星际争霸 II》人类全套科技树与自研英雄兵种实时三维对抗。采集晶矿与高能瓦斯，调度兵营、重工厂与星港舰队摧毁敌方基地。</p>
        <div class="home-cta-row">
          <button type="button" class="sc2-play-btn" data-ui-nav="versus">
            ${glyph('advance')}<span><b>进入对战</b><small>选族、兵种版本与地图大厅</small></span>
          </button>
          <button type="button" class="sc2-quick-btn" data-action="start">
            ${glyph('start')}<span><b>快速开战</b><small>星际 II 人族直开</small></span>
          </button>
        </div>
      </div>

      <section class="home-tiles" aria-label="模式快捷入口">
        <button type="button" class="home-tile" data-ui-nav="campaign">
          <img class="home-tile-art" src="${sc2UiArt.home_art_campaign}" alt="">
          <span class="home-tile-scrim" aria-hidden="true"></span>
          <span class="tile-tag locked">${lockSvg}剧情暂未开放</span>
          <div class="home-tile-copy">
            <b>战役 · 科普卢三部曲</b>
            <small>自由之翼 · 虫群之心 · 虚空之遗</small>
          </div>
        </button>
        <button type="button" class="home-tile active-tile" data-ui-nav="versus">
          <img class="home-tile-art" src="${sc2UiArt.race_art_terran}" alt="">
          <span class="home-tile-scrim" aria-hidden="true"></span>
          <span class="tile-tag live">人族全科技已开放</span>
          <div class="home-tile-copy">
            <b>对战 · 兵种切换与地图</b>
            <small>23 种人族单位 · 自研/原版切换 · 中英配音</small>
          </div>
        </button>
      </section>
    </aside>

    <section class="home-stage-viewport" aria-label="实时 3D 原版半岛两军对垒舞台">
      <div class="home-scene-caption sc2-pill-box" aria-hidden="true">
        <span>断层前线原版演练场景　·　07 指挥中枢 ＆ 铁卫机甲 ＆ 火蝠 07　VS　活性菌毯 ＆ 冕镰虫群</span>
      </div>
    </section>
  </main>`
}
