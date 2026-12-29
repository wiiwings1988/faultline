import {
  GM_TECH_ABILITIES,
  GM_UPGRADE_CHAINS,
  STARCRAFT_CHEATS,
  gmAllowsUpgrade,
  type RosterMode,
  type Sc2Race,
} from '../../domain/shared.ts'
import {FACTIONS} from '../../units/sc2-terran.ts'
import type {TacticalPingKind} from '../../application/contracts.ts'
import {escapeChatHtml, type ChatRecipientOption} from './chat.ts'

export type SlashActionPayload =
  | {readonly kind: 'folder'; readonly path: string}
  | {readonly kind: 'chat'; readonly text: string}
  | {readonly kind: 'ping'; readonly pingKind: TacticalPingKind}
  | {readonly kind: 'channel'; readonly recipientKey: string}
  | {readonly kind: 'log'}
  | {readonly kind: 'clear'}
  | {readonly kind: 'cheat'; readonly code: string}

export type SlashMenuItem = {
  readonly id: string
  readonly cmd: string
  readonly title: string
  readonly desc: string
  readonly groupLabel?: string
  readonly search: string
  readonly badgeTone?: 'all' | 'allies' | 'whisper' | 'ping-atk' | 'ping-def' | 'ping' | 'gm'
  readonly action: SlashActionPayload
  readonly children?: readonly SlashMenuItem[]
}

export type SlashMenuContext = {
  readonly isRemote: boolean
  readonly race: Sc2Race
  readonly roster?: RosterMode
  readonly recipients: readonly ChatRecipientOption[]
  readonly activeRecipientKey: string
}

export type ResolvedSlashView = {
  readonly breadcrumb: readonly {readonly label: string; readonly path: string}[]
  readonly parentPath: string | null
  readonly items: readonly SlashMenuItem[]
}

