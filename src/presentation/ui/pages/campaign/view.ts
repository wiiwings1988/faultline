// PLACEHOLDER_SC2: Campaign trilogy ornamental dividers
import {sc2UiArt} from '../../../sc2/ui-art.ts'
import {lockSvg, renderTopBar} from '../../shared/top-bar.ts'
import type {RaceId, UIPageContext} from '../../types.ts'
import {CAMPAIGN_VOLUMES} from './data.ts'

export function renderCampaignView(ctx: UIPageContext): string {
  const active = CAMPAIGN_VOLUMES[ctx.state.campaignRace]
  const pillars = (['terran', 'zerg', 'protoss'] as readonly RaceId[]).map(id => {
    const item = CAMPAIGN_VOLUMES[id]
    const current = ctx.state.campaignRace === id
    return `<button type="button" class="campaign-pillar race-${id}${current ? ' active' : ''}" data-campaign-race="${id}" aria-pressed="${current}">
      <img class="pillar-bg-art" src="${item.commanderArt}" alt="">
      <img class="pillar-top-art" src="${item.headerArt}" alt="">
      <span class="pillar-scrim" aria-hidden="true"></span>
      <div class="pillar-header">
        <small>${item.en}</small>
        <span class="shell-badge locked">${lockSvg}剧情暂未开放</span>
      </div>
      <div class="pillar-floating">
        <div class="pillar-emblem"><img class="sc2-crest-img" alt="" src="${item.emblemArt}"></div>
        <span class="pillar-act">${item.act}</span>
        <h2>${item.title}</h2>
        <img class="pillar-divider" src="${current ? sc2UiArt.camp_divider_hi : sc2UiArt.camp_divider}" alt="">
      </div>
      <div class="pillar-body">
        <p>${item.summary}</p>
      </div>
    </button>`
  }).join('')

  return `${renderTopBar(ctx)}
  <main class="shell-stage-campaign">
    <div class="campaign-triptych" role="group" aria-label="三部曲战役选择">${pillars}</div>
    <footer class="campaign-dock sc2-frame-box" aria-live="polite">
      <div class="campaign-dock-info">
        <small>${active.act}　·　${active.faction}</small>
        <h3>《${active.title}》<span>剧情暂未开放</span></h3>
        <p>${active.detail}</p>
      </div>
      <div class="campaign-dock-actions">
        <button type="button" class="sc2-play-btn" disabled>${lockSvg}<span><b>开始战役</b><small>剧情暂未开放</small></span></button>
        <button type="button" class="sc2-med-btn" data-ui-nav="versus">前往对战大厅</button>
        <button type="button" class="sc2-small-btn" data-ui-nav="main-menu">返回主页</button>
      </div>
    </footer>
  </main>`
}
