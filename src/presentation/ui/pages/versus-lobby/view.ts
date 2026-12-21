import {escapeHtml, renderTopBar} from '../../shared/top-bar.ts'
import {v19UiArt} from '../../shared/v19-art.ts'
import type {RaceId, UIPageContext} from '../../types.ts'
import {MAP_PRESETS} from './map-presets.ts'

const factionCrests: Record<RaceId, string> = {
  terran: v19UiArt.crestTerran,
  zerg: v19UiArt.crestZerg,
  protoss: v19UiArt.crestProtoss,
}

export function renderVersusLobbyView(ctx: UIPageContext): string {
  const {state} = ctx

  const activePreset = MAP_PRESETS.find(m => m.id === state.selectedMap)
  const mapTitle = state.selectedMap === 'local' && state.localMap
    ? '本地 · ' + escapeHtml(state.localMap.name.replace(/\.(scm|scx|json)$/i, ''))
    : activePreset?.name ?? '风暴矿脊'

  const mapButtons = MAP_PRESETS.map(m => {
    const selected = state.selectedMap === m.id
    return `<button type="button" class="versus-map-key v19-btn${selected ? ' active amber' : ''}" data-lobby-map="${m.id}" aria-pressed="${selected}">
      <b>${m.name}</b>
    </button>`
  }).join('')

  const localButton = state.localMap
    ? `<button type="button" class="versus-map-key v19-btn${state.selectedMap === 'local' ? ' active amber' : ''}" data-lobby-map="local" aria-pressed="${state.selectedMap === 'local'}" title="${escapeHtml(state.localMap.summary)}">
        <b>本地 · ${escapeHtml(state.localMap.name.slice(0, 10))}</b>
      </button>`
    : ''

  const rosterLabel = state.playerRace === 'zerg'
    ? '异虫全科技'
    : state.playerRace === 'protoss'
      ? '星灵全科技'
      : state.scenario === 'training'
        ? '训练编制'
        : state.rosterMode === 'sc2'
          ? '原版兵种'
          : '自研兵种'

  const rosterTitle = state.playerRace === 'terran'
    ? '点击切换人类兵种版本（自研兵种 / 星际 II 原版 / 训练编制）'
    : '当前种族使用星际 II 全科技树编制'

  const langLabel = state.voiceLang === 'en' ? '英文原声' : '中文配音'

  const aiLabel = state.aiRace === 'random'
    ? '对手: AI 随机'
    : state.aiRace === 'zerg'
      ? '对手: AI 异虫'
      : state.aiRace === 'protoss'
        ? '对手: AI 星灵'
        : '对手: AI 人类'

  const raceSquadHint: Record<RaceId, string> = {
    terran: '维京陆战机甲 · 幽灵特工',
    zerg: '进化腔刺蛇 · 重甲蟑螂',
    protoss: '亚顿狂热者 · 净化者执政官',
  }

  const racePlaque = (race: RaceId, title: string) => {
    const selected = state.playerRace === race
    return `<button type="button" class="versus-plaque v19-plaque-frame${selected ? ' active' : ''}"
      data-lobby-race="${race}" aria-pressed="${selected}">
      <div class="plaque-medallion">
        <img class="v19-crest-img" alt="" src="${factionCrests[race]}">
      </div>
      <div class="plaque-meta">
        <div class="plaque-head">
          <b>${title}</b>
          ${selected ? '<i class="plaque-led" aria-hidden="true"></i>' : ''}
        </div>
        <small class="plaque-sub">${raceSquadHint[race]}</small>
      </div>
    </button>`
  }

  const errorBanner = state.lobbyError
    ? `<div class="versus-error-crt v19-crt" role="alert">${escapeHtml(state.lobbyNotice)}</div>`
    : ''

  return `${renderTopBar(ctx)}
  <main class="shell-stage-versus">
    <section class="versus-hero-viewport" aria-label="实时三维机库高模英雄驻场舞台（可拖拽旋转）"></section>

    <aside class="versus-left-column" aria-label="出战阵营与启动控制台">
      <header class="versus-faction-plaques v19-boiler-box" role="group" aria-label="出战种族选择">
        ${racePlaque('terran', '人类')}
        ${racePlaque('zerg', '异虫')}
        ${racePlaque('protoss', '星灵')}
      </header>

      <div class="versus-launch-console v19-boiler-box" aria-label="出战配置与启动台">
        <div class="launch-switches">
          <button type="button" class="launch-switch-key v19-btn" data-lobby-cmd="cycle-roster"
            ${state.playerRace !== 'terran' ? 'disabled' : ''} title="${rosterTitle}">
            <b>${rosterLabel}</b>
          </button>
          <div class="launch-switch-pair">
            <button type="button" class="launch-switch-key v19-btn" data-lobby-cmd="cycle-lang" title="点击切换中/英单位语音">
              <b>${langLabel}</b>
            </button>
            <button type="button" class="launch-switch-key v19-btn" data-lobby-cmd="cycle-ai" title="点击切换红方电脑 AI 种族">
              <b>${aiLabel}</b>
            </button>
          </div>
        </div>

        <div class="v19-hazard-collar">
          <button type="button" class="versus-start-trigger v19-btn amber" data-lobby-cmd="launch-match" ${state.busy ? 'disabled' : ''}>
            <b>${state.busy ? '部署战区…' : '开始游戏'}</b>
          </button>
        </div>
      </div>
    </aside>

    <aside class="versus-radar-console" aria-label="战场地图雷达与选图台">
      <div class="radar-bezel-housing v19-radar-box">
        <div class="radar-crt-screen v19-crt">
          <div class="radar-screen-title">${mapTitle}</div>
          <canvas class="shell-map-canvas" width="236" height="206" aria-label="所选地图战术磷光雷达"></canvas>
        </div>
      </div>

      <div class="radar-key-bank v19-boiler-box">
        ${mapButtons}
        ${localButton}
        <button type="button" class="versus-map-key v19-btn" data-lobby-cmd="load-map" ${state.busy ? 'disabled' : ''}>
          <b>导入地图</b>
        </button>
        ${errorBanner}
      </div>
    </aside>
  </main>`
}
