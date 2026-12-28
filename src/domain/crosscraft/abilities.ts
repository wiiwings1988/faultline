import { WC3_ABILITIES, WC3_DEPENDENCIES, isWc3Kind, type Wc3AbilityLevel } from '../../units/wc3-catalog.ts'
import { isScHeroKind, SC_HERO_SPECS } from '../../units/sc-hero-catalog.ts'

type Aim = 'self' | 'enemy' | 'ally' | 'point' | 'either' | 'passive'
type Effect = 'hit' | 'stun' | 'slow' | 'burn' | 'silence' | 'heal' | 'renew' | 'mana' | 'drain' |
  'emp' | 'chain' | 'poison' | 'shield' | 'cloak' | 'boost' | 'armor' | 'teleport' |
  'jump' | 'blink' | 'reveal' | 'summon' | 'swarm' | 'dispel' | 'snare' | 'taunt' | 'recover' |
  'sacrifice' | 'raise' | 'consume' | 'frost' | 'convert' | 'holy' | 'coil' | 'form' |
  'curse' | 'invulnerable' | 'shelter' | 'suicide' | 'siphon' | 'rage' | 'transmute' |
  'field' | 'echo' | 'unload' | 'store' | 'link' | 'rider' | 'dismount' | 'passive' |
  'shade' | 'unsummon' | 'wood' | 'militia'

export interface Talent {
  record?: Wc3AbilityLevel
  name: string
  description: string
  aim: Aim
  effect: Effect
  mana: number
  cooldown: number
  power: number
  radius: number
  seconds: number
  range: number
  summon?: string
  requires?: string
}

function skill(name: string, description: string, aim: Aim, effect: Effect, mana: number, cooldown: number,
  power = 0, radius = 0, seconds = 0, range = 260, summon?: string): Talent {
  return {name, description, aim, effect, mana, cooldown, power, radius, seconds, range, summon}
}

function passive(name: string, description: string) {
  return skill(name, description, 'passive', 'passive', 0, 0)
}