function buildChatTree(): SlashMenuItem {
  const greetings: SlashMenuItem[] = [
    {
      id: 'chat:glhf',
      cmd: '/chat greet glhf',
      title: 'GL HF!',
      desc: '开局礼仪 · 祝好运玩得开心',
      search: 'glhf gl hf 开局 问候 你好 祝好运',
      action: {kind: 'chat', text: 'GL HF!'},
    },
    {
      id: 'chat:gg',
      cmd: '/chat greet gg',
      title: 'GG',
      desc: '终局致意 · Good Game',
      search: 'gg 结束 承让 认输',
      action: {kind: 'chat', text: 'GG'},
    },
    {
      id: 'chat:ggwp',
      cmd: '/chat greet ggwp',
      title: 'GG WP!',
      desc: '终局赞赏 · 打得精彩',
      search: 'ggwp wp 好局 打得好 精彩',
      action: {kind: 'chat', text: 'GG WP!'},
    },
  ]

  const offense: SlashMenuItem[] = [
    {
      id: 'chat:push',
      cmd: '/chat atk push',
      title: '主力已成型，准备协同总攻！',
      desc: '号召友军同步压上前线',
      search: '进攻 总攻 推进 一波 冲 attack push',
      action: {kind: 'chat', text: '主力已成型，准备协同总攻！'},
    },
    {
      id: 'chat:focus',
      cmd: '/chat atk focus',
      title: '优先集火敌方高威胁单位！',
      desc: '提醒盟友集中火力秒杀主力',
      search: '集火 秒杀 重火力 focus',
      action: {kind: 'chat', text: '优先集火敌方高威胁单位！'},
    },
    {
      id: 'chat:harass',
      cmd: '/chat atk harass',
      title: '我去牵制敌方分矿，正面留意机会。',
      desc: '通报多线骚扰或空投节奏',
      search: '骚扰 空投 多线 分矿 drop harass',
      action: {kind: 'chat', text: '我去牵制敌方分矿，正面留意机会。'},
    },
  ]

  const defense: SlashMenuItem[] = [
    {
      id: 'chat:help',
      cmd: '/chat def help',
      title: '请求友军支援！我方防线吃紧！',
      desc: '紧急呼叫盟友协防基地',
      search: '支援 救命 协防 防守 帮忙 help defend',
      action: {kind: 'chat', text: '请求友军支援！我方防线吃紧！'},
    },
    {
      id: 'chat:drop',
      cmd: '/chat def drop',
      title: '小心防空与侧翼空投/绕后！',
      desc: '预警敌军运输机或机动偷袭',
      search: '小心 防空 空投 绕后 偷袭',
      action: {kind: 'chat', text: '小心防空与侧翼空投/绕后！'},
    },
    {
      id: 'chat:detect',
      cmd: '/chat def detect',
      title: '需要反隐检测（扫描 / 眼虫 / 观察者）！',
      desc: '存在隐形/潜地敌军，呼叫反隐',
      search: '反隐 隐形 扫描 雷达 眼虫 叮当 幽灵 暗影',
      action: {kind: 'chat', text: '需要反隐检测（扫描 / 眼虫 / 观察者）！'},
    },
  ]

  const macro: SlashMenuItem[] = [
    {
      id: 'chat:expand',
      cmd: '/chat macro expand',
      title: '正在扩张新分矿，请协助掩护。',
      desc: '通报开矿运营阶段',
      search: '开矿 分矿 扩张 基地 expand',
      action: {kind: 'chat', text: '正在扩张新分矿，请协助掩护。'},
    },
    {
      id: 'chat:tech',
      cmd: '/chat macro tech',
      title: '正在攀升高级科技，暂避正面决战。',
      desc: '提示盟友稳守拖延时间',
      search: '攀科技 升级 发育 别急 tech',
      action: {kind: 'chat', text: '正在攀升高级科技，暂避正面决战。'},
    },
  ]

  return {
    id: 'root:chat',
    cmd: '/chat',
    title: '快捷战术对话',
    desc: '礼仪问候 · 进攻协同 · 防守预警 · 运营通报',
    search: 'chat 对话 快捷 短语 聊天 战术',
    action: {kind: 'folder', path: '/chat'},
    children: [
      {
        id: 'chat:folder:greet',
        cmd: '/chat greet',
        title: '礼仪与问候',
        desc: 'GL HF / GG / GG WP',
        search: 'greet 礼仪 问候 glhf gg',
        action: {kind: 'folder', path: '/chat greet'},
        children: greetings,
      },
      {
        id: 'chat:folder:atk',
        cmd: '/chat atk',
        title: '进攻与推进',
        desc: '总攻号令 · 集火目标 · 多线牵制',
        search: 'atk attack 进攻 总攻 推进 集火',
        action: {kind: 'folder', path: '/chat atk'},
        children: offense,
      },
      {
        id: 'chat:folder:def',
        cmd: '/chat def',
        title: '防守与反隐预警',
        desc: '呼叫支援 · 防空投绕后 · 呼叫反隐',
        search: 'def defend 防守 支援 空投 反隐',
        action: {kind: 'folder', path: '/chat def'},
        children: defense,
      },
      {
        id: 'chat:folder:macro',
        cmd: '/chat macro',
        title: '运营与节奏通报',
        desc: '扩张开矿 · 攀升科技',
        search: 'macro 运营 开矿 分矿 科技',
        action: {kind: 'folder', path: '/chat macro'},
        children: macro,
      },
    ],
  }
}

