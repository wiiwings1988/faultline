import {v19UiArt} from '../../shared/v19-art.ts'
import human from '../../../../../assets/ui/campaign/02/human.webp'
import brood from '../../../../../assets/ui/campaign/02/brood.webp'
import choir from '../../../../../assets/ui/campaign/02/choir.webp'
import {terranPlateUrl as plate0} from '../../shared/terran-plate.ts'
import plate1 from '../../../../../assets/hud/19/plate-zerg.webp'
import plate2 from '../../../../../assets/hud/19/plate-protoss.webp'

export const platesData = {
  human, brood, choir, plate0, plate1, plate2,
  crest0: v19UiArt.crestTerran, crest1: v19UiArt.crestZerg, crest2: v19UiArt.crestProtoss,
  unit0: v19UiArt.campaignTerran, unit1: v19UiArt.campaignZerg, unit2: v19UiArt.campaignProtoss,
}

// PLACEHOLDER_SC2: StarCraft II Original Trilogy campaign entries (Wings of Liberty / Heart of the Swarm / Legacy of the Void)
export const chapters = [
  {
    id: 'terran', key: 'human', campaignId: 'wol', race: '人类', faction: '雷诺游骑兵', title: '自由之翼',
    pitch: '母巢之战四年后，泰伦帝国以铁腕统治科普卢星区。\n吉姆·雷诺重返玛尔·萨拉，打响反抗蒙斯克暴政的第一枪。',
    place: '玛尔·萨拉 · 瑞克斯维尔', mission: '01 · 解放日',
    log: '帝国正在强行征召玛尔·萨拉的殖民地矿工。雷诺率领突击小队空降瑞克斯维尔镇，击溃帝国驻军并摧毁帝国后勤总部。',
    goal: '摧毁帝国后勤总部，并确保吉姆·雷诺存活。',
  },
  {
    id: 'zerg', key: 'brood', campaignId: 'hots', race: '异虫', faction: '刀锋女王虫群', title: '虫群之心',
    pitch: '重聚失散的虫群，在利维坦上唤醒原始异虫的进化之力。\n下一阶段批量导入（本地 CASC 23 关素材已就位）。',
    place: '乌莫加实验室 · 利维坦', mission: '实验室大逃亡（待导入）',
    log: '《虫群之心》20 主线 + 3 序章关卡已完整盘点于本地 CASC，将在《自由之翼》全部 29 关管线打通后整部接入。',
    goal: '待下一阶段批量导入后开放出击。',
  },
  {
    id: 'protoss', key: 'choir', campaignId: 'lotv', race: '星灵', faction: '达拉姆星灵', title: '虚空之遗',
    pitch: '大主教阿塔尼斯率领黄金舰队重返艾尔，团结星灵各派迎战埃蒙。\n下一阶段批量导入（本地 CASC 22 关素材已就位）。',
    place: '艾尔 · 亚顿之矛', mission: '为了艾尔（待导入）',
    log: '《虚空之遗》19 主线 + 3 终章关卡已完整盘点于本地 CASC，将在后续阶段复用同一转译管线整部接入。',
    goal: '待下一阶段批量导入后开放出击。',
  },
] as const

export interface CampaignMissionCard {
  readonly id: string
  readonly code: string
  readonly arc: string
  readonly title: string
  readonly titleEn: string
  readonly planet: string
  readonly briefing: string
  readonly goal: string
  readonly bonus?: string
  readonly playable: boolean
  readonly dlcPacks?: readonly string[]
}