// Each row of the original roster has three trainable skills and one level-six ultimate.
export const SC_HERO_ABILITIES: Record<string, Talent> = {
  burst: skill('点射压制', '击伤目标并减速周围敌人', 'enemy', 'slow', 55, 7, 80, 52, 3),
  rally: skill('集结令', '加速附近友军并强化普攻', 'self', 'boost', 60, 18, 4, 205, 8),
  fieldKit: skill('止血包', '持续恢复一名友军的生命', 'ally', 'renew', 55, 10, 35, 0, 5),
  barrage: skill('天幕压制', '对目标区域连续炮击六轮', 'point', 'field', 155, 80, 78, 125, 6, 460),
  shockRound: skill('震击弹', '命中后短暂击晕目标', 'enemy', 'stun', 70, 10, 95, 0, 2),
  bunkerShield: skill('临时工事', '给周围部队架设限时屏障', 'self', 'shield', 65, 20, 85, 142, 8),
  hull: passive('承力结构', '每级增加两点护甲'),
  seismic: skill('震地重锤', '重创并击晕附近敌军', 'self', 'stun', 140, 85, 245, 155, 4),
  railShot: skill('穿甲急袭', '远距狙击一名敌人', 'enemy', 'hit', 75, 9, 135, 0, 0, 355),
  shroud: skill('隐蔽作战', '暂时隐形，攻击时解除', 'self', 'cloak', 40, 14, 0, 0, 11),
  recon: skill('信标扫描', '显示并侦测远方区域', 'point', 'reveal', 45, 20, 0, 230, 9, 65535),
  blackout: skill('断电', '抽空区域内护盾和能量，造成冲击', 'point', 'emp', 165, 85, 275, 160, 5, 360),
  fireline: skill('燃烧带', '点燃一片地面，灼烧附近敌人', 'point', 'field', 65, 10, 33, 84, 4, 185),
  cleanBurn: skill('净焰', '解除周围负面状态，重创敌方召唤物', 'self', 'dispel', 60, 12, 150, 155),
  thermal: passive('余热循环', '每秒为邻近友军恢复生命'),
  flashover: skill('轰燃', '引发大范围爆燃和持续灼伤', 'point', 'burn', 160, 95, 190, 145, 6),
  charge: skill('冲撞', '突进至目标并短暂击晕敌军', 'enemy', 'jump', 65, 10, 90, 62, 2),
  carapace: skill('蜕甲', '额外生成临时甲壳', 'self', 'shield', 50, 16, 170, 0, 8),
  crush: passive('巨力', '普攻震伤目标周边敌军'),
  stampede: skill('大地翻涌', '冲击附近敌人并使其减速', 'self', 'slow', 150, 70, 265, 198, 6),
  acid: skill('穿甲酸', '伤害并削弱小范围内敌军护甲', 'enemy', 'poison', 60, 9, 76, 75, 6),
  pin: skill('钉刺', '限制移动并迫使飞行目标落地', 'enemy', 'snare', 55, 14, 60, 0, 5),
  barbs: passive('倒钩', '攻击附加穿刺伤害并使敌人短暂减速'),
  quills: skill('棘雨', '持续攻击目标区域内的地空部队', 'point', 'field', 155, 80, 69, 138, 7, 335),
  mend: skill('组织修复', '立即治疗一名友军', 'ally', 'heal', 65, 7, 170),
  nest: skill('卫巢', '从地面孵化守卫部队', 'point', 'summon', 80, 24, 2, 0, 32, 220, 'sc2_broodling'),
  nurture: passive('孵育场', '持续恢复周围友军生命和能量'),
  hatchWave: skill('破茧', '唤起阵亡单位的残体作为临时护卫', 'self', 'raise', 150, 100, 6, 310, 32),
  spores: skill('窒息孢子', '短时间封锁敌军施法', 'point', 'silence', 70, 13, 36, 101, 5),
  leech: skill('汲取', '吸收目标生命补充自身', 'enemy', 'drain', 55, 10, 110),
  scoutSpore: skill('感知菌丝', '提供区域视野和侦测', 'point', 'reveal', 35, 15, 0, 190, 10, 430),
  hiveMind: skill('群巢共识', '接管一名非巨型普通敌兵', 'enemy', 'convert', 200, 100),
  lunge: skill('破阵', '突击并短暂眩晕单体敌军', 'enemy', 'jump', 55, 8, 82, 0, 2),
  oath: skill('守望誓约', '提高附近友军护甲', 'self', 'armor', 50, 16, 3, 185, 9),
  riposte: passive('偏转刃', '反弹近战伤害'),
  sunblade: skill('日冕斩', '剑刃持续冲击身旁敌军', 'self', 'field', 130, 70, 100, 110, 6),
  phaseStep: skill('越隙', '瞬移至可通行地点', 'point', 'blink', 40, 9, 0, 0, 0, 305),
  phaseLance: skill('相位枪', '打击目标并削减能量和护盾', 'enemy', 'emp', 60, 10, 100),
  overcharge: skill('回充', '临时保护友方单位', 'ally', 'shield', 65, 14, 150, 0, 11),
  collapse: skill('奇点坍缩', '撕裂目标区域并击晕敌人', 'point', 'stun', 175, 95, 225, 135, 4, 320),
  arc: skill('弧光链', '电弧在敌军间跳跃，逐次衰减', 'enemy', 'chain', 78, 8, 105, 148),
  nullWave: skill('虚无波', '驱散区域效果并对召唤物造成伤害', 'point', 'dispel', 55, 9, 200, 110),
  insight: passive('明悟', '提升附近部队的能量恢复速度'),
  tempest: skill('星河碎裂', '持续轰击敌军集群', 'point', 'field', 195, 90, 110, 135, 6, 360),
  prism: skill('棱镜庇护', '为目标附近友军提供临时屏障', 'ally', 'shield', 65, 13, 120, 84, 8),
  mirrorHost: skill('光学幻阵', '生成短暂的战斗镜像', 'self', 'echo', 80, 27, 1, 0, 22),
  refraction: passive('折射', '增加附近友军护甲'),
  recall: skill('紧急折跃', '将身旁队伍传送至友军处', 'ally', 'teleport', 145, 75, 12, 225, 0, 65535),
}