function buildPingTree(): SlashMenuItem {
  return {
    id: 'root:ping',
    cmd: '/ping',
    title: '战术脉冲信号',
    desc: '向鼠标指向或镜头中心发送三维光柱与小地图波纹',
    search: 'ping 信号 标记 脉冲 定位 alt',
    badgeTone: 'ping',
    action: {kind: 'folder', path: '/ping'},
    children: [
      {
        id: 'ping:alert',
        cmd: '/ping alert',
        title: '发出注意信号',
        desc: '黄色脉冲信标 · 提醒盟友关注该区域（Alt+左键）',
        search: 'alert 注意 信号 黄色 警告',
        badgeTone: 'ping',
        action: {kind: 'ping', pingKind: 'alert'},
      },
      {
        id: 'ping:attack',
        cmd: '/ping attack',
        title: '请求进攻 / 集火目标',
        desc: '红色脉冲信标 · 标记进攻点或集火方位（Alt+右键）',
        search: 'attack 进攻 集火 红色 攻击',
        badgeTone: 'ping-atk',
        action: {kind: 'ping', pingKind: 'attack'},
      },
      {
        id: 'ping:defend',
        cmd: '/ping defend',
        title: '请求协防此处',
        desc: '青色脉冲信标 · 呼叫盟友回防关键阵地',
        search: 'defend 协防 防守 回防 青色 保护',
        badgeTone: 'ping-def',
        action: {kind: 'ping', pingKind: 'defend'},
      },
    ],
  }
}

function buildChannelTree(ctx: SlashMenuContext): SlashMenuItem {
  return {
    id: 'root:channel',
    cmd: '/channel',
    title: '切换发言频道',
    desc: '所有人 / 同阵营盟友 / 指定玩家私聊（也可按 Tab 切换）',
    search: 'channel 频道 所有人 盟友 私聊 all allies whisper',
    action: {kind: 'folder', path: '/channel'},
    children: ctx.recipients.map(r => ({
      id: `chan:${r.key}`,
      cmd: r.scope === 'whisper' ? `/w ${r.targetName ?? ''}`.trim() : `/channel ${r.scope}`,
      title: r.badge,
      desc: r.key === ctx.activeRecipientKey
        ? '当前频道 · 选中后继续输入内容'
        : r.scope === 'allies'
          ? '仅同阵营盟友可见（Ctrl+Enter）'
          : r.scope === 'whisper'
            ? `一对一私密发送给 ${r.targetName ?? '目标'}`
            : '全场所有玩家可见（Shift+Enter）',
      search: `channel ${r.scope} ${r.badge} ${r.targetName ?? ''}`.toLowerCase(),
      badgeTone: r.tone,
      action: {kind: 'channel', recipientKey: r.key},
    })),
  }
}

function buildLogTree(): SlashMenuItem {
  return {
    id: 'root:log',
    cmd: '/log',
    title: '消息记录与屏蔽',
    desc: '打开 F11 完整通讯日志、定位历史信号或清空浮层',
    search: 'log f11 记录 历史 屏蔽 清空 mute clear',
    action: {kind: 'folder', path: '/log'},
    children: [
      {
        id: 'log:open',
        cmd: '/log open',
        title: '打开消息记录与玩家屏蔽（F11）',
        desc: '查看整局完整聊天、点击跳转信号位置、屏蔽指定席位',
        search: 'open log f11 消息记录 历史 屏蔽 squelch mute',
        action: {kind: 'log'},
      },
      {
        id: 'log:clear',
        cmd: '/clear',
        title: '清空本局对话记录',
        desc: '立即清除左下角对话浮层与本局消息列表',
        search: 'clear cls 清空 清除 刷屏',
        action: {kind: 'clear'},
      },
    ],
  }
}

