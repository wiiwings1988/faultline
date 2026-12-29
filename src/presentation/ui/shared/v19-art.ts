import hangarBackdrop from '../../../../assets/ui/v19/hangar-backdrop.webp'
import campaignTerran from '../../../../assets/ui/v19/campaign-terran.webp'
import campaignZerg from '../../../../assets/ui/v19/campaign-zerg.webp'
import campaignProtoss from '../../../../assets/ui/v19/campaign-protoss.webp'
import crestTerran from '../../../../assets/ui/v19/crest-terran.webp'
import crestZerg from '../../../../assets/ui/v19/crest-zerg.webp'
import crestProtoss from '../../../../assets/ui/v19/crest-protoss.webp'
import crestWcHuman from '../../../../assets/ui/v19/crest-wc-human.webp'
import crestWcOrc from '../../../../assets/ui/v19/crest-wc-orc.webp'
import crestWcUndead from '../../../../assets/ui/v19/crest-wc-undead.webp'
import crestWcNightelf from '../../../../assets/ui/v19/crest-wc-nightelf.webp'
import victoryCrest from '../../../../assets/ui/v19/victory-crest.webp'
import loadingMain from '../../../../assets/ui/v19/loading-main.webp'
import loadingHangar from '../../../../assets/ui/v19/loading-hangar.webp'
import loadingBattle from '../../../../assets/ui/v19/loading-battle.webp'
import {v19MenuArt} from './v19-menu-art.ts'

/** Original StarCraft: Ashen Echoes V19 heavy-industrial UI artwork & die-cast relief emblems. */
export const v19UiArt = {
  hangarBackdrop,
  campaignTerran,
  campaignZerg,
  campaignProtoss,
  crestTerran,
  crestZerg,
  crestProtoss,
  crestWcHuman,
  crestWcOrc,
  crestWcUndead,
  crestWcNightelf,
  victoryCrest,
  ...v19MenuArt,
  loadingMain,
  loadingHangar,
  loadingBattle,
} as const