type WcEffect = [Aim, Effect, string, number?, number?, number?, string?]
// Aim and trigger semantics are explicit. Durations, target ranges, mana and cooldowns
// come from the level of the local data record, with balance overrides for mixed play.
const effects: Record<string, WcEffect> = {
  AHbz: ['point','field','连续轰击目标区域',30,80,6],
  AHab: ['passive','passive','提高附近友军魔法恢复速度'],
  AHwe: ['self','summon','召唤水元素',1],
  AHmt: ['ally','teleport','将附近部队传送到友军处',24,300],
  AHfs: ['point','field','在范围内引燃持续烈焰',55,90,6],
  AHbn: ['either','curse','使目标进入虚灵形态，不能普攻，免受物理攻击并承受额外法术伤害'],
  AHdr: ['either','siphon','持续抽取敌方魔法或向友方输送魔法'],
  AHpx: ['self','summon','唤出凤凰',1,0,105],
  AHtc: ['self','slow','震伤并减速周围敌人',60],
  AHtb: ['enemy','stun','投掷重锤，击晕指定敌人',100],
  AHbh: ['passive','passive','近战攻击有几率击晕敌人'],
  AHav: ['self','rage','提升攻击和防护，抵御魔法',20,0,45],
  AHhb: ['either','holy','治疗友军活体，或伤害敌方亡灵',200],
  AHds: ['self','invulnerable','暂时免受伤害'],
  AHre: ['self','recover','复活附近阵亡的友军',6],
  AHad: ['passive','passive','提升附近友军护甲'],
  AEmb: ['enemy','emp','燃烧目标魔法并造成等量伤害',50],
  AEim: ['self','field','持续消耗法力，每半秒灼烧周围的地面生物。再次使用关闭'],
  AEev: ['passive','passive','有几率闪避受到的普攻伤害'],
  AEme: ['self','rage','变身为远程攻击的恶魔，暂时增加 500 生命值',0,0,45],
  AEer: ['enemy','snare','用根须缠绕并持续伤害',15],
  AEfn: ['point','summon','唤醒范围内的树木，每棵变为一名树人',2],
  AEah: ['passive','passive','使周围友军反弹近战伤害'],
  AEtq: ['self','renew','为附近友方单位持续恢复生命',48,330,12],
  AHfa: ['enemy','burn','点燃箭矢射击目标',35,0,2],
  AEst: ['self','summon','召唤侦测斥候',1],
  AEar: ['passive','passive','提升附近远程部队攻击力'],
  AEsf: ['self','field','持续打击周围敌军',46,330,15],
  AEbl: ['point','blink','瞬移到选定地点'],
  AEfk: ['self','hit','飞刀击伤附近的敌人',75],
  AEsh: ['enemy','poison','突袭并持续削弱目标',75],
  AEsv: ['self','summon','召唤复仇之魂',1],
  AOwk: ['self','cloak','暂时隐身，首次攻击造成额外伤害',40],
  AOcr: ['passive','passive','普通攻击有机会触发暴击'],
  AOmi: ['self','echo','召唤战斗镜像，重施后替换旧镜像',1],
  AOww: ['self','field','旋转刀刃持续攻击周围敌军',125,85,7],
  AOfs: ['point','reveal','侦查并揭露目标区域'],
  AOsf: ['self','summon','召唤两头幽灵狼',2],
  AOcl: ['enemy','chain','闪电跳跃攻击多名敌人',85],
  AOeq: ['point','field','地震破坏建筑并减速敌军',60,125,12],
  AOhw: ['ally','heal','治疗目标并向附近友军传递',130,165],
  AOhx: ['enemy','stun','使敌人暂时无法行动'],
  AOsw: ['point','summon','在目标区域召唤毒蛇守卫',1],
  AOvd: ['self','shelter','使周围的其他友军暂时免疫伤害',0,270,12],
  AOsh: ['point','hit','震荡波沿射线冲击地面部队和建筑',75],
  AOae: ['passive','passive','强化周围友军移速和攻击'],
  AOre: ['passive','passive','阵亡一段时间后自动重生'],
  AOws: ['self','stun','击晕并伤害周围敌人',30],
  AUim: ['point','stun','沿直线穿刺并击晕地面生物',60],
  AUts: ['passive','passive','提升自身护甲并反弹近战攻击'],
  AUcb: ['point','raise','以一具尸体孵化两只甲虫，最多六只',2,125],
  AUls: ['self','field','虫群汲取附近敌人的生命',20,260,30],
  AUdc: ['either','coil','治疗友军亡灵，或伤害敌方活体',200],
  AUdp: ['ally','sacrifice','牺牲己方亡灵，恢复自身生命'],
  AUau: ['passive','passive','提高周围友军速度和回血速度'],
  AUan: ['self','raise','临时唤醒附近尸体协助战斗',6],
  AUav: ['passive','passive','附近近战友军攻击时吸血'],
  AUsl: ['enemy','stun','使敌人暂时沉睡，受到攻击时苏醒'],
  AUcs: ['point','hit','蝙蝠群攻击前方锥形区域内的部队',75],
  AUin: ['point','summon','地狱火坠落，击晕并灼伤附近敌人',1,104,180],
  AUfn: ['enemy','frost','引爆霜冻，减速目标与附近敌人',100,82],
  AUfu: ['ally','armor','增强友军护甲并冻结近战攻击者',3,0,45],
  AUdr: ['ally','sacrifice','牺牲己方亡灵以恢复魔法'],
  AUdd: ['point','field','按最大生命腐蚀区域内敌人和建筑',4,120,14],
  ANhs: ['point','renew','持续为区域内友军喷洒药剂',30,96,6],
  ANab: ['enemy','poison','减少护甲并持续腐蚀敌人',45,82,12],
  ANcr: ['self','boost','进入狂暴状态，提升移动与攻击',9,0,15],
  ANtm: ['enemy','transmute','将一名普通敌兵转化为主资源'],
  ANsi: ['point','silence','封锁一片区域内敌人的技能'],
  ANba: ['enemy','burn','射杀目标后召唤黑暗奴仆',25,0,3],
  ANdr: ['enemy','drain','持续汲取敌人的生命，已学会黑蚀箭时附带印记'],
  ANch: ['enemy','convert','接管一名普通敌兵'],
  ANsg: ['self','summon','召唤巨熊',1],
  ANsq: ['self','summon','召唤豪猪',1],
  ANsw: ['self','summon','召唤战鹰',1],
  ANst: ['point','field','召唤奔腾的野兽冲击目标区域',55,180,12],
  ANia: ['enemy','burn','连续焚烧同一目标时叠加额外伤害，目标阵亡时引爆火焰'],
  ANso: ['enemy','silence','持续灼烧、沉默并降低目标攻击力'],
  ANlm: ['self','summon','召唤熔岩爪牙',1],
  ANvc: ['point','field','每三秒喷发出熔岩，打击地面并眩晕单位，建筑受额外伤害',125,187.5,15],
  ANfl: ['enemy','chain','闪电同时攻击附近数名敌人',85,150],
  ANfa: ['enemy','frost','冰箭伤害并减速目标',28],
  ANms: ['self','shield','开启后消耗法力抵挡伤害，再次施放解除'],
  ANto: ['point','summon','召唤可操控龙卷风，减速敌军、卷起地面单位并对建筑造成伤害',1,244,20],
  ANbf: ['point','burn','在目标处喷火',65,87,5],
  ANdh: ['point','curse','降低目标区域内敌人速度与攻击'],
  ANdb: ['passive','passive','攻击时有机会暴击并可躲闪普攻'],
  ANef: ['self','swarm','分为火、风、土三灵，任意一灵存活至结束即可合体',3,0,45],
  ANrf: ['point','field','降下多轮火雨，灼烧范围内敌人'],
  ANht: ['self','curse','削弱身旁敌军攻击力'],
  ANca: ['passive','passive','近战攻击对附近敌军造成溅射'],
  ANdo: ['enemy','burn','持续灼烧并沉默直至目标阵亡，随后生成末日守卫',40],
  ANsy: ['point','summon','在地面放置制造战斗机器的工厂',1],
  ANcs: ['point','stun','集束火箭击晕目标区域',70],
  ANeg: ['passive','passive','提升移动速度与攻击力'],
  ANrg: ['self','rage','化为机械地精，获得额外力量、护甲和拆毁能力。再次点击解除'],
}