function buildGmTree(ctx: SlashMenuContext): SlashMenuItem {
  const panelItems: SlashMenuItem[] = [
    {
      id: 'gm:show',
      cmd: '显示GM面板',
      title: '显示 GM 面板',
      desc: '展开右上角环境、兵种投放与电脑 AI 调试控制台',
      search: '显示gm面板 打开gm gm panel show',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '显示GM面板'},
    },
    {
      id: 'gm:hide',
      cmd: '隐藏GM面板',
      title: '隐藏 GM 面板',
      desc: '收起并隐藏右上角 GM 面板开关',
      search: '隐藏gm面板 关闭gm hide gm',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '隐藏GM面板'},
    },
    {
      id: 'gm:tutorial',
      cmd: '重看新手引导',
      title: '重看新手引导',
      desc: '重新启动左上角开局教学指引',
      search: '重看新手引导 教学 教程 tutorial',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '重看新手引导'},
    },
  ]

  const sceneItems: SlashMenuItem[] = [
    {
      id: 'scene:terrain',
      cmd: '美术场景',
      title: '美术场景 · 切换三维地表 / 白盒',
      desc: '在正式三维地形与坐标白盒之间无损切换',
      search: '美术场景 正式地表 切换地形 terrain scene',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '美术场景'},
    },
    {
      id: 'scene:whitebox',
      cmd: '坐标白盒',
      title: '坐标白盒 · 切回网格训练场',
      desc: '切回标准坐标网格白盒场景',
      search: '坐标白盒 白盒 whitebox grid',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '坐标白盒'},
    },
    {
      id: 'scene:clear',
      cmd: '晴天',
      title: '天气预览 · 晴天',
      desc: '切换三维地表为晴朗光照（不改变对战规则天气）',
      search: '晴天 clear weather',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '晴天'},
    },
    {
      id: 'scene:rain',
      cmd: '降雨',
      title: '天气预览 · 降雨',
      desc: '切换三维地表为暴雨与湿润反光表现',
      search: '降雨 下雨 雨天 rain weather',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '降雨'},
    },
    {
      id: 'scene:snow',
      cmd: '降雪',
      title: '天气预览 · 降雪',
      desc: '切换三维地表为积雪与落雪表现',
      search: '降雪 下雪 雪天 snow weather',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '降雪'},
    },
    {
      id: 'scene:sand',
      cmd: '沙尘暴',
      title: '天气预览 · 沙尘暴',
      desc: '切换三维地表为横贯战场的体积沙墙表现',
      search: '沙尘暴 沙墙 风沙 sand storm weather',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '沙尘暴'},
    },
    {
      id: 'scene:wind',
      cmd: '阵风',
      title: '天气预览 · 阵风',
      desc: '切换三维地表为强风草旗摆动表现',
      search: '阵风 强风 大风 wind weather',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '阵风'},
    },
  ]

  const cheatItems: SlashMenuItem[] = STARCRAFT_CHEATS.map(c => ({
    id: `cheat:${c.id}`,
    cmd: c.code,
    title: c.nameZh,
    desc: c.descZh,
    search: [c.code, c.nameZh, c.descZh, ...c.aliases].join(' ').toLowerCase(),
    badgeTone: 'gm' as const,
    action: {kind: 'cheat' as const, code: c.code},
  }))

  const quickTechItems: SlashMenuItem[] = [
    {
      id: 'tech:full',
      cmd: 'full tech',
      title: '全满科技（全技能 + 攻防 Lv.3）',
      desc: '一键解锁本阵营全部主动技能与满级攻防护盾',
      search: 'full tech all tech 全满科技 解锁全科技',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: 'full tech'},
    },
    {
      id: 'tech:skills',
      cmd: '全技能',
      title: '解锁全兵种技能（不改攻防）',
      desc: '立即完成本阵营全部兵种技能研发',
      search: '全技能 兵种技能 all skills',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '全技能'},
    },
    {
      id: 'tech:33',
      cmd: '满攻防',
      title: '满级攻防护盾 Lv.3',
      desc: '立即将本阵营武器、护甲与护盾升至 3 级',
      search: '3/3 max upgrades 满攻防 三攻三防',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '满攻防'},
    },
    {
      id: 'tech:instant',
      cmd: '秒完在研',
      title: '秒完当前建造与在研项目',
      desc: '立即完成场上正在施工的建筑与队列科技',
      search: 'instant finish 秒完在研 秒完建造',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '秒完在研'},
    },
    {
      id: 'tech:enemy',
      cmd: '敌方满科技',
      title: '敌方 AI 全满科技',
      desc: '为敌方电脑解锁全套技能与 Lv.3 攻防用于高压测试',
      search: 'enemy tech 敌方满科技',
      badgeTone: 'gm',
      action: {kind: 'cheat', code: '敌方满科技'},
    },
  ]

  const buildRaceTechChildren = (race: Sc2Race): SlashMenuItem[] => {
    const abilities = GM_TECH_ABILITIES
      .filter(a => a.race === race && gmAllowsUpgrade(a.id, ctx.roster))
      .map(a => ({
        id: `tech:ab:${a.id}`,
        cmd: a.aliases[0],
        title: `解锁 · ${a.nameZh}`,
        desc: `${a.unitZh} 专属科技`,
        search: [a.id, a.nameZh, a.unitZh, ...a.aliases].join(' ').toLowerCase(),
        badgeTone: 'gm' as const,
        action: {kind: 'cheat' as const, code: a.aliases[0]},
      }))
    const chains = GM_UPGRADE_CHAINS
      .filter(ch => ch.race === race)
      .map(ch => ({
        id: `tech:ch:${ch.key}`,
        cmd: ch.aliases[0],
        title: `${ch.nameZh} +1 级`,
        desc: '逐级提升该攻防/护盾研究等级',
        search: [ch.key, ch.nameZh, ...ch.aliases].join(' ').toLowerCase(),
        badgeTone: 'gm' as const,
        action: {kind: 'cheat' as const, code: ch.aliases[0]},
      }))
    return [...abilities, ...chains]
  }

  const raceOrder: Sc2Race[] = [
    ctx.race,
    ...(['terran', 'zerg', 'protoss'] as const).filter(r => r !== ctx.race),
  ]
  const raceNames: Record<Sc2Race, string> = {
    wc_human:'联盟科技', wc_orc:'兽人科技', wc_undead:'亡灵科技', wc_nightelf:'暗夜科技',
    terran: FACTIONS.terran + '单项科技',
    zerg: '异虫单项科技',
    protoss: '星灵单项科技',
  }

  const techTree: SlashMenuItem = {
    id: 'gm:folder:tech',
    cmd: '/gm tech',
    title: '科技与攻防解锁',
    desc: '一键满科技 · 满攻防 · 秒完在研 · 三族单项技能',
    search: 'tech 科技 技能 攻防 升级 兴奋剂 护盾',
    badgeTone: 'gm',
    action: {kind: 'folder', path: '/gm tech'},
    children: [
      ...quickTechItems,
      ...raceOrder.map(r => ({
        id: `gm:folder:tech:${r}`,
        cmd: `/gm tech ${r}`,
        title: `${raceNames[r]}${r === ctx.race ? '（当前阵营）' : ''}`,
        desc: '展开该阵营单项技能与攻防研究',
        search: `tech ${r} ${raceNames[r]}`,
        badgeTone: 'gm' as const,
        action: {kind: 'folder' as const, path: `/gm tech ${r}`},
        children: buildRaceTechChildren(r),
      })),
    ],
  }

  return {
    id: 'root:gm',
    cmd: '/gm',
    title: 'GM 调试与星际秘籍',
    desc: 'GM 控制台 · 地貌天气 · 经典秘籍 · 科技攻防',
    search: 'gm cheat scene tech 秘籍 调试 天气 面板 科技',
    badgeTone: 'gm',
    action: {kind: 'folder', path: '/gm'},
    children: [
      {
        id: 'gm:folder:panel',
        cmd: '/gm panel',
        title: 'GM 面板与教学引导',
        desc: '显示 / 隐藏 GM 面板、重看新手引导',
        search: 'panel gm 面板 教学 引导',
        badgeTone: 'gm',
        action: {kind: 'folder', path: '/gm panel'},
        children: panelItems,
      },
      {
        id: 'gm:folder:scene',
        cmd: '/gm scene',
        title: '地貌与天气预览',
        desc: '三维地表 / 坐标白盒 / 晴 · 雨 · 雪 · 沙尘暴 · 阵风',
        search: 'scene weather 地貌 地表 白盒 天气 晴 雨 雪 沙 风',
        badgeTone: 'gm',
        action: {kind: 'folder', path: '/gm scene'},
        children: sceneItems,
      },
      {
        id: 'gm:folder:cheat',
        cmd: '/gm cheat',
        title: '星际经典秘籍',
        desc: 'Show Me The Money · Black Sheep Wall · 无敌 · 极速建造…',
        search: 'cheat 星际 秘籍 作弊 矿 视野 无敌',
        badgeTone: 'gm',
        action: {kind: 'folder', path: '/gm cheat'},
        children: cheatItems,
      },
      techTree,
    ],
  }
}

