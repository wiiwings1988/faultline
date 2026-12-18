import {glyph} from '../../hud/glyphs.ts'
// PLACEHOLDER_SC2: Top Battle.net Glue navigation bar emblems & league avatar
import {sc2UiArt} from '../../sc2/ui-art.ts'
import type {UIPageContext, UIPageId} from '../types.ts'

export const lockSvg = `<svg viewBox="0 0 16 16" class="shell-lock" aria-hidden="true"><path fill="currentColor" d="M5 7V5a3 3 0 0 1 6 0v2h1.5c.8 0 1.5.7 1.5 1.5v5c0 .8-.7 1.5-1.5 1.5h-9A1.5 1.5 0 0 1 2 13.5v-5C2 7.7 2.7 7 3.5 7H5Zm1.8 0h2.4V5a1.2 1.2 0 1 0-2.4 0v2Z"/></svg>`

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, ch =>
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;')
}

export function renderTopBar(ctx: UIPageContext, extraToolsHtml = ''): string {
  const activeId = ctx.pageId
  const muted = ctx.services.isMuted()
  const tab = (id: UIPageId, label: string, en: string) => {
    const active = activeId === id
    return `<button type="button" class="shell-tab${active ? ' active' : ''}" data-ui-nav="${id}" aria-current="${active ? 'page' : 'false'}">
      <b>${label}</b><small>${en}</small>
    </button>`
  }
  const onHome = activeId === 'main-menu'
  return `<header class="shell-header">
    <button type="button" class="shell-home-emblem${onHome ? ' active' : ''}" data-ui-nav="main-menu" aria-label="返回主页" title="断层前线 · 返回主菜单">
      <span class="home-monogram" aria-hidden="true"></span>
      <span class="shell-brand-title"><b>断层前线</b><small>STARCRAFT II · TERRAN</small></span>
    </button>
    <nav class="shell-nav" aria-label="主导航">
      ${tab('main-menu', '主页', 'HOME')}
      ${tab('campaign', '战役', 'CAMPAIGN')}
      ${tab('versus', '对战', 'VERSUS')}
    </nav>
    <div class="shell-tools">
      ${extraToolsHtml}
      <button type="button" class="shell-util" data-ui-cmd="toggle-guide" aria-expanded="${ctx.state.guideOpen}">
        ${glyph('help')}<span>指挥手册</span>
      </button>
      <button type="button" class="shell-util" data-ui-cmd="toggle-mute" aria-label="音效开关">
        ${glyph(muted ? 'mute' : 'sound')}<span>${muted ? '已静音' : '音效'}</span>
      </button>
      <div class="shell-profile" aria-label="当前玩家状态">
        <span class="profile-avatar"><img class="sc2-crest-img" alt="" src="${sc2UiArt.league_gm}"></span>
        <div><b>指挥官</b><small>${ctx.state.voiceLang === 'en' ? '英文原声' : '中文配音'}</small></div>
      </div>
    </div>
  </header>`
}