const unitEffects: Record<string, WcEffect> = {
  ANta: ['self','taunt','使附近敌军攻击自己'],
  ACcy: ['enemy','stun','将目标卷入空中，暂时无法行动或被攻击'],
  ANwk: ['self','cloak','隐蔽突进，打破隐形时造成额外伤害',50],
  Advm: ['point','dispel','吞噬范围内的魔法和召唤物，补充生命与法力',160,90],
  Afak: ['enemy','hit','发射毁灭宝珠，在目标周围造成伤害',42,72],
  Aabs: ['ally','siphon','吸收己方单位的剩余法力',400],
  ACen: ['enemy','snare','诱捕目标，迫使其落地',0,0,6],
  ACtb: ['enemy','stun','投掷巨石击晕对手',85,0,2],
  ACtc: ['self','slow','踩踏并削弱周围敌人',65,108,5],
  ACif: ['ally','boost','增强友军护甲和伤害',6,0,20],
  ACd2: ['point','dispel','清除区域内魔法',150,88],
  ACdm: ['point','dispel','驱散附近的魔法',120,82],
  ACcr: ['enemy','curse','削弱目标攻击和移动速度',0,0,8],
  ACpu: ['enemy','dispel','净化目标并暂时减速',180],
  ACsw: ['enemy','slow','减缓目标移动',0,0,7],
  ACbb: ['ally','boost','强化目标的移动和攻击',6,0,20],
  ACls: ['ally','field','以闪电盾冲击目标附近的敌人',20,75,10],
  Anh1: ['ally','heal','治疗受伤的友军',25],
  Anh2: ['ally','heal','治疗受伤的友军',40],
  Adsm: ['point','dispel','清除目标区域魔法',180,80],
  Awrs: ['self','stun','击晕附近敌军',60,95,2],
  ACrf: ['point','field','降下火雨',42,128,5],
  Afzy: ['self','boost','加速并增加攻击力',6,0,10],
  Asds: ['self','suicide','爆破周围地面部队和建筑',230,98],
  Avng: ['point','raise','消耗一具尸体召出复仇之魂',1,154,50],
  Afa2: ['enemy','poison','揭露目标并削弱其护甲',0,0,30,'Reec'],
  Ara2: ['self','boost','巨熊形态下强化友军攻击',7,187,25,'Reeb'],
  Auns: ['ally','unsummon','解除己方亡灵建筑的召唤，回收一半资源'],
  Asac: ['ally','shade','献祭近旁己方侍僧，使其化为隐形侦察单位'],
  Alam: ['ally','shade','选择附近己方献祭深渊，将自己转为影魔'],
  Aeat: ['point','wood','吞食一棵真实树木，回复古树生命',500],
  Agra: ['point','wood','拔起附近的一棵树，改用攻城武器攻击 15 次',22,0,30],
  Amic: ['self','militia','附近的空闲或采集中的农民变为民兵',0,750,42.5],
  Ahea: ['ally','heal','治疗受伤的生物',25],
  Ainf: ['ally','boost','提高友军攻击和护甲',5,0,40,'Rhpt_2'],
  Adis: ['point','dispel','驱散范围效果并伤害召唤物',200,96,0,'Rhpt'],
  Aivs: ['ally','cloak','隐藏友军直至攻击',0,0,35,'Rhst'],
  Aply: ['enemy','stun','暂时让敌军无法行动',0,0,10,'Rhst_2'],
  Aslo: ['enemy','slow','使敌军减速'],
  Adef: ['self','armor','降低移动速度以抵御穿刺伤害，可能反弹。再次使用关闭',0,0,0,'Rhde'],
  Aclf: ['point','silence','压制区域内防御建筑',0,120,15,'Rhcd'],
  Amls: ['enemy','snare','持续禁锢空中目标并造成伤害，移动或停手打断'],
  Asps: ['either','dispel','窃取敌方增益，或将友方减益转移给附近敌人'],
  Acmg: ['enemy','convert','夺取召唤物，法力消耗为其当前生命值的 45%（至少 25）',0,0,0,'Rhss'],
  Afla: ['point','reveal','揭露目标区域',0,0,0,'Rhfl'],
  AHta: ['point','reveal','照亮目标区域',0,0,0,'Rhse'],
  Amil: ['self','militia','返回主基地武装为民兵',0,0,42.5],
  Aeye: ['point','summon','放置警戒结界',1],
  Ahwd: ['point','summon','放置治疗结界',1,0,30,'Rowd_2'],
  Asta: ['point','summon','放置静滞陷阱',1,0,120,'Rowd'],
  Aens: ['enemy','snare','限制目标移动并将飞行单位拉到地面，仍可作战',0,0,0,'Roen'],
  Ablo: ['ally','boost','加速友军并提升攻击力',7,0,30,'Rost_2'],
  Alsh: ['either','field','环绕电盾持续攻击周围敌人',20,75,15,'Rost'],
  Apg2: ['either','dispel','驱散目标并减速',400],
  Aspl: ['ally','link','为附近友军分摊伤害',4,175,30],
  Adcn: ['point','dispel','移除区域内的魔法效果',250,94,0,'Rowt'],
  Aast: ['self','recover','复活一名附近阵亡的己方牛头人或灵魂行者',1,150,0,'Rowt_2'],
  Acpf: ['self','form','切换灵魂行者的形态'],
  Absk: ['self','boost','狂暴期间提升攻击和移动速度',8,0,12,'Robk'],
  Adev: ['enemy','consume','吞噬并持续消化一名非英雄地面生物，科多阵亡后放出幸存者'],
  Auco: ['enemy','suicide','撞击敌方空军并自爆',520,82],
  Aam2: ['ally','shield','为友军吸收 420 点法术及召唤物伤害',420,0,90,'Ruba'],
  Acrs: ['enemy','curse','诅咒敌人，使其攻击有 33% 几率落空'],
  Aps2: ['enemy','convert','双方无法行动 4.5 秒，完成后牺牲女妖，接管目标',0,0,0,'Ruba_2'],
  Aweb: ['enemy','snare','将飞行目标拉到地面',0,0,0,'Ruwb'],
  Abur: ['self','form','钻入地下或回到地面',0,0,0,'Rubu'],
  Abu2: ['self','form','钻入地下隐藏，或回到地面'],
  Abu3: ['self','form','钻入地下隐藏，或回到地面'],
  Astn: ['self','form','变为石像或恢复飞行',0,0,0,'Rusf'],
  Acan: ['self','consume','持续食尸回血，移动或停手打断',16,100,20,'Ruac'],
  Acn2: ['self','consume','持续食尸回血，移动或停手打断',25,100,20,'Ruac'],
  Arai: ['point','raise','利用一具尸体召唤两名骷髅',2,171,45],
  Acri: ['enemy','curse','降低攻击并减速',0,0,25,'Rune_2'],
  Auhf: ['either','boost','消耗友军生命换取攻击速度',11,0,20,'Rune'],
  Arpl: ['self','heal','恢复周围友军生命',10,170],
  Arpm: ['self','mana','恢复周围友军魔法',3,170],
  Aave: ['self','form','转变为毁灭者',0,0,0,'Rusp'],
  Amel: ['self','store','将附近尸体收入车内',1,200],
  Amed: ['self','unload','卸下存储的尸体'],
  Aadm: ['either','dispel','驱散友军减益、敌军增益并打击召唤物',250,0,0,'Resi'],
  Abrf: ['self','form','变为巨熊或恢复人形',0,0,0,'Redc_2'],
  Arav: ['self','form','化身风暴乌鸦或恢复人形',0,0,0,'Redt'],
  Aroa: ['self','boost','增强周围友军攻击力',7,187,25],
  Arej: ['ally','renew','持续治疗目标',34,0,12,'Redc'],
  Acyc: ['enemy','stun','卷起地面生物，暂时无法行动或被攻击',0,0,20,'Redt_2'],
  Afae: ['enemy','poison','暴露目标并削弱其护甲',0,0,30],
  Aco2: ['ally','rider','骑乘己方角鹰兽'],
  Aco3: ['ally','rider','搭载己方弓箭手'],
  Adec: ['self','dismount','弓箭手与角鹰兽分离'],
  Adtn: ['self','suicide','消耗周围敌方法力并驱散魔法',225,115],
  Apsh: ['self','invulnerable','暂时进入相位空间'],
  Amfl: ['self','field','引导时提升护甲，惩罚周围敌人的施法',0],
  Aesn: ['point','reveal','在树上放置猫头鹰，砍树或驱散可移除哨兵',0,32,0,'Resc'],
  Ashm: ['self','cloak','隐蔽直至移动或攻击',0,0,28],
  Atau: ['self','taunt','使附近敌军攻击自己'],
  Ambt: ['ally','heal','按缺损补充生命与魔法，每点井水可恢复 2 生命或 0.5 魔法'],
}

