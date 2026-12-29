import type {UIPageDescriptor} from './types.ts'

const SHARED_CHROME = 'presentation/ui/shared/chrome.css'
const SHARED_MAP_VAULT = 'presentation/ui/shared/map-vault.css'
const VERSUS_STYLES = [
  SHARED_CHROME,
  SHARED_MAP_VAULT,
  'presentation/ui/pages/versus-lobby/foundry.css',
  'presentation/ui/pages/versus-lobby/style.css',
  'presentation/ui/pages/versus-lobby/map-console.css',
  'presentation/ui/pages/versus-lobby/seats.css',
]
const MULTIPLAYER_STYLES = [
  SHARED_CHROME,
  SHARED_MAP_VAULT,
  'presentation/ui/pages/multiplayer/style.css',
]

// Match the runtime's stable IDs without importing the scene on home-page boot.
export const VERSUS_TARGETS = [
  ...VERSUS_STYLES,
  'presentation/ui/pages/versus-lobby/index.js',
  'presentation/stage/command-room/index.js',
  'presentation/sc2/packs/model-sm_firebat.js',
  'presentation/sc2/packs/model-smx1_hydralisk.js',
  'presentation/sc2/packs/model-smx2_zealot.js',
]

export const MULTIPLAYER_TARGETS = [
  ...MULTIPLAYER_STYLES,
  'presentation/ui/pages/multiplayer/index.js',
]

export const DEFAULT_UI_PAGES: readonly UIPageDescriptor[] = [
  {
    id: 'main-menu',
    title: 'Craft Chronicles · 酒馆',
    outOfGame: true,
    modulePath: 'presentation/ui/pages/main-menu/index.js',
    styles: [SHARED_CHROME, 'presentation/ui/pages/main-menu/style.css',
      'presentation/ui/pages/main-menu/tavern-page.css', 'presentation/ui/pages/main-menu/tavern-ui.css',
      'presentation/ui/pages/main-menu/tavern-social.css'],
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
    styles: VERSUS_STYLES,
    keepAlive: true,
  },
  {
    id: 'multiplayer',
    title: '多人联机 · Multiplayer',
    outOfGame: true,
    modulePath: 'presentation/ui/pages/multiplayer/index.js',
    styles: MULTIPLAYER_STYLES,
    keepAlive: true,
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
