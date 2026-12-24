import starcraftLogo from '../../../../assets/ui/v19/starcraft-logo.webp'
import menuCardVersus from '../../../../assets/ui/v19/menu-card-versus.webp'
import menuCardQuick from '../../../../assets/ui/v19/menu-card-quick.webp'
import menuCardCampaign from '../../../../assets/ui/v19/menu-card-campaign.webp'
import menuCardManual from '../../../../assets/ui/v19/menu-card-manual.webp'

/** Lightweight Main Menu subset of V19 artwork (~135 KB raw WebP) so cold Main Menu boot never downloads Lobby/Campaign/Victory backdrops. */
export const v19MenuArt = {
  starcraftLogo,
  menuCardVersus,
  menuCardQuick,
  menuCardCampaign,
  menuCardManual,
} as const
