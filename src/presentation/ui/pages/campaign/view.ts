import {lockSvg, renderTopBar} from '../../shared/top-bar.ts'
import {v19UiArt} from '../../shared/v19-art.ts'
import type {RaceId, UIPageContext} from '../../types.ts'
import {CAMPAIGN_VOLUMES} from './data.ts'

export function renderCampaignView(ctx: UIPageContext): string {
  const pillars = (['terran', 'zerg', 'protoss'] as readonly RaceId[]).map(id => {
    const item = CAMPAIGN_VOLUMES[id]
    const current = ctx.state.campaignRace === id
    return `<button type="button" class="campaign-pillar v19-plaque-frame race-${id}${current ? ' active' : ''}" data-campaign-race="${id}" aria-pressed="${current}">
      <div class="pillar-crest-cap v19-plate-box">
        <img class="v19-crest-img" alt="" src="${item.emblemArt}">
      </div>
      <div class="pillar-portrait-well">
        <img class="pillar-bg-art" src="${item.portraitArt}" alt="">
        <span class="pillar-scrim" aria-hidden="true"></span>
      </div>
      <div class="pillar-lower">
        <div class="pillar-title-plate"><h2>${item.title}</h2></div>
        <div class="pillar-crt v19-crt">
          ${lockSvg}
          <span>剧情暂未开放</span>
        </div>
      </div>
    </button>`
  }).join('')

  return `${renderTopBar(ctx)}
  <div class="campaign-hangar-bg" aria-hidden="true">
    <img src="${v19UiArt.hangarBackdrop}" alt="">
  </div>
  <main class="shell-stage-campaign">
    <div class="campaign-triptych" role="group" aria-label="三部曲战役选择">${pillars}</div>
    <footer class="campaign-dock v19-boiler-box" aria-label="战役指令台">
      <button type="button" class="campaign-locked-btn v19-btn" disabled>
        ${lockSvg}<b>开始战役</b>
      </button>
      <div class="v19-hazard-collar">
        <button type="button" class="campaign-versus-btn v19-btn amber" data-ui-nav="versus">
          <b>前往对战</b>
        </button>
      </div>
    </footer>
  </main>`
}
