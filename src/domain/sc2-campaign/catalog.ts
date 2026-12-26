// PLACEHOLDER_SC2: StarCraft II Trilogy & Wings of Liberty (29 Missions) Catalog + Mission Script Registry.
import type { Sc2Race } from '../shared.ts'
import type { GalaxyMissionModule } from './galaxy-host.ts'
import { missionScript as traynor01Script } from './missions/traynor01.generated.ts'
import { missionScript as traynor02Script } from './missions/traynor02.generated.ts'
import { missionScript as traynor03Script } from './missions/traynor03.generated.ts'

export type CampaignArcId = 'marsara' | 'colonist' | 'rebellion' | 'artifact' | 'covert' | 'prophecy' | 'char'

export interface Sc2CampaignMissionEntry {
  readonly id: string
  readonly code: string
  readonly campaign: 'wol' | 'hots' | 'lotv'
  readonly arc: CampaignArcId
  readonly arcLabel: string
  readonly order: number
  readonly titleZh: string
  readonly titleEn: string
  readonly planetZh: string
  readonly summaryZh: string
  readonly primaryGoalZh: string
  readonly bonusGoalZh?: string
  readonly rewardCredits: number
  readonly playable: boolean
  readonly mapPack?: string
  readonly voicePackZh?: string
  readonly voicePackEn?: string
  readonly dlcPacks?: readonly string[]
  readonly modelKeys?: readonly string[]
}

export interface Sc2CampaignTrilogyMeta {
  readonly id: 'wol' | 'hots' | 'lotv'
  readonly race: Sc2Race
  readonly key: 'human' | 'brood' | 'choir'
  readonly raceZh: string
  readonly factionZh: string
  readonly titleZh: string
  readonly titleEn: string
  readonly pitchZh: string
  readonly totalMissions: number
  readonly playableCount: number
  readonly statusLabel: string
}

export const SC2_TRILOGY_CAMPAIGNS: readonly Sc2CampaignTrilogyMeta[] = [
  {
    id: 'wol',
    race: 'terran',
    key: 'human',
    raceZh: '人类',
    factionZh: '雷诺游骑兵',
    titleZh: '自由之翼',
    titleEn: 'Wings of Liberty',
    pitchZh: '母巢之战四年后，泰伦帝国以铁腕统治科普卢星区。吉姆·雷诺重返玛尔·萨拉，打响反抗蒙斯克暴政的第一枪。',
    totalMissions: 29,
    playableCount: 3,
    statusLabel: '玛尔·萨拉起义前 3 关已可出击 · 外置扩展包按需下载',
  },
  {
    id: 'hots',
    race: 'zerg',
    key: 'brood',
    raceZh: '异虫',
    factionZh: '刀锋女王虫群',
    titleZh: '虫群之心',
    titleEn: 'Heart of the Swarm',
    pitchZh: '重聚失散的虫群，在利维坦上唤醒原始异虫的进化之力，向柯哈星的蒙斯克皇宫发起复仇远征。',
    totalMissions: 23,
    playableCount: 0,
    statusLabel: '待下一阶段批量导入（CASC 23 关素材已就位）',
  },
  {
    id: 'lotv',
    race: 'protoss',
    key: 'choir',
    raceZh: '星灵',
    factionZh: '达拉姆星灵',
    titleZh: '虚空之遗',
    titleEn: 'Legacy of the Void',
    pitchZh: '大主教阿塔尼斯率领黄金舰队重返艾尔，在亚顿之矛的指引下团结星灵各派，迎战堕落萨尔纳加埃蒙。',
    totalMissions: 22,
    playableCount: 0,
    statusLabel: '待下一阶段批量导入（CASC 22 关素材已就位）',
  },
] as const

