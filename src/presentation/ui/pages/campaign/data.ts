// PLACEHOLDER_SC2: Campaign trilogy commander portraits, headers, crests & dividers
import {sc2UiArt} from '../../../sc2/ui-art.ts'
import type {RaceId} from '../../types.ts'

export type CampaignVolume = {
  readonly id: RaceId
  readonly act: string
  readonly en: string
  readonly title: string
  readonly faction: string
  readonly summary: string
  readonly detail: string
  readonly commanderArt: string
  readonly headerArt: string
  readonly emblemArt: string
}

export const CAMPAIGN_VOLUMES: Record<RaceId, CampaignVolume> = {
  terran: {
    id: 'terran',
    act: '第一卷 · 人类战役',
    en: 'WINGS OF LIBERTY',
    title: '自由之翼 · 断层余烬',
    faction: '泰伦人类帝国 / 游骑兵远征军（Terran Dominion）',
    summary: '在崩裂的科普卢矿带建立钢铁防线，率领陆战队员、重装火蝠、攻城坦克与休伯利安号死守前哨。',
    detail: '人类全套 23 种对战兵种、18 种建筑挂件及中英双语配音已在「对战大厅」开放；单人剧情关卡脚本正在制作中。',
    commanderArt: sc2UiArt.camp_raynor,
    headerArt: sc2UiArt.camp_header_liberty,
    emblemArt: sc2UiArt.crest_terran,
  },
  zerg: {
    id: 'zerg',
    act: '第二卷 · 异虫战役',
    en: 'HEART OF THE SWARM',
    title: '虫群之心 · 深渊菌潮',
    faction: '刀锋女王主巢虫群（Zerg Swarm）',
    summary: '顺地壳断层苏醒的有机虫群，以活性菌毯消融积雪冻土，演化高速甲壳军团席卷星区。',
    detail: '异虫幼虫孵化体系、铺毯推进与战役章节正在排期迁移中，当前里程碑先行开放人类全族验收。',
    commanderArt: sc2UiArt.camp_kerrigan,
    headerArt: sc2UiArt.camp_header_swarm,
    emblemArt: sc2UiArt.crest_zerg,
  },
  protoss: {
    id: 'protoss',
    act: '第三卷 · 星灵战役',
    en: 'LEGACY OF THE VOID',
    title: '虚空之遗 · 裂界星轨',
    faction: '达拉姆黄金舰队 / 亚顿之矛（Protoss Daelaam）',
    summary: '远古轨道舰队响应晶矿共鸣重返星域，借水晶塔折跃矩阵与等离子护盾净化战区。',
    detail: '星灵水晶塔能量场、折跃门与战役章节正在排期迁移中，当前里程碑先行开放人类全族验收。',
    commanderArt: sc2UiArt.camp_artanis,
    headerArt: sc2UiArt.camp_header_void,
    emblemArt: sc2UiArt.crest_protoss,
  },
}