export function buildSlashRootTree(ctx: SlashMenuContext): SlashMenuItem[] {
  const roots: SlashMenuItem[] = [
    buildChatTree(),
    buildPingTree(),
    buildChannelTree(ctx),
    buildLogTree(),
  ]
  if (!ctx.isRemote) {
    roots.push(buildGmTree(ctx))
  }
  return roots
}

function collectLeafItems(
  nodes: readonly SlashMenuItem[],
  trail: readonly string[] = [],
  out: SlashMenuItem[] = [],
): SlashMenuItem[] {
  for (const node of nodes) {
    if (node.children?.length) {
      collectLeafItems(node.children, [...trail, node.title], out)
    } else {
      out.push(
        trail.length
          ? {...node, groupLabel: trail.join(' / ')}
          : node,
      )
    }
  }
  return out
}

function normalizePath(raw: string): string {
  return '/' + raw.slice(1).trim().replace(/\s+/g, ' ').toLowerCase()
}

const SHORTCUT_ALIASES: Readonly<Record<string, string>> = {
  '/c': '/chat',
  '/p': '/ping',
  '/ch': '/channel',
  '/w': '/channel',
  '/cheat': '/gm cheat',
  '/cheats': '/gm cheat',
  '/scene': '/gm scene',
  '/weather': '/gm scene',
  '/tech': '/gm tech',
}

