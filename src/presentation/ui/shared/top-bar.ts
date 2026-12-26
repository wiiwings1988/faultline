import {v19MenuArt as v19UiArt} from './v19-menu-art.ts'
import type {UIPageContext, UIPageId} from '../types.ts'

export const lockSvg = `<svg viewBox="0 0 16 16" class="shell-lock" aria-hidden="true"><path fill="currentColor" d="M5 7V5a3 3 0 0 1 6 0v2h1.5c.8 0 1.5.7 1.5 1.5v5c0 .8-.7 1.5-1.5 1.5h-9A1.5 1.5 0 0 1 2 13.5v-5C2 7.7 2.7 7 3.5 7H5Zm1.8 0h2.4V5a1.2 1.2 0 1 0-2.4 0v2Z"/></svg>`

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, ch =>
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;')
}

/**
 * V19 heavy cast-iron & hydraulic top navigation rail used on Campaign & Versus subpages
 * (top-right buttons removed and unified into the Main Menu).
 */
export function renderTopBar(ctx: UIPageContext): string {
  const activeId = ctx.pageId
  const tab = (id: UIPageId, label: string) => {
    const active = activeId === id
    return `<button type="button" class="shell-tab v19-btn${active ? ' active amber' : ''}" data-ui-nav="${id}" aria-current="${active ? 'page' : 'false'}">
      <b>${label}</b>
    </button>`
  }
  const onHome = activeId === 'main-menu'

  return `<header class="shell-header">
    <button type="button" class="shell-home-emblem${onHome ? ' active' : ''}" data-ui-nav="main-menu" aria-label="返回主页" title="星际争霸：灰潮回响 · 返回主菜单">
      <img class="top-brand-logo" src="${v19UiArt.starcraftLogo}" alt="StarCraft: Ashen Echoes">
    </button>
    <nav class="shell-nav" aria-label="主导航">
      ${tab('main-menu', '主页')}
      ${tab('campaign', '战役')}
      ${tab('versus', '对战')}
      ${tab('multiplayer', '联机')}
    </nav>
    <div class="shell-rail-spacer" aria-hidden="true"></div>
    <div class="shell-tools">
      <button type="button" class="v19-btn shell-settings-trigger${ctx.state.settingsOpen ? ' active amber' : ''}" data-ui-cmd="toggle-settings" aria-expanded="${ctx.state.settingsOpen}" title="打开游戏设置（切换左手分区 / 星际 II 标准快捷键）">
        <span>⚙ 设置 · <b>${ctx.state.hotkeyPreset === 'standard' ? '星际标准' : '左手分区'}</b></span>
      </button>
    </div>
  </header>`
}
