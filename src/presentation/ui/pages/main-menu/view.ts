import {glyph} from '../../../hud/glyphs.ts'
import {lockSvg} from '../../shared/top-bar.ts'
import {v19MenuArt as v19UiArt} from '../../shared/v19-menu-art.ts'
import type {MainMenuWeather, UIPageContext} from '../../types.ts'

const weatherLabels: Record<MainMenuWeather, string> = {
  clear: '晴天',
  rain: '雷雨',
  snow: '降雪',
  wind: '阵风',
  sand: '沙尘',
}

const weatherBgmMeta: Record<MainMenuWeather, {readonly title: string, readonly origin: string}> = {
  clear: {title: '拓荒星穹', origin: 'Terran One'},
  rain: {title: '雷霆战云', origin: 'Wings of Liberty'},
  snow: {title: '凛冬孤军', origin: 'Terran Four'},
  wind: {title: '疾风铁骑', origin: 'Terran Three'},
  sand: {title: '荒漠游骑', origin: "Heaven's Devils"},
}

/** The original audio gate is also the tavern's first screen. */
export function renderMainMenuBootGate(weather: MainMenuWeather): string {
  const bgm = weatherBgmMeta[weather]
  return `<div class="home-boot-gate" role="button" tabindex="0" aria-label="点击任意处或按任意键接入指挥终端">
    <div class="home-boot-center">
      <img class="home-boot-logo" src="${v19UiArt.starcraftLogo}" alt="Craft Chronicles">
      <div class="home-boot-plate v19-plate-box">
        <div class="home-boot-crt v19-crt">
          <span class="boot-telemetry">气象·${weatherLabels[weather]}　／　♪ ${bgm.title}</span>
          <b class="boot-prompt">点击任意处或按任意键接入终端</b>
        </div>
      </div>
    </div>
  </div>`
}

export function renderMainMenuView(ctx: UIPageContext): string {
  const weather = ctx.state.mainMenuWeather
  const bgm = weatherBgmMeta[weather]
  const muted = ctx.services.isMuted()
  const locked = !!ctx.state.bgmLocked && !muted
  const bgmTitle = `当前配乐：《${bgm.title}》（${bgm.origin}） · 点击随机切换天气与配乐`
  const bootGate = locked ? renderMainMenuBootGate(weather) : ''

  return `<main class="shell-stage-home">
    <section class="home-stage-viewport" aria-label="实时三维半岛两军交火舞台"></section>

    <div class="home-left-stack">
      <img class="home-brand-logo" src="${v19UiArt.starcraftLogo}" alt="Craft Chronicles">

      <aside class="home-command-mount v19-boiler-box" aria-label="主菜单指令台">
        <div class="v19-hazard-collar">
          <button type="button" class="home-hero-btn tone-amber" data-ui-nav="versus">
            <span class="hero-btn-art" aria-hidden="true">
              <img src="${v19UiArt.menuCardVersus}" alt="">
            </span>
            <span class="hero-btn-copy">
              <b>单机对战</b>
              <small>选择阵营与地图 · 离线对抗电脑</small>
            </span>
          </button>
        </div>

        <button type="button" class="home-hero-btn tone-net" data-ui-nav="multiplayer">
          <span class="hero-btn-art" aria-hidden="true">
            <img src="${v19UiArt.menuCardVersus}" alt="">
          </span>
          <span class="hero-btn-copy">
            <b>联机对战</b>
            <small>1V1–4V4 大厅 · 邀请直连 · 权威同步</small>
          </span>
        </button>

        <button type="button" class="home-hero-btn tone-steel" data-action="start">
          <span class="hero-btn-art" aria-hidden="true">
            <img src="${v19UiArt.menuCardQuick}" alt="">
          </span>
          <span class="hero-btn-copy">
            <b>快速训练</b>
            <small>默认无电脑 AI · GM 面板可指派对手</small>
          </span>
        </button>

        <button type="button" class="home-hero-btn tone-bronze" data-ui-nav="campaign" aria-label="战役模式 · 星际争霸 II 三部曲">
          <span class="hero-btn-art" aria-hidden="true">
            <img src="${v19UiArt.menuCardCampaign}" alt="">
          </span>
          <span class="hero-btn-copy">
            <b>战役模式</b>
            <small>自由之翼 · 解放日已可出击</small>
          </span>
        </button>

        <button type="button" class="home-hero-btn tone-crt" data-action="frontier" title="边境防线 · 首轮殖民生产经营玩法原型">
          <span class="hero-btn-art" aria-hidden="true">
            <img src="${v19UiArt.menuCardManual}" alt="">
          </span>
          <span class="hero-btn-copy">
            <b>边境防线</b>
            <small>殖民生产经营 · 拓荒防线原型</small>
          </span>
        </button>

        <div class="home-tactical-divider" aria-hidden="true"></div>

        <div class="home-tactical-grid" role="group" aria-label="主界面设置、环境与音频控制">
          <button type="button" class="home-tactical-btn home-settings-btn v19-btn${ctx.state.settingsOpen ? ' active amber' : ''}" data-ui-cmd="toggle-settings" aria-expanded="${ctx.state.settingsOpen}" title="打开游戏设置：切换左手分区 (A) 与星际 II 标准 (B) 两套快捷键">
            <span>⚙ 游戏设置 · <b>${ctx.state.hotkeyPreset === 'standard' ? '星际 II 标准 (B)' : '左手分区 (A)'}</b></span>
          </button>
          <button type="button" class="home-tactical-btn v19-crt" data-menu-cmd="cycle-weather" title="按序切换主界面天气与对应配乐">
            <span>气象 · <b>${weatherLabels[weather]}</b></span>
          </button>
          <button type="button" class="home-tactical-btn v19-crt" data-menu-cmd="random-weather" title="${bgmTitle}">
            <span>♪ <b>${bgm.title}</b></span>
          </button>
          <button type="button" class="home-tactical-btn v19-btn" data-menu-cmd="toggle-camera" title="切换主界面三维战场机位">
            <span>镜头 · <b>${ctx.state.mainMenuCloseup ? '近景' : '1×全景'}</b></span>
          </button>
          <button type="button" class="home-tactical-btn v19-btn${muted ? '' : ' active'}" data-ui-cmd="toggle-mute" aria-label="音效开关" title="${muted ? '点击取消静音' : '点击静音'}">
            ${glyph(muted ? 'mute' : 'sound')}
            <span><b>${muted ? '已静音' : '音效开'}</b></span>
          </button>
        </div>
      </aside>
    </div>
  </main>${bootGate}`
}