/**
 * Resolves the current `/...` input into either a hierarchical folder level
 * (with breadcrumbs & back-navigation) or a fuzzy-filtered command list.
 */
export function resolveSlashMenu(rawInput: string, ctx: SlashMenuContext): ResolvedSlashView | null {
  if (!rawInput.startsWith('/')) return null
  const roots = buildSlashRootTree(ctx)
  const hasTrailingSpace = /\s$/.test(rawInput)
  let norm = normalizePath(rawInput)
  if (SHORTCUT_ALIASES[norm] && hasTrailingSpace) {
    norm = SHORTCUT_ALIASES[norm]
  }

  if (norm === '/') {
    return {
      breadcrumb: [{label: '指令菜单', path: '/'}],
      parentPath: null,
      items: roots,
    }
  }

  // Walk down the deepest folder whose path matches `norm` or is a prefix of `norm + ' '`
  let currentList: readonly SlashMenuItem[] = roots
  const breadcrumb: Array<{label: string; path: string}> = [{label: '指令菜单', path: '/'}]
  let matchedFolder: SlashMenuItem | undefined
  let remainder = ''

  while (true) {
    const exact = currentList.find(
      item => item.action.kind === 'folder' && item.action.path.toLowerCase() === norm,
    )
    if (exact && exact.action.kind === 'folder' && exact.children) {
      // Only enter exact folder immediately when user typed trailing space or clicked/drilled into it;
      // otherwise if they are still typing `/gm` without space, show matching siblings unless exact drilled.
      if (hasTrailingSpace) {
        matchedFolder = exact
        breadcrumb.push({label: exact.title, path: exact.action.path + ' '})
        currentList = exact.children
        remainder = ''
      }
      break
    }
    const prefixFolder = currentList.find(
      item =>
        item.action.kind === 'folder' &&
        norm.startsWith(item.action.path.toLowerCase() + ' '),
    )
    if (prefixFolder && prefixFolder.action.kind === 'folder' && prefixFolder.children) {
      matchedFolder = prefixFolder
      breadcrumb.push({label: prefixFolder.title, path: prefixFolder.action.path + ' '})
      remainder = norm.slice(prefixFolder.action.path.length).trim()
      currentList = prefixFolder.children
      if (!remainder) break
      // Check if `norm` matches a deeper sub-folder!
      continue
    }
    remainder = matchedFolder ? remainder : norm.slice(1).trim()
    break
  }

  const parentPath = breadcrumb.length > 1
    ? breadcrumb[breadcrumb.length - 2].path
    : null

  if (!remainder) {
    return {
      breadcrumb,
      parentPath,
      items: currentList,
    }
  }

  const q = remainder.toLowerCase()
  const compact = q.replace(/\s+/g, '')

  // Filter direct children (folders + items) first, then deep leaves inside the current scope
  const directMatches = currentList.filter(item =>
    item.cmd.toLowerCase().includes(q) ||
    item.title.toLowerCase().includes(q) ||
    item.search.toLowerCase().includes(q) ||
    item.search.toLowerCase().replace(/\s+/g, '').includes(compact),
  )

  const deepPool = collectLeafItems(currentList)
  const seen = new Set(directMatches.map(i => i.id))
  const deepMatches = deepPool.filter(item => {
    if (seen.has(item.id)) return false
    const hay = `${item.cmd} ${item.title} ${item.desc} ${item.search}`.toLowerCase()
    return hay.includes(q) || hay.replace(/\s+/g, '').includes(compact)
  })

  return {
    breadcrumb,
    parentPath: matchedFolder ? (breadcrumb[breadcrumb.length - 2]?.path ?? '/') : '/',
    items: [...directMatches, ...deepMatches].slice(0, 10),
  }
}

