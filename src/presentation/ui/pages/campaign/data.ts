import {v19UiArt} from '../../shared/v19-art.ts'
import type {RaceId} from '../../types.ts'

export type CampaignVolume = {
  readonly id: RaceId
  readonly title: string
  readonly portraitArt: string
  readonly emblemArt: string
}

export const CAMPAIGN_VOLUMES: Record<RaceId, CampaignVolume> = {
  terran: {
    id: 'terran',
    title: '自由之翼',
    portraitArt: v19UiArt.campaignTerran,
    emblemArt: v19UiArt.crestTerran,
  },
  zerg: {
    id: 'zerg',
    title: '虫群之心',
    portraitArt: v19UiArt.campaignZerg,
    emblemArt: v19UiArt.crestZerg,
  },
  protoss: {
    id: 'protoss',
    title: '虚空之遗',
    portraitArt: v19UiArt.campaignProtoss,
    emblemArt: v19UiArt.crestProtoss,
  },
}