// PLACEHOLDER_SC2: Complete Wings of Liberty 29-mission star-map directory
export const wolMissions: readonly CampaignMissionCard[] = [
  {
    id: 'TRaynor01', code: '01', arc: '玛尔·萨拉起义', title: '解放日', titleEn: 'Liberation Day',
    planet: '玛尔·萨拉 · 瑞克斯维尔',
    briefing: '帝国正在强行征召玛尔·萨拉的矿工。吉姆·雷诺亲率游骑兵突击小队空降瑞克斯维尔，突破路障与广场防线，摧毁帝国后勤总部。',
    goal: '摧毁帝国后勤总部，并确保吉姆·雷诺存活',
    bonus: '摧毁 6 座帝国全息宣传牌',
    playable: true,
    dlcPacks: ['campaign-core', 'wol-units', 'wol-doodads-marsara', 'mission-traynor01'],
  },
  {
    id: 'TRaynor02', code: '02', arc: '玛尔·萨拉起义', title: '亡命之徒', titleEn: 'The Outlaws',
    planet: '玛尔·萨拉 · 死水站',
    briefing: '泰凯斯带来了外星神器的情报。建立死水站前线基地，解锁医护兵并采矿集结兵力，解救被围困的叛军分队后摧毁帝国挖掘场防线。',
    goal: '摧毁帝国死水站基地，夺取外星神器',
    bonus: '营救被围困的叛军基地与沿途补给箱',
    playable: true,
    dlcPacks: ['campaign-core', 'wol-units', 'wol-doodads-marsara', 'mission-traynor02'],
  },
  {
    id: 'TRaynor03', code: '03', arc: '玛尔·萨拉起义', title: '关键时刻', titleEn: 'Zero Hour',
    planet: '玛尔·萨拉',
    briefing: '异虫大军突袭玛尔·萨拉！依托双桥高地地堡防线，在源源不断的异虫波次与空投囊攻势下死守 20 分钟，坚持到休伯利安号降临撤离。',
    goal: '坚守基地 20 分钟直至休伯利安号抵达',
    bonus: '营救三支被困在信标处的游骑兵小队',
    playable: true,
    dlcPacks: ['campaign-core', 'wol-units', 'wol-doodads-marsara', 'mission-traynor03'],
  },
  { id: 'THanson01', code: '04', arc: '殖民地救援', title: '撤离行动', titleEn: 'The Evacuation', planet: '阿格瑞亚', briefing: '护送汉森博士的殖民地撤离车队穿过虫群封锁线登上撤离舰。', goal: '安全护送殖民地居民撤离', playable: false },
  { id: 'THanson02', code: '05', arc: '殖民地救援', title: '疫情爆发', titleEn: 'Outbreak', planet: '迈因霍夫', briefing: '白昼推进清除感染建筑，夜晚抵御漫山遍野的受感染者潮水。', goal: '摧毁所有受感染的建筑', playable: false },
  { id: 'THanson03A', code: '06A', arc: '殖民地救援', title: '海文星的陨落', titleEn: "Haven's Fall", planet: '海文星', briefing: '协助星灵净化舰队清除深度感染的殖民地聚落。', goal: '清除海文星所有感染聚落', playable: false },
  { id: 'THanson03B', code: '06B', arc: '殖民地救援', title: '安全港湾', titleEn: 'Safe Haven', planet: '海文星', briefing: '在星灵净化母舰焚毁殖民地之前击毁净化枢纽。', goal: '摧毁星灵净化母舰', playable: false },
  { id: 'TTychus01', code: '07', arc: '神器争夺', title: '强行夺取', titleEn: 'Smash and Grab', planet: '蒙里斯', briefing: '抢在塔达林与虫群之前攻入神庙夺取神器碎片。', goal: '夺取萨尔纳加神器碎片', playable: false },
  { id: 'TTychus02', code: '08', arc: '神器争夺', title: '挖掘行动', titleEn: 'The Dig', planet: '希尔星', briefing: '保护并操控巨型激光钻机切开神庙密封门。', goal: '用激光钻机切开神庙大门', playable: false },
  { id: 'TTychus03', code: '09', arc: '神器争夺', title: '莫比斯因素', titleEn: 'The Moebius Factor', planet: '泰拉多尔 VIII', briefing: '抢在刀锋女王之前销毁莫比斯三座数据核心。', goal: '摧毁三座数据核心', playable: false },
  { id: 'TTychus04', code: '10', arc: '神器争夺', title: '超新星', titleEn: 'Supernova', planet: '泰丰 XI', briefing: '顶着步步紧逼的恒星烈焰墙迁移基地并夺取神器。', goal: '在火墙吞没前夺取神器', playable: false },
  { id: 'TTychus05', code: '11', arc: '神器争夺', title: '虚空之喉', titleEn: 'Maw of the Void', planet: '世界舰', briefing: '击毁撕裂力场发生器，夺下最后一块神器碎片。', goal: '夺取最后一块神器', playable: false },
  { id: 'TTosh01', code: '12', arc: '幽魂与幽灵', title: '恶魔游乐场', titleEn: "The Devil's Playground", planet: '红石 III', briefing: '在周期性涨落的致命岩浆间隙抓紧采矿。', goal: '采集 8,000 单位晶矿', playable: false },
  { id: 'TTosh02', code: '13', arc: '幽魂与幽灵', title: '欢迎来到丛林', titleEn: 'Welcome to the Jungle', planet: '拜舍尔', briefing: '在塔达林封堵气泉之前采集 7 罐地嗪。', goal: '采集 7 罐地嗪瓦斯', playable: false },
  { id: 'TTosh03A', code: '14A', arc: '幽魂与幽灵', title: '越狱行动', titleEn: 'Breakout', planet: '新福尔松', briefing: '协助托什突破新福尔松重兵防线释放囚犯。', goal: '摧毁新福尔松主监狱', playable: false },
  { id: 'TTosh03B', code: '14B', arc: '幽魂与幽灵', title: '机会的幽灵', titleEn: 'Ghost of a Chance', planet: '艾尔克里奥', briefing: '协助诺娃渗透托什的幽魂训练基地。', goal: '摧毁托什的幽魂设施', playable: false },
  { id: 'THorner01', code: '15', arc: '柯哈叛乱', title: '火车大劫案', titleEn: 'The Great Train Robbery', planet: '塔桑尼斯', briefing: '率领响尾蛇机动部队拦截 8 列帝国补给列车。', goal: '摧毁 8 列帝国补给列车', playable: false },
  { id: 'THorner02', code: '16', arc: '柯哈叛乱', title: '割喉之战', titleEn: 'Cutthroat', planet: '亡人港', briefing: '与奥兰上校竞速筹矿买断米拉·汉的雇佣兵合同。', goal: '筹集 6,000 晶矿并击败奥兰', playable: false },
  { id: 'THorner03', code: '17', arc: '柯哈叛乱', title: '毁灭引擎', titleEn: 'Engine of Destruction', planet: '瓦尔哈拉', briefing: '劫持帝国秘密巨型机甲“奥丁”，护送其大闹军工基地。', goal: '掩护奥丁摧毁帝国基地', playable: false },
  { id: 'THorner04', code: '18', arc: '柯哈叛乱', title: '媒体闪电战', titleEn: 'Media Blitz', planet: '柯哈 IV', briefing: '占领三座 UNN 广播塔向全星区曝光蒙斯克罪行。', goal: '占领三座广播塔', playable: false },
  { id: 'THorner05S', code: '19S', arc: '柯哈叛乱', title: '深入虎穴（隐藏关）', titleEn: 'Piercing the Shroud', planet: '卡斯塔纳空间站', briefing: '潜入秘密研究站揭露混元体实验并逃生。', goal: '获取机密并撤离空间站', playable: false },
  { id: 'TZeratul01', code: '20', arc: '泽拉图预言', title: '末日低语', titleEn: 'Whispers of Doom', planet: '乌兰', briefing: '泽拉图深入乌兰神庙解读萨尔纳加预言碎片。', goal: '寻获三处预言碎片并突围', playable: false },
  { id: 'TZeratul02', code: '21', arc: '泽拉图预言', title: '险恶转折', titleEn: 'A Sinister Turn', planet: '扎库尔', briefing: '摧毁三座监狱解放被囚的守护者。', goal: '摧毁三座星灵监狱', playable: false },
  { id: 'TZeratul03', code: '22', arc: '泽拉图预言', title: '未来回响', titleEn: 'Echoes of the Future', planet: '艾尔', briefing: '引导泽拉图接触主宰遗骸中的四条记忆触须。', goal: '接触全部四条触须', playable: false },
  { id: 'TZeratul04', code: '23', arc: '泽拉图预言', title: '至暗时刻', titleEn: 'In Utter Darkness', planet: '末日幻境', briefing: '在星灵最后防线上死战到底，见证银河覆灭的预言。', goal: '坚守档案馆并击杀 1,500 敌军', playable: false },
  { id: 'TValerian01', code: '24', arc: '查尔终战', title: '地狱之门', titleEn: 'Gates of Hell', planet: '查尔', briefing: '空降查尔地表，营救迫降的帝国突击队。', goal: '营救迫降部队并击毁孢子炮', playable: false },
  { id: 'TValerian02A', code: '25A', arc: '查尔终战', title: '深入腹地', titleEn: 'Belly of the Beast', planet: '查尔地底', briefing: '深入查尔岩浆洞穴，引爆三处地震炸弹清除坑道虫。', goal: '引爆三处炸弹并击杀虫后', playable: false },
  { id: 'TValerian02B', code: '25B', arc: '查尔终战', title: '撕裂苍穹', titleEn: 'Shatter the Sky', planet: '查尔轨道', briefing: '摧毁轨道平台冷却塔，清空查尔制空虫群。', goal: '摧毁四座冷却塔并击溃利维坦', playable: false },
  { id: 'TValerian03', code: '26', arc: '查尔终战', title: '背水一战', titleEn: 'All In', planet: '查尔高地', briefing: '守护充能中的萨尔纳加神器直至 100%，迎战刀锋女王倾巢反扑。', goal: '守护神器充能至 100%', playable: false },
] as const