export function renderSlashMenuHtml(view: ResolvedSlashView, activeIndex: number): string {
  const crumbsHtml = view.breadcrumb.map((c, idx) => {
    const isLast = idx === view.breadcrumb.length - 1
    if (isLast) return `<span class="slash-crumb current">${escapeChatHtml(c.label)}</span>`
    return `<button type="button" class="slash-crumb-btn" data-slash-nav="${escapeChatHtml(c.path)}">${escapeChatHtml(c.label)}</button><i class="slash-crumb-sep">/</i>`
  }).join('')

  const backBtn = view.parentPath
    ? `<button type="button" class="slash-back-btn" data-slash-nav="${escapeChatHtml(view.parentPath)}" title="返回上一级 (← / Backspace)">← 上级</button>`
    : ''

  if (!view.items.length) {
    return `<div class="slash-menu-head">
      <div class="slash-crumbs">${backBtn}${crumbsHtml}</div>
      <span class="slash-key-guide"><kbd>Backspace</kbd> 返回</span>
    </div>
    <div class="slash-empty">无匹配指令，继续输入可直接作为聊天发送或按 <kbd>Backspace</kbd> 返回</div>`
  }

  const clampedIdx = Math.max(0, Math.min(view.items.length - 1, activeIndex))
  const rowsHtml = view.items.map((item, idx) => {
    const isFolder = item.action.kind === 'folder'
    const activeCls = idx === clampedIdx ? ' active' : ''
    const toneCls = item.badgeTone ? ` tone-${item.badgeTone}` : ''
    const groupTag = item.groupLabel
      ? `<em class="slash-item-group">${escapeChatHtml(item.groupLabel)}</em>`
      : ''
    const rightArrow = isFolder
      ? `<span class="slash-item-chevron" aria-hidden="true">▸</span>`
      : `<span class="slash-item-run" aria-hidden="true">↵</span>`
    return `<button type="button" role="option" aria-selected="${idx === clampedIdx}" class="slash-item${activeCls}${toneCls}" data-slash-idx="${idx}">
      <code class="slash-item-cmd">${escapeChatHtml(item.cmd)}</code>
      <span class="slash-item-main">
        <b class="slash-item-title">${escapeChatHtml(item.title)}</b>
        ${groupTag}
        <small class="slash-item-desc">${escapeChatHtml(item.desc)}</small>
      </span>
      ${rightArrow}
    </button>`
  }).join('')

  return `<div class="slash-menu-head">
    <div class="slash-crumbs">${backBtn}${crumbsHtml}</div>
    <span class="slash-key-guide"><kbd>↑↓</kbd> 选择 · <kbd>Enter</kbd> 确认 · <kbd>Esc</kbd> 关闭</span>
  </div>
  <div class="slash-menu-list" role="listbox">${rowsHtml}</div>`
}