export const SC2_WOL_MISSIONS: readonly Sc2CampaignMissionEntry[] = [
  {
    id: 'TRaynor01', code: '01', campaign: 'wol', arc: 'marsara', arcLabel: '玛尔·萨拉起义', order: 1,
    titleZh: '解放日', titleEn: 'Liberation Day', planetZh: '玛尔·萨拉 · 瑞克斯维尔',
    summaryZh: '泰伦帝国强制征召玛尔·萨拉的殖民地矿工。雷诺率领突击小队空降瑞克斯维尔，击溃帝国驻军并摧毁后勤总部，点亮反抗火种。',
    primaryGoalZh: '摧毁帝国后勤总部，并确保吉姆·雷诺存活',
    bonusGoalZh: '摧毁 6 座帝国全息宣传牌',
    rewardCredits: 0, playable: true,
    mapPack: 'campaign-dlc:maps/traynor01',
    voicePackZh: 'campaign-dlc:voices/traynor01/zh',
    voicePackEn: 'campaign-dlc:voices/traynor01/en',
    dlcPacks: ['campaign-core', 'wol-units', 'wol-doodads-marsara', 'mission-traynor01'],
    modelKeys: [
      'camp_raynor', 'camp_logistics_hq', 'camp_holoboard', 'camp_mengsk_statue',
      'camp_mengsk_statue_alone', 'camp_civilian', 'camp_civilian_female',
      'camp_colonist_transport', 'camp_transport_truck', 'camp_critter_cow',
      'camp_critter_dog', 'camp_special_ops_dropship',
      'marine', 'firebat', 'viking_fighter', 'viking_assault', 'raven', 'medivac',
    ],
  },
  {
    id: 'TRaynor02', code: '02', campaign: 'wol', arc: 'marsara', arcLabel: '玛尔·萨拉起义', order: 2,
    titleZh: '亡命之徒', titleEn: 'The Outlaws', planetZh: '玛尔·萨拉 · 死水站',
    summaryZh: '泰凯斯带来了夺取外星神器的情报，雷诺建立前线基地，解锁医护兵，解救被围困的反抗军并攻占帝国挖掘场。',
    primaryGoalZh: '摧毁帝国基地并夺取外星神器',
    bonusGoalZh: '营救被围困的反抗军分队（收集 9 处资源箱解锁成就）',
    rewardCredits: 45000, playable: true,
    mapPack: 'campaign-dlc:maps/traynor02',
    voicePackZh: 'campaign-dlc:voices/traynor02/zh',
    voicePackEn: 'campaign-dlc:voices/traynor02/en',
    dlcPacks: ['campaign-core', 'wol-units', 'wol-doodads-marsara', 'mission-traynor02'],
    modelKeys: [
      'camp_medic', 'camp_war_pig', 'camp_devil_dog', 'camp_pallet_minerals', 'camp_pallet_gas',
      'camp_miner', 'camp_hut', 'camp_vulture', 'camp_civilian', 'camp_critter_dog',
      'camp_special_ops_dropship',
      'scv', 'marine', 'hellion', 'siege_tank', 'siege_tank_sieged', 'command_center',
      'supply_depot', 'refinery', 'barracks', 'tech_lab', 'reactor', 'bunker', 'factory',
    ],
  },
  {
    id: 'TRaynor03', code: '03', campaign: 'wol', arc: 'marsara', arcLabel: '玛尔·萨拉起义', order: 3,
    titleZh: '关键时刻', titleEn: 'Zero Hour', planetZh: '玛尔·萨拉',
    summaryZh: '异虫大军突袭玛尔·萨拉。雷诺依托高地掩体与地堡死守 20 分钟，坚持到休伯利安号赶来撤离。',
    primaryGoalZh: '坚守基地直至休伯利安号抵达（20:00 倒计时）',
    bonusGoalZh: '营救三支被困在地图外围的反抗军小队',
    rewardCredits: 55000, playable: true,
    mapPack: 'campaign-dlc:maps/traynor03',
    voicePackZh: 'campaign-dlc:voices/traynor03/zh',
    voicePackEn: 'campaign-dlc:voices/traynor03/en',
    dlcPacks: ['campaign-core', 'wol-units', 'wol-doodads-marsara', 'mission-traynor03'],
    modelKeys: [
      'camp_medic', 'camp_war_pig', 'camp_devil_dog', 'camp_pallet_minerals', 'camp_pallet_gas',
      'camp_hut', 'camp_vulture', 'camp_transport_truck', 'camp_special_ops_dropship',
      'scv', 'marine', 'command_center', 'supply_depot', 'refinery', 'barracks', 'tech_lab',
      'bunker', 'missile_turret', 'engineering_bay',
      'drone', 'overlord', 'zergling', 'baneling', 'roach', 'hydralisk', 'mutalisk', 'ultralisk',
      'hatchery', 'spawning_pool', 'roach_warren', 'hydralisk_den', 'baneling_nest', 'spire',
      'greater_spire', 'evolution_chamber', 'extractor', 'spine_crawler', 'spore_crawler',
      'creep_tumor', 'nydus_network',
    ],
  },
  { id: 'THanson01', code: '04', campaign: 'wol', arc: 'colonist', arcLabel: '殖民地救援', order: 4, titleZh: '撤离行动', titleEn: 'The Evacuation', planetZh: '阿格瑞亚', summaryZh: '护送艾瑞儿·汉森博士的殖民地撤离车队穿过虫群封锁线，登上撤离飞船。', primaryGoalZh: '安全护送 50 名殖民地居民撤离', rewardCredits: 100000, playable: false },
  { id: 'THanson02', code: '05', campaign: 'wol', arc: 'colonist', arcLabel: '殖民地救援', order: 5, titleZh: '疫情爆发', titleEn: 'Outbreak', planetZh: '迈因霍夫', summaryZh: '白昼清除感染建筑，夜晚抵御无穷无尽的被感染者潮水。', primaryGoalZh: '摧毁所有受感染的建筑', rewardCredits: 105000, playable: false },
  { id: 'THanson03A', code: '06A', campaign: 'wol', arc: 'colonist', arcLabel: '殖民地救援', order: 6, titleZh: '海文星的陨落', titleEn: 'Haven\'s Fall', planetZh: '海文星', summaryZh: '协助星灵净化母舰清除已被虫群深度感染的殖民地聚落。', primaryGoalZh: '清除海文星所有感染聚落', rewardCredits: 120000, playable: false },
  { id: 'THanson03B', code: '06B', campaign: 'wol', arc: 'colonist', arcLabel: '殖民地救援', order: 7, titleZh: '安全港湾', titleEn: 'Safe Haven', planetZh: '海文星', summaryZh: '在净化母舰摧毁殖民地前击毁净化枢纽，保住海文星难民。', primaryGoalZh: '摧毁星灵净化母舰', rewardCredits: 120000, playable: false },
  { id: 'TTychus01', code: '07', campaign: 'wol', arc: 'artifact', arcLabel: '神器争夺', order: 8, titleZh: '强行夺取', titleEn: 'Smash and Grab', planetZh: '蒙里斯', summaryZh: '抢在塔达林星灵与异虫之前突破防线，夺取第二块萨尔纳加神器碎片。', primaryGoalZh: '夺取神器碎片', rewardCredits: 110000, playable: false },
  { id: 'TTychus02', code: '08', campaign: 'wol', arc: 'artifact', arcLabel: '神器争夺', order: 9, titleZh: '挖掘行动', titleEn: 'The Dig', planetZh: '希尔星', summaryZh: '守护并操控巨型激光钻机切开萨尔纳加神庙大门。', primaryGoalZh: '用激光钻机切开神庙大门', rewardCredits: 120000, playable: false },
  { id: 'TTychus03', code: '09', campaign: 'wol', arc: 'artifact', arcLabel: '神器争夺', order: 10, titleZh: '莫比斯因素', titleEn: 'The Moebius Factor', planetZh: '泰拉多尔 VIII', summaryZh: '赶在刀锋女王之前销毁莫比斯基金会的全部三座数据核心。', primaryGoalZh: '摧毁三座莫比斯数据核心', rewardCredits: 125000, playable: false },
  { id: 'TTychus04', code: '10', campaign: 'wol', arc: 'artifact', arcLabel: '神器争夺', order: 11, titleZh: '超新星', titleEn: 'Supernova', planetZh: '泰丰 XI', summaryZh: '恒星即将爆发，顶着吞噬地表的烈焰墙不断转移基地并夺取神器。', primaryGoalZh: '在火墙吞没前夺取神器', rewardCredits: 125000, playable: false },
  { id: 'TTychus05', code: '11', campaign: 'wol', arc: 'artifact', arcLabel: '神器争夺', order: 12, titleZh: '虚空之喉', titleEn: 'Maw of the Void', planetZh: '萨尔纳加世界舰', summaryZh: '击毁维持撕裂力场的发生器，从塔达林舰队手中夺下最后一块神器。', primaryGoalZh: '摧毁撕裂力场并夺取神器', rewardCredits: 130000, playable: false },
  { id: 'TTosh01', code: '12', campaign: 'wol', arc: 'covert', arcLabel: '幽魂与幽灵', order: 13, titleZh: '恶魔游乐场', titleEn: 'The Devil\'s Playground', planetZh: '红石 III', summaryZh: '在周期性涨落的致命岩浆间隙抓紧采矿，凑齐 8,000 晶矿。', primaryGoalZh: '采集 8,000 单位晶矿', rewardCredits: 110000, playable: false },
  { id: 'TTosh02', code: '13', campaign: 'wol', arc: 'covert', arcLabel: '幽魂与幽灵', order: 14, titleZh: '欢迎来到丛林', titleEn: 'Welcome to the Jungle', planetZh: '拜舍尔', summaryZh: '在塔达林封堵气泉之前采集 7 罐地嗪瓦斯。', primaryGoalZh: '采集 7 罐地嗪瓦斯', rewardCredits: 120000, playable: false },
  { id: 'TTosh03A', code: '14A', campaign: 'wol', arc: 'covert', arcLabel: '幽魂与幽灵', order: 15, titleZh: '越狱行动', titleEn: 'Breakout', planetZh: '新福尔松', summaryZh: '操纵托什潜入新福尔松监狱，破坏防线释放囚犯。', primaryGoalZh: '摧毁新福尔松主监狱', rewardCredits: 125000, playable: false },
  { id: 'TTosh03B', code: '14B', campaign: 'wol', arc: 'covert', arcLabel: '幽魂与幽灵', order: 16, titleZh: '机会的幽灵', titleEn: 'Ghost of a Chance', planetZh: '艾尔克里奥', summaryZh: '协助帝国幽灵诺娃渗透托什的幽魂训练基地，清除地嗪储备。', primaryGoalZh: '摧毁托什的幽魂设施', rewardCredits: 125000, playable: false },
  { id: 'THorner01', code: '15', campaign: 'wol', arc: 'rebellion', arcLabel: '柯哈叛乱', order: 17, titleZh: '火车大劫案', titleEn: 'The Great Train Robbery', planetZh: '塔桑尼斯', summaryZh: '率领响尾蛇机动部队拦截 8 列高速行驶的帝国补给列车。', primaryGoalZh: '拦截并摧毁 8 列帝国列车', rewardCredits: 115000, playable: false },
  { id: 'THorner02', code: '16', campaign: 'wol', arc: 'rebellion', arcLabel: '柯哈叛乱', order: 18, titleZh: '割喉之战', titleEn: 'Cutthroat', planetZh: '亡人港', summaryZh: '与奥兰上校竞速筹集 6,000 晶矿买断米拉·汉的雇佣兵合同。', primaryGoalZh: '抢先凑齐 6,000 晶矿并击败奥兰', rewardCredits: 120000, playable: false },
  { id: 'THorner03', code: '17', campaign: 'wol', arc: 'rebellion', arcLabel: '柯哈叛乱', order: 19, titleZh: '毁灭引擎', titleEn: 'Engine of Destruction', planetZh: '瓦尔哈拉', summaryZh: '劫持帝国秘密巨型机甲“奥丁”，护送其大闹帝国军工基地。', primaryGoalZh: '掩护奥丁摧毁五座帝国基地', rewardCredits: 125000, playable: false },
  { id: 'THorner04', code: '18', campaign: 'wol', arc: 'rebellion', arcLabel: '柯哈叛乱', order: 20, titleZh: '媒体闪电战', titleEn: 'Media Blitz', planetZh: '柯哈 IV', summaryZh: '趁奥丁突袭制造混乱，迅速占领三座帝国广播塔揭露蒙斯克罪行。', primaryGoalZh: '占领全部三座 UNN 广播塔', rewardCredits: 130000, playable: false },
  { id: 'THorner05S', code: '19S', campaign: 'wol', arc: 'rebellion', arcLabel: '柯哈叛乱', order: 21, titleZh: '深入虎穴（隐藏关）', titleEn: 'Piercing the Shroud', planetZh: '卡斯塔纳空间站', summaryZh: '深入帝国秘密实验室，揭露混元体实验并逃离空间站。', primaryGoalZh: '获取混元体机密并安全撤离', rewardCredits: 125000, playable: false },
  { id: 'TZeratul01', code: '20', campaign: 'wol', arc: 'prophecy', arcLabel: '泽拉图预言', order: 22, titleZh: '末日低语', titleEn: 'Whispers of Doom', planetZh: '乌兰', summaryZh: '泽拉图深入乌兰神庙，在刀锋女王的追杀下解读萨尔纳加预言碎片。', primaryGoalZh: '寻获三处预言碎片并突围', rewardCredits: 0, playable: false },
  { id: 'TZeratul02', code: '21', campaign: 'wol', arc: 'prophecy', arcLabel: '泽拉图预言', order: 23, titleZh: '险恶转折', titleEn: 'A Sinister Turn', planetZh: '扎库尔', summaryZh: '击毁囚禁守护者的监狱，阻止混元体毁灭星灵圣地。', primaryGoalZh: '摧毁三座星灵监狱', rewardCredits: 0, playable: false },
  { id: 'TZeratul03', code: '22', campaign: 'wol', arc: 'prophecy', arcLabel: '泽拉图预言', order: 24, titleZh: '未来回响', titleEn: 'Echoes of the Future', planetZh: '艾尔', summaryZh: '重返沦陷的艾尔，引导泽拉图接触主宰遗骸中的记忆触须。', primaryGoalZh: '接触全部四条主宰触须', rewardCredits: 0, playable: false },
  { id: 'TZeratul04', code: '23', campaign: 'wol', arc: 'prophecy', arcLabel: '泽拉图预言', order: 25, titleZh: '至暗时刻', titleEn: 'In Utter Darkness', planetZh: '末日幻境', summaryZh: '在没有明天的星灵最后防线上死战到底，见证银河覆灭的预言。', primaryGoalZh: '坚守星灵档案馆并击杀 1,500 敌军', rewardCredits: 0, playable: false },
  { id: 'TValerian01', code: '24', campaign: 'wol', arc: 'char', arcLabel: '查尔终战', order: 26, titleZh: '地狱之门', titleEn: 'Gates of Hell', planetZh: '查尔', summaryZh: '空降查尔火山地表，抢在虫群吞噬前营救迫降的帝国突击队。', primaryGoalZh: '营救至少 10 支迫降部队并击毁孢子炮', rewardCredits: 0, playable: false },
  { id: 'TValerian02A', code: '25A', campaign: 'wol', arc: 'char', arcLabel: '查尔终战', order: 27, titleZh: '深入腹地', titleEn: 'Belly of the Beast', planetZh: '查尔地底', summaryZh: '雷诺小队深入查尔岩浆洞穴，爆破地下坑道网。', primaryGoalZh: '引爆三处地震炸弹并击杀虫后', rewardCredits: 0, playable: false },
  { id: 'TValerian02B', code: '25B', campaign: 'wol', arc: 'char', arcLabel: '查尔终战', order: 28, titleZh: '撕裂苍穹', titleEn: 'Shatter the Sky', planetZh: '查尔轨道', summaryZh: '摧毁查尔轨道上的异虫防空平台，切断刀锋女王的空中支援。', primaryGoalZh: '摧毁全部四座冷却塔并击溃利维坦', rewardCredits: 0, playable: false },
  { id: 'TValerian03', code: '26', campaign: 'wol', arc: 'char', arcLabel: '查尔终战', order: 29, titleZh: '背水一战', titleEn: 'All In', planetZh: '查尔高地', summaryZh: '终局之战。守护充能中的萨尔纳加神器，顶住刀锋女王的倾巢反扑直至 100% 释放。', primaryGoalZh: '守护萨尔纳加神器充能至 100%', rewardCredits: 0, playable: false },
] as const

export const SC2_CAMPAIGN_SCRIPTS: Readonly<Record<string, GalaxyMissionModule>> = {
  TRaynor01: traynor01Script,
  TRaynor02: traynor02Script,
  TRaynor03: traynor03Script,
}

export function findWolMission(id: string): Sc2CampaignMissionEntry | undefined {
  return SC2_WOL_MISSIONS.find(m => m.id.toLowerCase() === id.toLowerCase())
}