/** Preserved Faultline original 3-chapter lore drafts for future original campaign mode. */
export const faultlineChapters = [
  { id: 'terran', key: 'human', race: '人族', faction: '矿带联合', title: '明日求救', place: '灰潮大桥 · 北岸', mission: '最后一班车' },
  { id: 'zerg', key: 'brood', race: '虫族', faction: '棘潮', title: '万巢同鸣', place: '孵化河道 · 下游', mission: '破坝之夜' },
  { id: 'protoss', key: 'choir', race: '神族', faction: '弦庭', title: '无声回响', place: '回声井 · 河床深处', mission: '第七弦' },
] as const

export interface HyperionUpgradeItem {
  readonly id: string
  readonly title: string
  readonly unit: string
  readonly desc: string
  readonly cost: number
  readonly activeInEngine: boolean
}

// PLACEHOLDER_SC2: Hyperion Armory upgrades (purchased upgrades apply live inside WoL missions)
export const wolArmoryUpgrades: readonly HyperionUpgradeItem[] = [
  { id: 'combat_shield', title: '战斗护盾', unit: '陆战队员', desc: '陆战队员生命值 +10（开局即生效）', cost: 40000, activeInEngine: true },
  { id: 'stimpack', title: '强化兴奋剂', unit: '陆战队员 / 劫掠者', desc: '解锁兴奋剂技能，大幅提升攻速与移速', cost: 50000, activeInEngine: true },
  { id: 'infantry_weapons_1', title: '单兵武器强化 Lv1', unit: '人类步兵', desc: '步兵武器基础伤害 +1（雷诺与陆战队员共享）', cost: 45000, activeInEngine: true },
  { id: 'infantry_armor_1', title: '复合动力甲 Lv1', unit: '人类步兵', desc: '步兵护甲 +1，显著降低轻武器伤害', cost: 45000, activeInEngine: true },
  { id: 'concussive_shells', title: '震撼弹头', unit: '劫掠者', desc: '劫掠者命中敌方地面单位时造成 1.5 秒减速', cost: 60000, activeInEngine: true },
] as const

