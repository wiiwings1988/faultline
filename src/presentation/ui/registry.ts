import type {UIPageDescriptor} from './types.ts'

const SHARED_CHROME = 'presentation/ui/shared/chrome.css'

export const DEFAULT_UI_PAGES: readonly UIPageDescriptor[] = [
  {
    id: 'main-menu',
    title: '主菜单 · Main Menu',
    outOfGame: true,
    modulePath: 'presentation/ui/pages/main-menu/index.js',
    styles: [SHARED_CHROME, 'presentation/ui/pages/main-menu/style.css'],
    keepAlive: true,
  },
  {
    id: 'campaign',
    title: '战役选择 · Campaign',
    outOfGame: true,
    modulePath: 'presentation/ui/pages/campaign/index.js',
    styles: [SHARED_CHROME, 'presentation/ui/pages/campaign/style.css'],
    keepAlive: false,
  },
  {
    id: 'versus',
    title: '对战大厅 · Versus Lobby',
    outOfGame: true,
    modulePath: 'presentation/ui/pages/versus-lobby/index.js',
    styles: [SHARED_CHROME, 'presentation/ui/pages/versus-lobby/style.css'],
    keepAlive: false,
  },
  {
    id: 'battle',
    title: '局内战斗 · Battle HUD',
    outOfGame: false,
    modulePath: 'presentation/ui/pages/battle-hud/index.js',
    styles: [SHARED_CHROME, 'presentation/ui/pages/battle-hud/style.css'],
    keepAlive: true,
  },
]