const scaling = new Set<Effect>(['hit','stun','slow','burn','silence','heal','renew','mana','drain','emp',
  'chain','poison','shield','armor','dispel','snare','holy','coil','frost','field','jump','siphon','boost'])
const noScale = new Set(['ANsy','AEfn','AOsf','AOmi','AUcb','ANlm','AOeq','AUdd','AUin'])
const useDataA = new Set(['AHtb','AHhb','AHtc','AEmb','AEer','AEfk','AOcl','AOhw','AOsh','AOws','AUdc',
  'AUcs','ANfl','ANbf','ANhs','ANab','AEst','AHwe','AEfn','AOmi','AHab','AHad','AOww','AUan','AHre'])

export function heroAbilities(kind: string): readonly string[] {
  if (isScHeroKind(kind)) return SC_HERO_SPECS[kind].abilities
  return isWc3Kind(kind) ? WC3_DEPENDENCIES[kind].heroAbilities : []
}

const ordinary = new Map<string, readonly string[]>()
export function unitAbilities(kind: string): readonly string[] {
  if (!isWc3Kind(kind)) return []
  const known = ordinary.get(kind)
  if (known) return known
  const list = WC3_DEPENDENCIES[kind].abilities.filter(id => unitEffects[id] && !(id === 'Aave' && kind === 'wc3_ubsp'))
  if (kind === 'wc3_ucrm' && !list.includes('Abur')) list.push('Abur')
  if (kind === 'wc3_ugrm' && !list.includes('Astn')) list.push('Astn')
  if (kind === 'wc3_edtm' && !list.includes('Arav')) list.push('Arav')
  if (kind === 'wc3_edcm' && !list.includes('Abrf')) list.push('Abrf')
  if (kind === 'wc3_ospm' && !list.includes('Acpf')) list.push('Acpf')
  ordinary.set(kind, list)
  return list
}