export interface HyperionMercItem {
  readonly id: string
  readonly name: string
  readonly baseUnit: string
  readonly desc: string
  readonly cost: number
}

export const wolMercenaries: readonly HyperionMercItem[] = [
  { id: 'merc_war_pigs', name: '战猪突击队', baseUnit: '精锐陆战队员 ×4', desc: '身经百战的老兵步兵连，护甲与火力全面强化。', cost: 45000 },
  { id: 'merc_devil_dogs', name: '恶魔犬分队', baseUnit: '精锐火蝠 ×2', desc: '近距离烈焰清障专家，专为狭巷与虫群冲击打造。', cost: 65000 },
  { id: 'merc_hammer_sec', name: '铁锤防务', baseUnit: '精锐劫掠者 ×2', desc: '重装反装甲小队，正面摧毁帝国碉堡与装甲车。', cost: 75000 },
  { id: 'merc_spartan', name: '斯巴达连队', baseUnit: '精锐歌利亚 ×2', desc: '对空对地全能重机甲护卫，压制敌方空军。', cost: 90000 },
] as const

export const wolLabTiers = [
  { track: '异虫研究', key: 'zergResearch' as const, max: 25, tiers: ['5pt 伯劳炮台 / 强化地堡', '10pt 火焰强化 / 自动精炼', '15pt 蜂巢意识模拟器 / 灵能干扰器', '20pt 轨道空投仓 / 科技反应堆', '25pt 细胞反应器 / 再生钢铁'] },
  { track: '星灵研究', key: 'protossResearch' as const, max: 25, tiers: ['5pt 极速建造 / 轨道补给', '10pt 微型核融 / 范德格拉夫', '15pt 轨道空投 / 科技反应堆', '20pt 渡鸦 / 科学球', '25pt 科技反应堆 / 轨道空投仓'] },
] as const

export interface HyperionLabPerkItem {
  readonly id: string
  readonly title: string
  readonly branch: string
  readonly desc: string
  readonly cost: number
}

// PLACEHOLDER_SC2: Live Hyperion Lab perks executed in-engine during WoL missions
export const wolLabPerks: readonly HyperionLabPerkItem[] = [
  { id: 'lab_fortified_bunker', title: '强化地堡', branch: '异虫研究', desc: '所有己方地堡生命值 +150（关键时刻守线核心科技）', cost: 35000 },
  { id: 'lab_auto_refinery', title: '自动精炼厂', branch: '星灵研究', desc: '已建成的精炼厂无需工人即可每 2 秒自动产出 +4 瓦斯', cost: 40000 },
  { id: 'lab_biosteel', title: '再生生化钢', branch: '异虫研究', desc: '所有己方机械单位每秒自动恢复 2 点生命值', cost: 45000 },
  { id: 'lab_cellular_reactor', title: '细胞反应器', branch: '星灵研究', desc: '所有己方施法与医疗单位初始额外获得 +100 能量', cost: 40000 },
] as const