const fixedTimes = new Set(['AUfu','AEme','AUin','ANcr','ANrg','AHpx','ANvc','ANdo','ANia'])
const useRawArea = new Set(['Adis','Adcn','AOhw','AOcl','AHbz','AEsf','AOvd','AOeq','AUdd','Arpl','Arpm','AEtq',
  'ANst','AUls','Aroa','AUfn','Aspl','AHfs','AEfn','AOww','ANrf','ANab','Amfl','Alsh','Asta','ANbf'])
export function talent(id: string, rank = 1): Talent | undefined {
  const sc = SC_HERO_ABILITIES[id]
  const mult = 1 + .48 * (rank - 1)
  if (sc) {
    const step = rank - 1
    const result = {...sc}
    if (scaling.has(sc.effect)) result.power = Math.round(sc.power * mult)
    if (id === 'shroud') result.seconds += step * 4
    if (id === 'recon' || id === 'scoutSpore') {
      result.seconds += step * 3
      result.radius += step * 35
    }
    if (id === 'phaseStep') {
      result.range += step * 45
      result.cooldown -= step * 2
    }
    if (id === 'nest' || id === 'mirrorHost') result.power += step
    return result
  }
  const wc = WC3_ABILITIES[id], spec = effects[id] ?? unitEffects[id]
  if (!wc || !spec) return
  const row = wc.levelStats[rank - 1] ?? wc.levelStats[0]
  if (!row) return
  const [aim, effect, description, base = 0, radius, seconds, fallback] = spec
  const requires = wc.requires.find(id=>!isWc3Kind(id)) ?? fallback
  const fromData = useDataA.has(id) && typeof row.data.A === 'number' && row.data.A > 0
  let power = fromData ? Number(row.data.A) : scaling.has(effect) && !noScale.has(id) ? Math.round(base * mult) : base
  // The local tables use different fields for effect strength and duration.
  if (id === 'AUfu' || id === 'AUdp' || id === 'ANdh') power = Number(row.data.B)
  if (id === 'ANht' || id === 'AUdr') power = Number(row.data.A)
  if (id === 'AUim' || id === 'AOwk') power = Number(row.data.C)
  if (id === 'AHbz' || id === 'ANrf') power = Number(row.data.B)
  if (['ANms','ANso','ANia','ANfa','ANba','ANdo','ANdr'].includes(id)) power = Number(row.data.A)
  if (id === 'ANst') power = Number(row.data.C)
  if (id === 'ANab') power = Number(row.data.D)
  if (id === 'Acrs' || id === 'Acan' || id === 'Acn2') power = Number(row.data.A)
  if (id === 'AUdd') power = Number(row.data.A)*100
  if (['AUfn','Amls','AEim','AEsf','AHfa'].includes(id)) power = Number(row.data.A)
  if (id === 'AEsh') power = Number(row.data.E)
  if (id === 'Arpm') power = Number(row.data.B)
  if (id === 'AHfs') power = Math.round(Number(row.data.A) * 3)
  const duration = id === 'AHbz' || id === 'ANrf' ? Number(row.data.A) : fixedTimes.has(id) ?
    seconds ?? 0 : row.durationSec || seconds || 6
  const extraRange: Record<string,number> = {Ambt:400,Aeat:315,Agra:310,Asac:430,Alam:430,Auns:460,Aco2:225,Aco3:225}
  const maxRange = id === 'AEbl' ? (Number(row.data.A) || 1000) : extraRange[id] ?? row.castRange
  return {
    name: wc.name, description, aim, effect, requires, power, record:row,
    mana: row.manaCost, cooldown: id === 'Adev' ? 0 : row.cooldownSec || (effect === 'form' ? 2 : 1),
    radius: useRawArea.has(id) ? row.area * .375 : radius ?? (aim === 'point' || aim === 'self' ? Math.max(0, row.area * .375) : 0),
    range: maxRange > 0 ? maxRange * .375 : 210, seconds: duration,
    summon: id === 'AUcb' || id === 'Avng' ? String(row.data.C) : row.unitId ?? undefined,
  }
}
