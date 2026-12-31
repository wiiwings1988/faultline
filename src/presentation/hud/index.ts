import {isWc3Kind,isWc3Race,WC3_ROSTERS,WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import {isFactionBase} from '../../domain/shared.ts'
import {BattleClock, battleClockMarkup, timer, type ClockLighting} from './battle-clock.ts'
import {skinForRoster, raceTitle} from '../roster.ts'
import {allyColorModeTip, getAllyColorMode, syncTeamPaletteFrame} from '../team-palette.ts'
import {crosscraftHelp, factionHud, heroRail, renderBagSlots, updateGroupHealth, updateHeroRail, wcPortrait} from './warcraft.ts'
import type {ConsoleView as HudView} from '../console.ts'
import {
  D, HZ, didViewerWin, isEnemyOfViewer, isOwnedByViewer, military, viewerTeamOf,
  type HotkeyPreset, type Kind, type MatchRules, type RosterMode, type Sc2Race,
} from '../../domain/shared.ts'
import type {ChatChannelScope, UiAudioSettings} from '../../application/contracts.ts'
import {isUiHover, isUiLevel, uiSoundLevels} from '../ui/shared/audio.ts'
import {
  isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, isSc2ZergKind, SC2_SCALE, SC2_ABILITIES,
} from '../../units/sc2-terran.ts'
import {sc2DataUnitForKind} from '../../units/sc2-gamedata.generated.ts'
import {MISSILE_PODS} from '../../units/missile-pods.ts'
import {ANVIL} from '../../units/anvil.ts'
import {GHOST} from '../../units/ghost.ts'
import {Housing} from './housing.mjs'
import {Communications, type RadioOptions} from './communications.ts'
import {CommandDeck, key} from './controls.ts'
import {icon, unitName} from './icons.ts'
import {ProductionPanel} from './production.ts'
import {dispatchStatus} from './dispatch.ts'
import {glyph, stamps} from './glyphs.ts'
import {Inspector, selectedHudEntity} from './inspector.ts'
import {Radar, type MapInput} from './radar.ts'
import {AmbushEdges} from './ambush.ts'
import {WeatherReadout} from './weather.ts'
import {TutorialPanel, type TutorialOptions} from './tutorial.ts'
import {CampaignHud} from './campaign-hud.ts'
import {
  BattleChatFeed,
  buildChatRecipients,
  defaultRecipientKeyForMatch,
  renderChatLogModal,
  type ChatLogFilter,
  type ChatRecipientOption,
} from './chat.ts'
import {
  renderSlashMenuHtml,
  resolveSlashMenu,
  type ResolvedSlashView,
  type SlashActionPayload,
} from './slash-menu.ts'
import {v19UiArt} from '../ui/shared/v19-art.ts'
import {raceCrests} from '../ui/shared/race-crests.ts'
import {syncBattleCursorTheme} from '../ui/shared/cursors.ts'
import {installV19Foundry} from '../ui/shared/v19-foundry.ts'
import {
  getSupportedDisplayResolutions,
  graphicsQuality,
  parseResolutionId,
  resolveActiveResolutionId,
  GRAPHICS_PRESETS,
  isGraphicsQualityMode,
} from '../quality.ts'
import {GraphicsGuardOverlay} from '../ui/shared/graphics-guard.ts'

const shell = `${stamps}
<header class="hud-top">
  <div class="hud-port">
    ${key('battle-menu', '菜单', '打开对局菜单', '菜单')}
    ${key('start', '开始演练', 'Enter　开始演练', glyph('start') + '开始')}
    ${key('freeze', '暂停', '暂停对局，保留战场画面', glyph('pause') + '暂停')}
  </div>
  <aside class="hud-weather" aria-label="战场天气与移速" hidden></aside>
  <div class="hud-bank telemetry">
    ${battleClockMarkup}
    <span id="hud-money-box" data-tip="晶矿 / 辉晶储量">${glyph('mineralCluster')}<b id="hud-money"></b></span>
    <span id="hud-gas-box" data-tip="高能瓦斯储量" hidden>${glyph('gasCells')}<b id="hud-gas">0</b></span>
    <span id="hud-pop-box" data-tip="已用人口 / 上限">${glyph('capacity')}<b id="hud-pop"></b></span>
    <span id="hud-upkeep" hidden></span>
  </div>
</header>
<aside class="hud-message" role="status"></aside>
<aside class="hud-chat-feed" aria-live="polite" aria-label="局内实时对话流" hidden></aside>
<form class="hud-cheat-bar" aria-label="局内对话与指令栏" autocomplete="off" hidden>
  <div class="hud-cheat-suggest hud-slash-menu" aria-label="多级斜杠指令菜单" hidden></div>
  <div class="hud-cheat-row">
    <button type="button" class="cheat-tag chat-channel-btn" data-chat-cycle="1" data-tone="all" title="点击或按 Tab 切换发言频道">[所有人]</button>
    <input class="hud-cheat-input" type="text" maxlength="200" autocomplete="off" autocapitalize="off" spellcheck="false"
      placeholder="输入消息或秘籍，按 / 呼出指令菜单…" aria-label="输入局内对话、斜杠指令或星际秘籍">
    <div class="chat-bar-tools">
      <button type="button" class="chat-bar-micro-btn" data-chat-slash="1" title="多级快捷对话、信号与 GM 指令菜单 (/)">/</button>
      <button type="button" class="chat-bar-micro-btn chat-gm-micro" data-cheat-pill="显示GM面板" title="打开 GM 调试面板">GM</button>
      <button type="button" class="chat-bar-micro-btn" data-chat-open-log="1" title="消息记录与玩家屏蔽 (F11)">F11</button>
    </div>
  </div>
</form>
<nav class="hud-left-rail" aria-label="战场全局快捷栏" hidden></nav>
<nav class="extra-groups"></nav>
<footer class="hud-deck">
  <canvas class="housing" aria-hidden="true"></canvas>
  <canvas class="housing-fg" aria-hidden="true"></canvas>
  <div class="radar glass"><canvas id="minimap" aria-label="战术小地图" data-tip="左键定位镜头　右键下令"></canvas></div>
  <div class="radar-rail" aria-label="小地图战术控件">
    <button type="button" class="radar-rail-btn" data-slot="ping" data-action="radar:ping" aria-label="战术信号"
      data-tip="战术信号（Alt+G / Alt+点击）· 点击后左键点选小地图或战场发送信号，右键或 Esc 取消">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.8 4.8a10.2 10.2 0 0 0 0 14.4M19.2 4.8a10.2 10.2 0 0 1 0 14.4"/></svg>
    </button>
    <button type="button" class="radar-rail-btn active" data-slot="terrain" data-action="radar:terrain" aria-label="地形显示"
      data-tip="切换小地图地形与林木图层显隐（当前：显示地形）">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18.5 9.5 7.5l4.2 7.2 2.3-3.7 5 7.5Z"/></svg>
    </button>
    <button type="button" class="radar-rail-btn" data-slot="allies" data-ally-mode="0" data-action="radar:allies" aria-label="敌我颜色"
      data-tip="切换敌我高对比颜色（Alt+A / Alt+F）· 当前：标准玩家队色">
      <svg viewBox="0 0 24 24" aria-hidden="true" class="allies-dots"><circle cx="12" cy="6.8" r="3.1" class="dot-ally"/><circle cx="7.2" cy="15.8" r="3.1" class="dot-self"/><circle cx="16.8" cy="15.8" r="3.1" class="dot-foe"/></svg>
    </button>
  </div>
  <nav class="hud-groups"></nav>
  <div class="inspector"></div>
  <div class="radio">
    <div class="glass"><canvas aria-label="前线通讯员"></canvas></div>
    <span class="pilot-light"></span><div class="readout">前线通讯</div>
  </div>
  <div class="hud-inventory" aria-label="随身物品栏" data-covered="1" hidden></div>
  <div class="hud-actions"></div>
  <div class="quick-queue"></div>
  <div class="factory-dock"></div>
</footer>
<aside class="factory-panel" aria-label="生产调度"></aside>
<div class="hud-tip" role="tooltip" hidden></div>
<div class="hud-modal" hidden></div>
<div class="hud-guard-host" hidden></div>`

const legacyHelp = [
  ['目标', '保住至少一座己方中枢，摧毁东北方敌军中枢。'],
  ['选取', '左键点选或框选，Shift 增选，Alt 框选保留采掘车。'],
  ['下令', '右键移动、攻击或采矿，Shift 追加，A 攻击移动，S 停步，D 坚守。'],
  ['编队', 'Ctrl + 数字保存，按数字选组，再按一次定位。'],
  ['建造', 'F3 选采掘车，Q 供能塔，W 铸造厂，E 哨戒塔，R 指挥中枢。'],
  ['生产', 'F4 选铸造厂，Q 铁卫，W 游隼，E 火蝠。游隼需要供能塔。'],
  ['调度', '轻按 B 开关面板。按住 B，1–4 选建筑，Q/W/E 加造，松开返回战斗。'],
  ['火蝠', 'F1 选火蝠，Q 后左键锁向，右键移动，再按 Q 停火。满热强制散热。'],
  ['镜头', '中键拖动或方向键平移，滚轮缩放。V 到敌营，J 到交战区。'],
  ['时间', 'P 暂停。发出首条命令也可启动演练。'],
  ['对话与信号', 'Enter 打开对话（Shift+Enter 所有人 / Ctrl+Enter 盟友 / Tab 切频道），F11 查看消息记录与屏蔽，Alt + 点击发送战术信号。'],
  ['秘籍', '单机在 Enter 对话框直接输入「显示GM面板」或 show me the money、black sheep wall 等经典秘籍即可生效。'],
].map(([title, text]) => '<dt>' + title + '</dt><dd>' + text + '</dd>').join('')

function buildSc2Help(race: Sc2Race, preset: HotkeyPreset, roster: RosterMode): string {
  const isStd = preset === 'standard'
  const stance = isStd ? 'V' : 'B'
  const mixedPack = isStd ? 'Z' : 'Shift+B'
  const heavy = unitName('sc2_marauder', roster)
  const presetName = isStd ? '方案 B · 星际 II 标准' : '方案 A · 左手分区（默认）'
  const presetHint = `${presetName}。按 F10 在暂停终端切换方案。混编按 Tab 切换兵种，键位看当前指令卡。`
  const orders = isStd
    ? 'A 攻击移动 / M 移动 / S 停止 / H 坚守 / P 巡逻。'
    : 'Q 移动 / W 停止 / E 坚守 / R 巡逻 / T 攻击移动。指令卡自上而下为 Q W E R T、A S D F G、Z C V B N，X 取消。'
  const mixedHint = '混选时若正反操作同键，按 Shift 加原键执行反向操作。'
  if (race === 'zerg') {
    return [
      ['当前键位', presetHint],
      ['战斗指令', orders + mixedHint],
      ['胜负目标', '铺展菌毯并孵化虫群吞噬矿脉，摧毁敌方全部建筑即可获胜。'],
      ['工蜂变异', isStd
        ? '工蜂支持自动续采（建造完毕或停步后自动回矿/补气）。B 基础建筑（H 孵化场 / E 萃取场 / S 分裂池 / V 进化腔 / R 蟑螂巢 / B 毒爆巢 / C 脊针 / A 孢子），V 高级建筑。'
        : '工蜂支持自动续采（建造完毕或停步后自动回矿/补气）。Z 基础建筑、C 高级建筑，A 采集，X 返回。'],
      ['主巢孵化', isStd
        ? '选中孵化场后，S 选幼虫，Q 产虫后，P 王虫提速，L 升虫穴或虫巢。幼虫变异用 D 工蜂 / V 王虫 / Z 跳虫 / R 蟑螂 / H 刺蛇 / T 飞龙 / C 腐化 / A 百生兽 / F 感染 / E 飞蛇 / U 雷兽。'
        : '选中孵化场后，Q 选幼虫，W 产虫后，A 王虫提速，Z 升虫穴或虫巢。幼虫按指令卡键位变异。~ 调度台「孵化场」页同时列出幼虫变异和虫后生产。'],
      ['虫后与技能', isStd
        ? '虫后 V 注卵 / C 铺菌毯瘤 / T 输血。跳虫和刺蛇 E 变异，蟑螂 V 变破坏者，破坏者 C 胆汁，感染者 F 真菌，飞蛇 D 绑架 / B 毒云。'
        : '虫后 C 注卵 / Z 铺菌毯瘤 / V 输血。破坏者 Z 胆汁，感染者 C 真菌，飞蛇 C 绑架 / V 毒云。'],
      ['王虫与眼虫', isStd
        ? '王虫 V 变眼虫，D 卸载。王虫和眼虫均按 B 开始或停止铺毯。'
        : '王虫 Z 变眼虫，C 开始或停止铺毯，B 卸载。'],
      ['左侧编队与空格', '左侧上方是生产调度和基地，下方只显示已编组的部队。Ctrl + 数字保存编队，点击头像选组，再点定位。空格回看交战位置与盟友战术信号。'],
      ['玩家对话与信号', 'Enter 打开聊天（Shift+Enter 所有人 / Ctrl+Enter 盟友 / Tab 切频道与私聊），F11 打开消息记录与玩家屏蔽，Alt + 点击地面或小地图向盟友发脉冲信号。'],
      ['星际秘籍', '单机在 Enter 聊天框输入「显示GM面板」或 show me the money、black sheep wall、operation cwal、power overwhelming 等经典秘籍即可生效。'],
    ].map(([title, text]) => '<dt>' + title + '</dt><dd>' + text + '</dd>').join('')
  }
  if (race === 'protoss') {
    return [
      ['当前键位', presetHint],
      ['战斗指令', orders + mixedHint],
      ['胜负目标', '构筑水晶塔灵能矩阵折跃星灵大军，摧毁敌方全部建筑即可获胜。'],
      ['探机折跃', isStd
        ? '探机放下折跃信标后自动回矿续采：B 基础建筑（N 枢纽 / E 水晶塔 / A 同化炉 / G 传送门 / F 锻炉 / Y 控制核心 / C 光子炮台），V 高级建筑。'
        : '探机放下折跃信标后自动回矿续采：Z 基础建筑、C 高级建筑，A 采集，X 返回。'],
      ['折跃与星舰', isStd
        ? '传送门：Z 狂热者 / S 追猎者 / E 哨兵 / H 使徒 / T 高阶圣堂 / D 暗影圣堂（G/M 切换折跃门）；星灵枢纽 C 星空加速。'
        : '按各生产建筑的格位训练部队。传送门 Z 切换折跃门，星灵枢纽 Z 星空加速。'],
      ['灵能施法', isStd
        ? '追猎者 B 闪烁，哨兵 G 守护盾，干扰者 V 净化新星。高阶圣堂 T 灵能风暴 / F 反馈。高阶和暗影圣堂均按 C 合体。'
        : '追猎者 Z 闪烁，哨兵 C 守护盾，干扰者 Z 净化新星。高阶圣堂 C 灵能风暴 / Z 反馈。高阶和暗影圣堂均按 B 合体。'],
      ['折跃棱镜', isStd ? 'E 切换运输与相位模式，两种模式均按 D 卸载。' : 'Z 展开相位模式，C 切回运输模式，B 卸载。'],
      ['左侧编队与空格', '左侧上方是生产调度和基地，下方只显示已编组的部队。Ctrl + 数字保存编队，点击头像选组，再点定位。空格回看交战位置与盟友战术信号。'],
      ['玩家对话与信号', 'Enter 打开聊天（Shift+Enter 所有人 / Ctrl+Enter 盟友 / Tab 切频道与私聊），F11 打开消息记录与玩家屏蔽，Alt + 点击地面或小地图向盟友发脉冲信号。'],
      ['星际秘籍', '单机在 Enter 聊天框输入「显示GM面板」或 show me the money、black sheep wall、operation cwal、power overwhelming 等经典秘籍即可生效。'],
    ].map(([title, text]) => '<dt>' + title + '</dt><dd>' + text + '</dd>').join('')
  }
  return [
    ['当前键位', presetHint],
    ['战斗指令', orders + mixedHint],
    ['胜负目标', '采集晶矿与高能瓦斯扩张基地，摧毁敌方全部建筑即可获胜。'],
    ['SCV 基建', isStd
      ? 'SCV 建造与维修完毕后自动回矿/补气：B 基础建筑（C 基地 / S 补给站 / R 精炼厂 / B 兵营 / E 工程站 / U 地堡 / T 防空塔），V 高级建筑，R 维修，G 采集。'
      : 'SCV 建造与维修完毕后自动回矿/补气：Z 基础建筑、C 高级建筑，A 采集，V 维修，N 暂停施工。'],
    ['产兵与挂件', isStd
      ? `兵营 A 枪兵 / F 火蝠 / R 死神 / D ${heavy} / G 幽灵` + (roster === 'custom' ? ' / E 医护' : '') + '。底排 Z 加挂科技实验室、C 反应堆、L 起飞降落。基地 B 升星轨、P 升行星要塞。要塞 S 造 SCV，Shift+S 停止。'
      : `兵营、重工、星港按卡片键位产兵。底排 Z 科技实验室、C 反应堆、B 起飞降落。基地 R 升星轨、T 升要塞。星轨 V 扫描、Z 矿骡、C 补给。`],
    ['兵营实验室', (isStd
      ? roster === 'custom' ? '点选挂件研发 T 兴奋剂、S 战斗护盾。J 飞羽系统需星港。' : '点选挂件研发 T 兴奋剂、S 战斗护盾、V 震撼弹。'
      : '点选科技实验室，Q 兴奋剂、W 战斗护盾、E ' + (roster === 'custom' ? '飞羽系统（需星港）。' : '震撼弹。') + '研究完成后，其他项目键位不变。')],
    ...(roster === 'custom' ? [[`${MISSILE_PODS.name} 04A`, `在兵营加挂科技实验室后训练。${MISSILE_PODS.erosionTip}停步锁定地面目标，双舱用 ${MISSILE_PODS.open} 秒展开，左右各发一枚反甲导弹。中途移动会取消尚未发射的导弹。脱战后保持展开 ${MISSILE_PODS.hold} 秒，便于短距离换位。`]] : []),
    ...(roster === 'custom' ? [['幽灵 01A', `按 ${stance} 后左键定向，卧倒后自动狙击可见生物。再次按 ${stance} 或移动可收架。站卧混选时 ${stance} 部署、${mixedPack} 收架。小地图菱形标出己方幽灵，虚线扇形表示预览或部署中，实线表示已警戒。遇袭方前两枪看屏边橙色箭头，第三枪起箭头变红，小地图红色虚线圈提示大致范围。`]] : []),
    ['战术技能', isStd
      ? `${roster === 'custom' ? '火蝠 Q 平推，医护 E 治疗。' : '火蝠、'}枪兵和${heavy} T 兴奋剂。幽灵 R 狙击 / E EMP / C 隐形。`
      : `${roster === 'custom' ? '火蝠 Z 平推，医护 Z 治疗。' : '火蝠、'}枪兵和${heavy} Z 兴奋剂。幽灵 Z 狙击 / C EMP / V 隐形。`],
    ['机械与空军', isStd
      ? '坦克和解放者 E 部署 / D 收起，寡妇雷 E 潜地 / D 起身，维京 D 降落 / E 起飞，运输机 B 推进 / D 卸载。'
      : '坦克、维京和解放者用 Z 或 C 切换形态。寡妇雷 C 潜地、V 起身。运输机 C 推进 / B 卸载。'],
    ['左侧编队与空格', '左侧上方是生产调度和基地，下方只显示已编组的部队。Ctrl + 数字保存编队，点击头像选组，再点定位。空格回看交战位置与盟友战术信号。'],
    ['玩家对话与信号', 'Enter 打开聊天（Shift+Enter 所有人 / Ctrl+Enter 盟友 / Tab 切频道与私聊），F11 打开消息记录与玩家屏蔽，Alt + 点击地面或小地图向盟友发脉冲信号。'],
    ['星际秘籍', '单机在 Enter 聊天框输入「显示GM面板」或 show me the money、black sheep wall、operation cwal、power overwhelming 等经典秘籍即可生效。'],
  ].map(([title, text]) => '<dt>' + title + '</dt><dd>' + text + '</dd>').join('')
}

function resolveActiveRace(v: HudView): Sc2Race {
  if (v.scenario !== 'sc2') return 'terran'
  if (v.frame.playerRace) return v.frame.playerRace
  if (v.playerRace) return v.playerRace
  const selfTeam = viewerTeamOf(v.frame)
  const allies = v.frame.entities.filter(e => e.team === selfTeam)
  const base = allies.find(e=>isFactionBase(e.kind))
  if (base && isWc3Kind(base.kind)) {
    const race = WC3_UNIT_SPECS[base.kind].race
    if (race) return race
  }
  if (allies.some(e => isSc2ZergKind(e.kind))) return 'zerg'
  if (allies.some(e => isSc2ProtossKind(e.kind))) return 'protoss'
  return 'terran'
}

const legacyUnitRoster: readonly Kind[] = ['worker', 'striker', 'ranger', 'firebat']
const legacyFacilityRoster: readonly Kind[] = ['hq', 'bay', 'relay', 'turret']

function mapTitle(map: HudView['frame']['map'], custom?: string): string {
  if (custom) return custom
  if (map === 'lab') return '地貌测试 · 丛林与工业区'
  return map === 'local' ? '本地导入地图' : map === 'ashes' ? '灰烬之地（训练场）' : map === 'storm' ? '风暴矿脊' : map === 'coastal' ? '断潮矿湾' : '原训练矿区'
}

const PAUSE_TAB_ICONS: Record<'controls' | 'audio' | 'graphics', string> = {
  controls: `<svg viewBox="0 0 20 20" class="pause-tab-ico" aria-hidden="true"><rect x="2" y="4.5" width="16" height="11" rx="1.5"/><path d="M5.2 8h1.6m2.4 0h1.6m2.4 0h1.6M5.2 11.8h9.6"/></svg>`,
  audio: `<svg viewBox="0 0 20 20" class="pause-tab-ico" aria-hidden="true"><path d="M3 7.5h3.4L11 3.8v12.4l-4.6-3.7H3z"/><path d="M14.2 7.2a4.2 4.2 0 0 1 0 5.6M16.4 4.8a7.4 7.4 0 0 1 0 10.4"/></svg>`,
  graphics: `<svg viewBox="0 0 20 20" class="pause-tab-ico" aria-hidden="true"><rect x="2.2" y="3.2" width="15.6" height="10.4" rx="1.4"/><path d="M7 16.8h6M10 13.6v3.2"/></svg>`,
}

type PauseTabId = 'controls' | 'audio' | 'graphics'

class Dialog {
  private root: HTMLElement
  private current = ''
  private tab: 'summary' | 'units' = 'summary'
  private pauseTab: PauseTabId = 'controls'
  private chatFilter: ChatLogFilter = 'all'
  private lastView?: HudView
  private readonly uiAudio?: UiAudioSettings
  private readonly onInlineChat: (text: string, scope: ChatChannelScope, targetTeam?: number) => void
  constructor(
    root: HTMLElement,
    onInlineChat: (text: string, scope: ChatChannelScope, targetTeam?: number) => void,
    uiAudio?: UiAudioSettings,
  ) {
    this.root = root
    this.onInlineChat = onInlineChat
    this.uiAudio = uiAudio
  }
  get currentView(): HudView | undefined { return this.lastView }
  setTab(next: 'summary' | 'units'): void {
    if (this.tab === next) return
    this.tab = next
    this.current = ''
    if (this.lastView) this.render(this.lastView)
  }
  setPauseTab(next: PauseTabId): void {
    if (this.pauseTab === next) return
    this.pauseTab = next
    this.current = ''
    if (this.lastView) this.render(this.lastView)
  }
  setChatFilter(next: ChatLogFilter): void {
    if (this.chatFilter === next) return
    this.chatFilter = next
    this.current = ''
    if (this.lastView) this.render(this.lastView)
  }
  refreshSettings(): void {
    this.current = ''
    if (this.lastView) this.render(this.lastView)
  }

  render(v: HudView): void {
    this.lastView = v
    const {modal, frame, scenario, skinMode} = v
    if (!modal) {
      this.tab = 'summary'
      this.pauseTab = 'controls'
      this.chatFilter = 'all'
    }
    if (modal === 'end' && frame.campaign?.outcome) {
      this.current = 'camp-end'
      this.root.hidden = true
      this.root.replaceChildren()
      return
    }
    const activeRace = resolveActiveRace(v)
    const preset: HotkeyPreset = v.hotkeyPreset ?? 'grid'
    const roster = frame.rosterMode ?? v.rosterMode
    const qSnap = modal === 'pause' ? graphicsQuality.snapshot() : null
    const qSig = qSnap
      ? [
          this.pauseTab,
          this.uiAudio?.level,
          qSnap.mode,
          qSnap.effectiveTier,
          qSnap.hasOverrides ? 1 : 0,
          qSnap.autoDowngraded ? 1 : 0,
          qSnap.safeBootRecovered ? 1 : 0,
          qSnap.overrides.resolution ?? '',
          qSnap.profile.maxWidth,
          qSnap.profile.renderScale,
          qSnap.profile.shadows ? 1 : 0,
          qSnap.profile.postDetail,
          qSnap.profile.weatherParticleScale,
          qSnap.profile.lowVram ? 1 : 0,
        ].join(',')
      : ''
    const chatLogSig = modal === 'chat-log'
      ? [
          this.chatFilter,
          v.chatEntries?.length ?? 0,
          v.chatEntries?.[v.chatEntries.length - 1]?.id ?? 0,
          v.mutedTeams ? [...v.mutedTeams].join(',') : '',
          frame.players?.map(p => `${p.team}:${p.name}`).join('|') ?? '',
        ].join('#')
      : ''
    const sig = modal ? [
      modal, this.tab, qSig, chatLogSig, activeRace, frame.rules, roster, preset, v.voiceLang, v.muted, v.speed,
      frame.winner, modal === 'end' ? frame.tick : '', scenario, skinMode, !!v.surrendered, v.mapName,
      v.syncMode ?? '', v.transport ?? '', !!v.canSwitchSyncMode, !!v.syncSwitching, v.desyncWarning ?? '',
      frame.gas !== undefined ? 'g' : '',
    ].join(':') : ''
    if (sig === this.current) return
    this.current = sig
    this.root.hidden = !modal
    this.root.classList.toggle('freeze-shield', modal === 'freeze')
    if (!modal || modal === 'freeze') { this.root.replaceChildren(); return }
    if (modal === 'chat-log') {
      renderChatLogModal(this.root, v, activeRace, this.chatFilter, this.onInlineChat)
      return
    }
    const swap = scenario === 'training' ? '切换至标准开局' : scenario === 'classic' ? '切换至星际 II 人族' : '切换至训练场 01'
    if (modal === 'help') {
      const manualHtml = scenario === 'sc2'
        ? (isWc3Race(activeRace) || frame.rules==='warcraft'
          ? crosscraftHelp(activeRace, frame.rules==='warcraft', preset)
          : buildSc2Help(activeRace, preset, roster))
        : legacyHelp
      const manualTitle = isWc3Race(activeRace) ? raceTitle(activeRace,roster)+'战术手册' : activeRace === 'zerg' ? '虫群进化与战术手册' : activeRace === 'protoss' ? '卡拉星灵战术法典' : '战地指挥手册'
      this.root.innerHTML = `<section role="dialog" aria-modal="true" class="pause-dialog v19-boiler-hazard" data-race="${activeRace}" aria-label="指挥手册">
        <div class="v19-modal-titleplate v19-plate-box"><h2>${manualTitle}</h2></div>
        <div class="pause-crt v19-crt"><dl class="hud-help-dl">${manualHtml}</dl></div>
        <div class="pause-grid">
          <div class="v19-hazard-collar">
            ${key('close', '返回战场', 'Esc / F12　返回战场', '返回战场', 'v19-btn amber')}
          </div>
          ${key('scenario', swap, '更改阵容会重开本局', swap, 'v19-btn')}
        </div>
      </section>`
      return
    }
    if (modal === 'pause') {
      const pauseTitle = isWc3Race(activeRace) ? factionHud(activeRace)!.title+' · 暂停' : activeRace === 'zerg' ? '主巢意识 · 暂停' : activeRace === 'protoss' ? '星灵枢纽 · 暂停' : '战术终端 · 暂停'
      const qs = qSnap ?? graphicsQuality.snapshot()
      const qp = qs.profile
      const qWeatherLite = qp.weatherParticleScale <= 0.45 && !qp.snowTracks && !qp.vegetation
      const resOptions = getSupportedDisplayResolutions()
      const activeResId = resolveActiveResolutionId(qs, resOptions)
      const resOptionsHtml = resOptions
        .map(o => `<option value="${o.id}"${o.id === activeResId ? ' selected' : ''}>${escapeText(o.label)}</option>`)
        .join('')
      const segBtn = (action: string, label: string, tip: string, active: boolean) =>
        key(action, label, tip, label, 'pause-sg-btn' + (active ? ' active' : ''))
      const tabActive = (id: PauseTabId) => this.pauseTab === id
      const paneAttr = (id: PauseTabId) =>
        tabActive(id) ? 'class="pause-tab-pane active"' : 'class="pause-tab-pane" aria-hidden="true" inert'

      const controlsPane = `<div ${paneAttr('controls')} aria-label="操作设置">
          ${scenario === 'sc2' ? `<div class="pause-sg-row">
            <div class="pause-sg-label"><b>快捷键方案</b></div>
            <div class="pause-sg-seg">
              ${segBtn('hotkey:grid', '左手分区', '切换为左手分区方案', preset === 'grid')}
              ${segBtn('hotkey:standard', '星际标准', '切换为星际标准方案', preset === 'standard')}
            </div>
          </div>` : ''}
          <div class="pause-sg-row">
            <div class="pause-sg-label"><b>指挥手册</b></div>
            ${key('help', '打开指挥手册', '查看完整兵种操作与快捷键指南', scenario === 'sc2' ? '查看手册 · F12' : '查看手册 · H', 'pause-sg-action')}
          </div>
          <div class="pause-sg-row">
            <div class="pause-sg-label"><b>消息记录</b></div>
            ${key('chat-log', '打开消息记录', '查看整局对话、战术信号记录与屏蔽玩家设置', '查看记录 · F11', 'pause-sg-action')}
          </div>
        </div>`

      const audioPane = `<div ${paneAttr('audio')} aria-label="音频设置">
          <div class="pause-sg-row">
            <div class="pause-sg-label"><b>全局音效与音乐</b></div>
            <div class="pause-sg-seg">
              ${segBtn('pause-set-mute:true', '静音', '关闭全局音效、配乐与单位语音', Boolean(v.muted))}
              ${segBtn('pause-set-mute:false', '开启', '开启全局音效、配乐与单位语音', !v.muted)}
            </div>
          </div>
          ${this.uiAudio ? `<div class="pause-sg-row">
            <div class="pause-sg-label"><b>界面音效</b></div>
            <div class="pause-sg-seg">
              ${uiSoundLevels.map(({id, label}) =>
                segBtn('pause-ui-volume:' + id, label, '界面音效 · ' + label, this.uiAudio?.level === id)).join('')}
            </div>
          </div>` : ''}
          ${scenario === 'sc2' ? `<div class="pause-sg-row">
            <div class="pause-sg-label"><b>单位语音语言</b></div>
            <div class="pause-sg-seg">
              ${segBtn('pause-set-voice:en', '英文原声', '切换三族单位与指挥官语音为英文原声', v.voiceLang === 'en')}
              ${segBtn('pause-set-voice:zh', '中文配音', '切换三族单位与指挥官语音为中文配音', v.voiceLang === 'zh')}
            </div>
          </div>` : ''}
        </div>`

      const graphicsPane = `<div ${paneAttr('graphics')} aria-label="图像设置">
          ${qs.safeBootRecovered ? '<div class="pause-sg-recover-note">检测到上次高配置启动异常，已自动恢复本机推荐画质</div>' : ''}
          <div class="pause-sg-row pause-quality-presets">
            <div class="pause-sg-label"><b>画质预设</b>${qs.hasOverrides ? '<em class="pause-sg-tag">自定义</em>' : qs.mode === 'auto' ? `<em class="pause-sg-tag note">${qp.label}</em>` : ''}</div>
            <div class="pause-sg-seg">
              ${GRAPHICS_PRESETS.map(({id, label, tip}) => segBtn('quality-mode:' + id, label, tip, qs.mode === id && !qs.hasOverrides)).join('')}
            </div>
          </div>
          <div class="pause-sg-row">
            <div class="pause-sg-label"><b>分辨率</b></div>
            <select class="pause-sg-select" data-action="quality-res" aria-label="分辨率">${resOptionsHtml}</select>
          </div>
          <div class="pause-sg-grid2">
            <div class="pause-sg-row">
              <div class="pause-sg-label"><b>实时阴影</b></div>
              <div class="pause-sg-seg">
                ${segBtn('quality-set:shadows:false', '关', '关闭实时太阳阴影', !qp.shadows)}
                ${segBtn('quality-set:shadows:true', '开', '开启实时太阳阴影', qp.shadows)}
              </div>
            </div>
            <div class="pause-sg-row">
              <div class="pause-sg-label"><b>后处理特效</b></div>
              <div class="pause-sg-seg">
                ${segBtn('quality-set:postDetail:0', '精简', '跳过泛光、AO 与水镜反射', qp.postDetail <= 0.5)}
                ${segBtn('quality-set:postDetail:1', '完整', '完整 HDR 泛光、AO 与水镜', qp.postDetail > 0.5)}
              </div>
            </div>
            <div class="pause-sg-row">
              <div class="pause-sg-label"><b>天气与植被</b></div>
              <div class="pause-sg-seg">
                ${segBtn('quality-set:weatherLite:true', '极简', '精简雨雪粒子与沙暴体积，关闭雪迹与默认草旗', qWeatherLite)}
                ${segBtn('quality-set:weatherLite:false', '标准', '标准天气粒子与植被', !qWeatherLite)}
              </div>
            </div>
            <div class="pause-sg-row">
              <div class="pause-sg-label"><b>贴图画质</b></div>
              <div class="pause-sg-seg">
                ${segBtn('quality-set:lowVram:true', '标清', '锁定标清基础贴图以降低内存占用', qp.lowVram)}
                ${segBtn('quality-set:lowVram:false', '高清', '启用高清贴图流式升档', !qp.lowVram)}
              </div>
            </div>
          </div>
        </div>`

      const pauseTabBtn = (id: PauseTabId, label: string, tip: string) =>
        key(
          'pause-tab:' + id,
          label,
          tip,
          `${PAUSE_TAB_ICONS[id]}<span>${label}</span>`,
          'v19-btn pause-tab-btn' + (tabActive(id) ? ' active amber' : ''),
        )
      const pauseTabsHtml = `<nav class="pause-tabs" aria-label="暂停设置分类">
        ${pauseTabBtn('controls', '操作', '快捷键方案、指挥手册与消息记录')}
        ${pauseTabBtn('audio', '音频', '全局声音、界面音效与单位语音语言')}
        ${pauseTabBtn('graphics', '图像', '画质档位、分辨率、阴影与性能开关')}
      </nav>`

      const secondAction = scenario === 'sc2'
        ? (frame.winner === null
          ? key('surrender', '投降', '主动结束本局并进入战绩结算', '投降并结算', 'pause-util-btn pause-danger')
          : key('scenario', swap, '更改阵容会重开本局', swap, 'pause-util-btn'))
        : key('scenario', swap, '更改阵容会重开本局', swap, 'pause-util-btn')
      const extraSurrender = scenario !== 'sc2' && frame.winner === null
        ? key('surrender', '投降', '主动结束本局并进入战绩结算', '投降并结算', 'pause-util-btn pause-danger pause-primary-span')
        : ''
      const isMulti = v.isRemote ?? Boolean(frame.players?.length)
      const syncModeLabel = v.transport === 'p2p'
        ? '无服 P2P · 确定性帧同步'
        : v.syncMode === 'lockstep'
          ? '帧同步（转发服 · 极省服务器算力）'
          : '状态同步（权威服）'
      const pauseHeading = isMulti
        ? `联机对战菜单（${v.transport === 'p2p' ? '无服 P2P 推进中' : '战局持续推进'}）`
        : pauseTitle
      const syncPanel = isMulti
        ? `<div class="pause-sync-box" role="group" aria-label="联机同步模式">
            <div class="pause-sync-row">
              <div>
                <span class="pause-sync-label">当前同步模式</span>
                <b class="pause-sync-mode">${syncModeLabel}</b>
              </div>
              ${v.canSwitchSyncMode
                ? (v.syncMode === 'lockstep'
                  ? key('sync-switch:state', '切换至状态同步', '无缝热切换回权威服务器逻辑，可纠正哈希偏差', v.syncSwitching ? '正在热切换…' : '⇄ 切换至状态同步', 'v19-btn amber', Boolean(v.syncSwitching))
                  : key('sync-switch:lockstep', '切换至帧同步', '无缝热切换为各端确定性运算，释放服务器逻辑算力', v.syncSwitching ? '正在热切换…' : '⇄ 切换至帧同步（省算力）', 'v19-btn amber', Boolean(v.syncSwitching)))
                : `<span class="pause-sync-note">${v.transport === 'p2p' ? '无服直连固定帧同步' : '仅房主可热切换同步模式'}</span>`}
            </div>
            ${v.desyncWarning ? `<div class="pause-sync-warn">${escapeText(v.desyncWarning)}</div>` : ''}
          </div>`
        : ''
      const council = isWc3Race(activeRace)
      return void (this.root.innerHTML = `<section role="dialog" aria-modal="true" class="pause-dialog ${council ? 'wc-council' : 'v19-boiler-hazard'}" data-race="${activeRace}" aria-label="演练暂停">
        ${council ? '<span class="council-rim" aria-hidden="true"><i><b></b></i><i><b></b></i></span>' : ''}
        <div class="${council ? 'council-title' : 'v19-modal-titleplate v19-plate-box'}"><h2>${pauseHeading}</h2></div>
        ${pauseTabsHtml}
        <div class="pause-crt${council ? '' : ' v19-crt'}">
          ${syncPanel}
          <div class="pause-tab-stage">
            ${controlsPane}
            ${audioPane}
            ${graphicsPane}
          </div>
        </div>
        <div class="pause-grid">
          <div class="pause-primary-span${council ? '' : ' v19-hazard-collar'}">
            ${key('close', '返回战场', 'Esc / F10　继续当前对局', '返回战场', 'v19-btn amber pause-primary')}
          </div>
          ${isMulti ? '' : key('restart', '重开本局', '按当前地图与编制重新开始', '重开本局', 'pause-util-btn')}
          ${secondAction}
          ${extraSurrender}
          ${key('lobby', '返回对战大厅', '退出当前对局，返回选族与选图大厅', '返回大厅', 'pause-util-btn')}
          ${key('menu', '返回主菜单', '退出当前对局，回到开始画面', '返回主页', 'pause-util-btn')}
        </div>
      </section>`)
    }

    const win = didViewerWin(frame)
    const title = win ? '战区胜利' : '中枢陷落'
    const selfTeam = viewerTeamOf(frame)
    const allies = frame.entities.filter(e => e.team === selfTeam && e.hp > 0 && e.started !== false)
    const enemies = frame.entities.filter(e => isEnemyOfViewer(e.team, frame))
    const liveCount = (k: Kind) => allies.filter(e => e.kind === k).length
    const peakCount = (k: Kind) => Math.max(liveCount(k), v.peaks?.[k] ?? 0)

    const playerRace = activeRace
    const playerRaceCn = raceTitle(playerRace, frame.rosterMode)

    let units: Kind[]
    let facilities: Kind[]
    if (scenario === 'sc2') {
      const seenKeys = [...new Set<Kind>([
        ...(Object.keys(v.peaks ?? {}) as Kind[]),
        ...allies.map(e => e.kind),
      ])].filter(k =>
        k !== 'ore' && k !== 'sc2_mineral' && k !== 'sc2_geyser' && k !== 'sc2_larva' && k !== 'sc2_egg' &&
        (isSc2Kind(k) || k === 'firebat' || k === 'marine' || k === 'medic'),
      )
      units = seenKeys.filter(k => !D[k]?.building)
      facilities = seenKeys.filter(k => !!D[k]?.building)
      if (!units.length) {
        units = isWc3Race(playerRace) ? [WC3_ROSTERS[playerRace].worker] : playerRace === 'zerg'
          ? ['sc2_drone', 'sc2_zergling', 'sc2_hydralisk']
          : playerRace === 'protoss'
            ? ['sc2_probe', 'sc2_zealot', 'sc2_stalker']
            : ['sc2_scv', 'sc2_marine', 'firebat']
      }
      if (!facilities.length) {
        facilities = isWc3Race(playerRace) ? [WC3_ROSTERS[playerRace].base] : playerRace === 'zerg'
          ? ['sc2_hatchery', 'sc2_spawning_pool']
          : playerRace === 'protoss'
            ? ['sc2_nexus', 'sc2_pylon', 'sc2_gateway']
            : ['sc2_command_center', 'sc2_supply_depot', 'sc2_barracks']
      }
    } else {
      units = (v.peaks?.marine || liveCount('marine')) ? [...legacyUnitRoster, 'marine'] : [...legacyUnitRoster]
      facilities = [...legacyFacilityRoster]
    }

    const isWorkerKind = (k: Kind) => k === 'worker' || isSc2WorkerKind(k) || k === 'sc2_mule'
    const workerKinds: readonly Kind[] = scenario === 'sc2'
      ? (isWc3Race(playerRace) ? [WC3_ROSTERS[playerRace].worker] : playerRace === 'zerg' ? ['sc2_drone'] : playerRace === 'protoss' ? ['sc2_probe'] : ['sc2_scv'])
      : ['worker']
    const combatLive = units.filter(k => !isWorkerKind(k)).reduce((s, k) => s + liveCount(k), 0)
    const combatPeak = units.filter(k => !isWorkerKind(k)).reduce((s, k) => s + peakCount(k), 0)
    const workerLive = workerKinds.reduce((s, k) => s + liveCount(k), 0)
    const workerPeak = workerKinds.reduce((s, k) => s + peakCount(k), 0)
    const structLive = facilities.reduce((s, k) => s + liveCount(k), 0)
    const structPeak = facilities.reduce((s, k) => s + peakCount(k), 0)

    const aiRaceCn = frame.aiRace ? raceTitle(frame.aiRace, frame.aiRosterMode ?? frame.rosterMode)
      : enemies.some(e => isSc2ZergKind(e.kind))
      ? '异虫'
      : enemies.some(e => isSc2ProtossKind(e.kind))
        ? '星灵'
        : raceTitle('terran')

    const renderSegBar = (live: number, peak: number, cells = 16) => {
      const lit = peak > 0 ? Math.max(live > 0 ? 1 : 0, Math.min(cells, Math.round((live / peak) * cells))) : 0
      let html = ''
      for (let i = 0; i < cells; i++) html += `<i${i < lit ? ' class="lit"' : ''}></i>`
      return `<span class="v19-seg-bar" aria-hidden="true">${html}</span>`
    }

    const renderRows = (list: readonly Kind[]) => list.map(k => {
      const live = liveCount(k), peak = peakCount(k)
      return `<li>
        <span class="score-unit">${icon(k, skinMode, roster) || glyph(k)}<b>${unitName(k, roster)}</b></span>
        ${renderSegBar(live, peak, 10)}
        <span class="score-num"><b>${live}</b><i>/${peak}</i></span>
      </li>`
    }).join('')

    const playerOutcome = win ? '胜利' : v.surrendered ? '投降' : '战败'
    const popLabel = frame.rules === 'warcraft' ? '食物' : playerRace === 'zerg' ? '控制' : playerRace === 'protoss' ? '灵能' : '人口'
    const workerLabel = factionHud(playerRace)?.worker ?? (playerRace === 'zerg' ? '工蜂单位' : playerRace === 'protoss' ? '探机单位' : '工程单位')
    const facilityLabel = playerRace === 'zerg' ? '虫巢建筑' : playerRace === 'protoss' ? '星灵建筑' : '战区设施'
    const isMulti = v.isRemote ?? Boolean(frame.players?.length)
    const matchupHtml = frame.players?.length
      ? frame.players.map(p => {
          const pWin = frame.winnerSide !== undefined && frame.winnerSide !== null
            ? p.side === frame.winnerSide
            : p.team === frame.winner
          const selfTag = p.team === selfTeam ? '（你）' : ''
          return `<div class="crt-side-row ${pWin ? 'winner' : 'loser'}">
            <b>${escapeText(p.name)}${selfTag} · ${raceTitle(p.race, p.rosterMode)}</b>
            <em class="crt-outcome">${pWin ? '❖ 胜利' : p.defeated ? '阵亡/投降' : '战败'}</em>
          </div>`
        }).join('')
      : `<div class="crt-side-row ${win ? 'winner' : 'loser'}">
          <b>指挥官 · ${playerRaceCn}</b>
          <em class="crt-outcome">${win ? '❖ ' : ''}${playerOutcome}</em>
        </div>
        <div class="crt-side-row ${!win ? 'winner' : 'loser'}">
          <b>电脑 AI · ${aiRaceCn}</b>
          <em class="crt-outcome">${!win ? '❖ 胜利' : '战败'}</em>
        </div>`

    const summaryCrt = `<div class="crt-kpis">
        <div><span>用时</span><b>${timer(frame.tick)}</b></div>
        <div><span>歼敌</span><b>${frame.kills}</b></div>
        <div><span>${frame.rules === 'warcraft' ? '黄金' : frame.gas !== undefined ? '晶矿' : '辉晶'}</span><b>${Math.floor(frame.money)}</b></div>
        <div><span>${popLabel}</span><b>${frame.pop}/${frame.cap}</b></div>
      </div>
      <div class="crt-matchup" aria-label="${escapeText(mapTitle(frame.map ?? v.map, v.mapName))}">
        ${matchupHtml}
      </div>
      <div class="crt-meters">
        <div class="crt-meter-row"><span>作战部队</span>${renderSegBar(combatLive, combatPeak, 16)}<b>${combatLive}/${combatPeak}</b></div>
        <div class="crt-meter-row"><span>${workerLabel}</span>${renderSegBar(workerLive, workerPeak, 16)}<b>${workerLive}/${workerPeak}</b></div>
        <div class="crt-meter-row"><span>${facilityLabel}</span>${renderSegBar(structLive, structPeak, 16)}<b>${structLive}/${structPeak}</b></div>
      </div>`

    const unitsCrt = `<div class="score-breakdown">
        <div class="score-col">
          <h3>作战与工程部队（现存/峰值）</h3>
          <ul>${renderRows(units)}</ul>
        </div>
        <div class="score-col">
          <h3>战区建筑设施（现存/峰值）</h3>
          <ul>${renderRows(facilities)}</ul>
        </div>
      </div>`

    const crownImg = playerRace === 'terran' && win ? v19UiArt.victoryCrest : raceCrests[playerRace]

    const primaryScoreBtn = isMulti
      ? key('lobby', '返回联机房间', '返回对战大厅房间准备再战', '返回房间', 'v19-btn amber score-primary')
      : key('restart', '再战一局', 'Enter　同地图与编制立即重开一局', '再战一局', 'v19-btn amber score-primary')

    this.root.innerHTML = `<section role="dialog" aria-modal="true" class="score-dialog v19-boiler-hazard" data-race="${playerRace}" data-outcome="${win ? 'victory' : 'defeat'}" aria-label="${title}">
      <div class="score-crown" aria-hidden="true">
        ${crownImg ? `<img class="v19-crest-img" alt="" src="${crownImg}">` : glyph('champion')}
      </div>
      <div class="v19-modal-titleplate v19-plate-box">
        <h2>${title}</h2>
      </div>
      <nav class="score-tabs" aria-label="战绩分页">
        ${key('score-tab:summary', '战绩总览', '查看对局核心指标与双方结果', '战绩总览', 'v19-btn' + (this.tab === 'summary' ? ' active amber' : ''))}
        ${key('score-tab:units', '部队明细', '查看各兵种与建筑现存及峰值统计', '部队明细', 'v19-btn' + (this.tab === 'units' ? ' active amber' : ''))}
      </nav>
      <div class="score-crt-well v19-crt">
        ${this.tab === 'summary' ? summaryCrt : unitsCrt}
      </div>
      <div class="score-actions">
        <div class="v19-hazard-collar">
          ${primaryScoreBtn}
        </div>
        ${key('close', '查看战场', 'Esc　返回冻结战场自由移动镜头观察残局', '查看战场', 'v19-btn')}
        ${isMulti ? '' : key('lobby', '返回大厅', '回到选族与选图大厅重新配置', '返回大厅', 'v19-btn')}
        ${key('menu', '返回主页', '回到断层前线主菜单画面', '返回主页', 'v19-btn')}
      </div>
    </section>`
  }
}

function escapeText(text: string): string {
  return text.replace(/[&<>"']/g, ch =>
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;')
}

/** Read-only HUD adapter. Every action is routed through the same command port as the keyboard. */
export class Hud {
  private housing: Housing
  private radio: Communications
  private production: ProductionPanel
  private inspector: Inspector
  private radar: Radar
  private ambush: AmbushEdges
  private readonly battleClock: BattleClock
  private weather: WeatherReadout
  private tutorial: TutorialPanel
  readonly campaignHud: CampaignHud
  private commands: CommandDeck
  private dialog: Dialog
  private graphicsGuard: GraphicsGuardOverlay
  private readonly onGuardKeyDown: (e: KeyboardEvent) => void
  private root: HTMLElement
  private leftRail: HTMLElement
  private radarRail: HTMLElement
  private inventoryWell: HTMLElement
  private inventoryKey = ''
  private leftRailKey = ''
  private leftRailFastKey = ''
  private groups: HTMLElement
  private extraGroups: HTMLElement
  private groupKey = ''
  private groupFastKey = ''
  private messageEl: HTMLElement
  private chatFeed: BattleChatFeed
  private tip: HTMLElement
  private cheatForm: HTMLFormElement
  private cheatInput: HTMLInputElement
  private cheatSuggest: HTMLElement
  private channelBtn: HTMLButtonElement
  private gmMicroBtn: HTMLButtonElement
  private slashView: ResolvedSlashView | null = null
  private slashIndex = 0
  private recipients: ChatRecipientOption[] = []
  private activeRecipientKey = 'all'
  private recipientInitializedForTick = -1
  private isRemoteMatch = false
  private lastHudView?: HudView
  private activePlayerRace: Sc2Race = 'terran'
  private pulseAt = -HZ
  private lastTick = -1
  private reliefTime = 0
  private activeTechRoster?: RosterMode
  private cheatHistory: string[] = []
  private cheatHistoryIdx = -1
  private uiSound?: (cue: string) => void
  private activeTip?: HTMLElement
  get hoveredHeroAbility():string|undefined {
    const el=this.activeTip
    if (!el?.isConnected || el.hidden) return
    const passive=el.closest<HTMLElement>('[data-passive]')?.dataset.passive
    if (passive) return 'hero:passive:'+passive
    const action=el.closest<HTMLElement>('[data-action]')?.dataset.action
    if (action?.startsWith('ability:hero:cast:') || action?.startsWith('ability:hero:reveal:') || action?.startsWith('ability:hero:learn:')) return action.slice(8)
    if (action?.startsWith('ability:hero:auto:')) return 'hero:cast:'+action.slice('ability:hero:auto:'.length)
    if (action==='ability:battle_stations') return 'hero:cast:Abtl'
    if (action==='ability:back_to_work') return 'hero:cast:Amic'
    if (action?.startsWith('ability:') && Object.hasOwn(SC2_ABILITIES,action.slice(8))) return action.slice(8)
  }
  private currentMode = ''
  private head = ''

  constructor(
    host: HTMLElement,
    use: (id: string, shift?: boolean) => void,
    map: MapInput,
    uiSound?: (cue: string) => void,
    tutorialOptions?: TutorialOptions,
    radio?: RadioOptions,
    projectWorld?: (x: number, y: number, h?: number) => {x: number, y: number, visible?: boolean} | null,
    clockLighting?: ClockLighting,
    uiAudio?: UiAudioSettings,
  ) {
    installV19Foundry()
    this.root = host
    host.innerHTML = shell
    this.housing = new Housing(host)
    this.radio = new Communications(host.querySelector('.radio canvas')!, radio)
    this.production = new ProductionPanel(host)
    this.radar = new Radar(host.querySelector('#minimap')!, map, () => {
      if (!this.currentMode || this.currentMode.startsWith('build:') || this.currentMode.startsWith('menu:')) {
        uiSound?.('uiMinimap')
      }
    })
    this.inspector = new Inspector(host.querySelector('.inspector')!)
    this.commands = new CommandDeck(host.querySelector('.hud-actions')!)
    const dispatchChat = (text: string, scope: ChatChannelScope, targetTeam?: number) => {
      const teamPart = scope === 'whisper' && targetTeam !== undefined ? String(targetTeam) : ''
      use(`chat-send:${scope}:${teamPart}:${text}`)
    }
    this.dialog = new Dialog(host.querySelector('.hud-modal')!, dispatchChat, uiAudio)
    this.graphicsGuard = new GraphicsGuardOverlay({
      container: host.querySelector<HTMLElement>('.hud-guard-host')!,
      playSound: cue => uiSound?.(({popup: 'uiPopup', close: 'uiClose', confirm: 'uiAction', click: 'click'})[cue]),
      onRefresh: () => this.dialog.refreshSettings(),
    })
    this.onGuardKeyDown = (e: KeyboardEvent) => {
      if (!this.graphicsGuard.active || e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      this.graphicsGuard.cancelAndRevertIfActive()
      uiSound?.('uiClose')
    }
    window.addEventListener('keydown', this.onGuardKeyDown, {capture: true})
    this.leftRail = host.querySelector('.hud-left-rail')!
    this.radarRail = host.querySelector('.radar-rail')!
    this.inventoryWell = host.querySelector('.hud-inventory')!
    this.radarRail.addEventListener('pointerdown', e => e.stopPropagation())
    this.ambush = new AmbushEdges(host)
    this.battleClock = new BattleClock(host.querySelector<HTMLElement>('#hud-clock-box')!, clockLighting)
    this.weather = new WeatherReadout(host.querySelector('.hud-weather')!)
    this.tutorial = new TutorialPanel(host, tutorialOptions)
    this.campaignHud = new CampaignHud(host, () => use('skip-cinematic'), radio?.loader, id => use(id), projectWorld)
    this.groups = host.querySelector('.hud-groups')!
    this.extraGroups = host.querySelector('.extra-groups')!
    this.messageEl = host.querySelector<HTMLElement>('.hud-message')!
    this.chatFeed = new BattleChatFeed(host.querySelector<HTMLElement>('.hud-chat-feed')!)
    this.tip = host.querySelector('.hud-tip')!
    this.cheatForm = host.querySelector<HTMLFormElement>('.hud-cheat-bar')!
    this.cheatInput = host.querySelector<HTMLInputElement>('.hud-cheat-input')!
    this.cheatSuggest = host.querySelector<HTMLElement>('.hud-cheat-suggest')!
    this.channelBtn = host.querySelector<HTMLButtonElement>('.chat-channel-btn')!
    this.gmMicroBtn = host.querySelector<HTMLButtonElement>('.chat-gm-micro')!
    this.uiSound = uiSound

    const runSlashAction = (action: SlashActionPayload) => {
      switch (action.kind) {
        case 'folder': {
          this.cheatInput.value = action.path + ' '
          this.slashIndex = 0
          this.refreshCheatSuggestions()
          this.cheatInput.focus({preventScroll: true})
          uiSound?.('uiTab')
          return
        }
        case 'channel': {
          this.activeRecipientKey = action.recipientKey
          this.syncRecipientUi()
          this.cheatInput.value = ''
          this.slashIndex = 0
          this.refreshCheatSuggestions()
          this.cheatInput.focus({preventScroll: true})
          uiSound?.('uiTab')
          return
        }
        case 'chat': {
          const rec = this.currentRecipient()
          this.closeCheatBar()
          this.rememberInputHistory(action.text)
          dispatchChat(action.text, rec.scope, rec.targetTeam)
          return
        }
        case 'ping': {
          const v = this.lastHudView
          const pt = v?.cursor ?? (v ? {x: v.view.x + v.view.w / 2, y: v.view.y + v.view.h / 2} : null)
          this.closeCheatBar()
          if (pt) {
            use(`chat-ping:${action.pingKind}:${Math.round(pt.x)},${Math.round(pt.y)}`)
          }
          return
        }
        case 'log': {
          this.closeCheatBar()
          use('chat-log')
          return
        }
        case 'clear': {
          this.closeCheatBar()
          dispatchChat('/clear', 'all')
          return
        }
        case 'cheat': {
          this.closeCheatBar()
          this.rememberInputHistory(action.code)
          use('cheat:' + action.code)
          return
        }
      }
    }

    this.cheatForm.addEventListener('pointerdown', e => e.stopPropagation())
    this.cheatSuggest.addEventListener('pointerover', e => {
      const row = (e.target as Element).closest<HTMLButtonElement>('[data-slash-idx]')
      if (!row || !this.slashView) return
      const idx = Number(row.dataset.slashIdx)
      if (Number.isInteger(idx) && idx >= 0 && idx < this.slashView.items.length && idx !== this.slashIndex) {
        this.slashIndex = idx
        this.syncSlashHighlight(false)
      }
    })
    this.cheatForm.addEventListener('click', e => {
      const targetEl = e.target as Element
      if (targetEl.closest('[data-chat-cycle]')) {
        e.preventDefault()
        e.stopPropagation()
        this.cycleRecipient(false)
        this.cheatInput.focus({preventScroll: true})
        uiSound?.('uiTab')
        return
      }
      if (targetEl.closest('[data-chat-slash]')) {
        e.preventDefault()
        e.stopPropagation()
        if (this.cheatInput.value.startsWith('/')) {
          this.cheatInput.value = ''
          uiSound?.('uiClose')
        } else {
          this.cheatInput.value = '/'
          uiSound?.('uiPopup')
        }
        this.slashIndex = 0
        this.refreshCheatSuggestions()
        this.cheatInput.focus({preventScroll: true})
        return
      }
      if (targetEl.closest('[data-chat-open-log]')) {
        e.preventDefault()
        e.stopPropagation()
        this.closeCheatBar()
        use('chat-log')
        return
      }
      const navBtn = targetEl.closest<HTMLButtonElement>('[data-slash-nav]')
      if (navBtn) {
        e.preventDefault()
        e.stopPropagation()
        this.cheatInput.value = navBtn.dataset.slashNav ?? '/'
        this.slashIndex = 0
        this.refreshCheatSuggestions()
        this.cheatInput.focus({preventScroll: true})
        uiSound?.('uiTab')
        return
      }
      const slashRow = targetEl.closest<HTMLButtonElement>('[data-slash-idx]')
      if (slashRow && this.slashView) {
        e.preventDefault()
        e.stopPropagation()
        const idx = Number(slashRow.dataset.slashIdx)
        const item = this.slashView.items[idx]
        if (item) runSlashAction(item.action)
        return
      }
      const pill = targetEl.closest<HTMLButtonElement>('[data-cheat-pill]')
      if (!pill) return
      e.preventDefault()
      e.stopPropagation()
      const code = pill.dataset.cheatPill?.trim()
      this.closeCheatBar()
      if (code) {
        this.rememberInputHistory(code)
        use('cheat:' + code)
      }
    })
    this.cheatInput.addEventListener('input', () => {
      this.slashIndex = 0
      this.refreshCheatSuggestions()
    })
    this.cheatForm.addEventListener('keydown', e => {
      e.stopPropagation()
      if (e.isComposing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        uiSound?.('uiClose')
        this.closeCheatBar()
        return
      }
      if (e.key === 'F11') {
        e.preventDefault()
        this.closeCheatBar()
        use('chat-log')
        return
      }

      if (this.slashView) {
        const count = this.slashView.items.length
        if (e.key === 'ArrowDown' && count > 0) {
          e.preventDefault()
          this.slashIndex = (this.slashIndex + 1) % count
          this.syncSlashHighlight(true)
          return
        }
        if (e.key === 'ArrowUp' && count > 0) {
          e.preventDefault()
          this.slashIndex = (this.slashIndex - 1 + count) % count
          this.syncSlashHighlight(true)
          return
        }
        if (e.key === 'Tab') {
          e.preventDefault()
          if (count > 0) {
            const picked = this.slashView.items[Math.max(0, Math.min(count - 1, this.slashIndex))]
            if (picked) runSlashAction(picked.action)
          } else {
            this.cycleRecipient(e.shiftKey)
            uiSound?.('uiTab')
          }
          return
        }
        const atEnd = this.cheatInput.selectionStart === this.cheatInput.value.length &&
          this.cheatInput.selectionEnd === this.cheatInput.value.length
        if (e.key === 'ArrowRight' && atEnd && count > 0) {
          const picked = this.slashView.items[Math.max(0, Math.min(count - 1, this.slashIndex))]
          if (picked?.action.kind === 'folder') {
            e.preventDefault()
            runSlashAction(picked.action)
            return
          }
        }
        if (
          (e.key === 'Backspace' || e.key === 'ArrowLeft') &&
          atEnd &&
          this.slashView.parentPath !== null &&
          /\s$/.test(this.cheatInput.value)
        ) {
          e.preventDefault()
          this.cheatInput.value = this.slashView.parentPath
          this.slashIndex = 0
          this.refreshCheatSuggestions()
          uiSound?.('uiTab')
          return
        }
        return
      }

      if (e.key === 'Tab') {
        e.preventDefault()
        this.cycleRecipient(e.shiftKey)
        uiSound?.('uiTab')
      } else if (e.key === 'ArrowUp' && this.cheatHistory.length > 0) {
        e.preventDefault()
        this.cheatHistoryIdx = Math.min(this.cheatHistory.length - 1, this.cheatHistoryIdx + 1)
        this.cheatInput.value = this.cheatHistory[this.cheatHistoryIdx]
        this.refreshCheatSuggestions()
      } else if (e.key === 'ArrowDown' && this.cheatHistory.length > 0) {
        e.preventDefault()
        this.cheatHistoryIdx--
        if (this.cheatHistoryIdx < 0) {
          this.cheatHistoryIdx = -1
          this.cheatInput.value = ''
        } else {
          this.cheatInput.value = this.cheatHistory[this.cheatHistoryIdx]
        }
        this.refreshCheatSuggestions()
      }
    })
    this.cheatForm.addEventListener('submit', e => {
      e.preventDefault()
      if (this.slashView && this.slashView.items.length > 0) {
        const idx = Math.max(0, Math.min(this.slashView.items.length - 1, this.slashIndex))
        const picked = this.slashView.items[idx]
        if (picked) {
          runSlashAction(picked.action)
          return
        }
      }
      const text = this.cheatInput.value.trim()
      const rec = this.currentRecipient()
      this.closeCheatBar()
      if (text) {
        this.rememberInputHistory(text)
        dispatchChat(text, rec.scope, rec.targetTeam)
      } else {
        uiSound?.('uiClose')
      }
    })
    let timerId = 0, repeated = false
    const release = () => window.clearTimeout(timerId)
    host.onpointerdown = e => {
      const button = (e.target as Element).closest('button')
      if (!button) return
      release()
      repeated = false
      const id = button.dataset.action
      if (e.button !== 0 || !id || !/^plan:(inc|dec):/.test(id)) return
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      const repeat = () => {
        if (!button.hasPointerCapture(e.pointerId) || !button.isConnected || !button.getClientRects().length ||
            !button.contains(document.elementFromPoint(e.clientX, e.clientY))) return
        repeated = true
        use(id, e.shiftKey)
        timerId = window.setTimeout(repeat, 100)
      }
      timerId = window.setTimeout(repeat, 420)
    }
    host.onpointerup = host.onpointercancel = host.onlostpointercapture = release
    host.onpointermove = e => {
      if (e.buttons !== 1) return
      const button = (e.target as Element).closest('button')
      if (!button?.contains(document.elementFromPoint(e.clientX, e.clientY))) release()
    }
    host.onchange = e => {
      const sel = (e.target as Element).closest<HTMLSelectElement>('select[data-action]')
      if (!sel || sel.dataset.action !== 'quality-res') return
      const parsed = parseResolutionId(sel.value)
      if (!parsed) return
      sel.blur()
      this.graphicsGuard.requestChange({
        kind: 'override',
        key: 'resolution',
        value: `${parsed.width}x${parsed.height}`,
      })
    }
    host.onclick = e => {
      const button = (e.target as Element).closest('button')
      const id = button?.dataset.action
      if (!id || (repeated && e.detail && /^plan:(inc|dec):/.test(id))) return
      this.tooltip()
      if (id.startsWith('tutorial:')) {
        button?.blur()
        use(id)
        uiSound?.('click')
        return
      }
      if (id.startsWith('score-tab:')) {
        uiSound?.('uiTab')
        this.dialog.setTab(id.slice(10) === 'units' ? 'units' : 'summary')
        return
      }
      if (id.startsWith('chat-log-tab:')) {
        const raw = id.slice(13)
        const nextFilter: ChatLogFilter = raw === 'chat' || raw === 'tactical' ? raw : 'all'
        uiSound?.('uiTab')
        this.dialog.setChatFilter(nextFilter)
        return
      }
      if (id.startsWith('pause-tab:')) {
        const raw = id.slice(10)
        const nextTab: PauseTabId = raw === 'audio' || raw === 'graphics' ? raw : 'controls'
        uiSound?.('uiTab')
        this.dialog.setPauseTab(nextTab)
        return
      }
      if (id.startsWith('pause-ui-volume:')) {
        const level = id.slice('pause-ui-volume:'.length)
        if (uiAudio && isUiLevel(level)) {
          uiAudio.setLevel(level)
          uiSound?.('click')
          this.dialog.refreshSettings()
        }
        return
      }
      if (id.startsWith('pause-set-mute:')) {
        const wantMuted = id.slice(15) === 'true'
        if (wantMuted !== Boolean(this.dialog.currentView?.muted)) use('mute')
        else uiSound?.('click')
        return
      }
      if (id.startsWith('pause-set-voice:')) {
        const wantLang = id.slice(16) === 'zh' ? 'zh' : 'en'
        if (wantLang !== (this.dialog.currentView?.voiceLang ?? 'en')) use('voice-lang')
        else uiSound?.('click')
        return
      }
      if (id.startsWith('quality-mode:')) {
        const raw = id.slice(13)
        if (isGraphicsQualityMode(raw)) this.graphicsGuard.requestChange({kind: 'mode', mode: raw})
        return
      }
      if (id === 'quality-reset') {
        this.graphicsGuard.requestChange({kind: 'mode', mode: 'auto'})
        return
      }
      if (id.startsWith('quality-set:')) {
        const [, keyName, rawVal] = id.split(':')
        if (keyName === 'shadows' || keyName === 'lowVram' || keyName === 'weatherLite') {
          this.graphicsGuard.requestChange({kind: 'override', key: keyName, value: rawVal === 'true'})
        } else if (keyName === 'postDetail') {
          this.graphicsGuard.requestChange({kind: 'override', key: 'postDetail', value: rawVal === '0' ? 0 : 1})
        }
        return
      }
      if (id === 'radar:ping') {
        use('tactical_ping')
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        return
      }
      if (id === 'radar:terrain') {
        const on = this.radar.toggleTerrain()
        button?.classList.toggle('active', on)
        if (button) button.dataset.tip = `切换小地图地形与林木图层显隐（当前：${on ? '显示地形' : '纯黑底图'}）`
        uiSound?.('click')
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        return
      }
      if (id === 'radar:allies') {
        use('radar:allies')
        this.radar.invalidateColors()
        const mode = getAllyColorMode()
        if (button) {
          button.classList.toggle('active', mode !== 0)
          button.dataset.allyMode = String(mode)
          button.dataset.tip = allyColorModeTip(mode)
        }
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        return
      }
      if (id.startsWith('stack:')) {
        const stackKind = id.slice(6)
        if (e.shiftKey) use('stack-drop:' + stackKind)
        else if (e.ctrlKey || e.metaKey || e.detail >= 2) use('stack-only:' + stackKind)
        else use('stack-focus:' + stackKind)
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        return
      }
      if ((e.ctrlKey || e.metaKey) && id === 'idle_worker') { use('all_idle_workers'); return }
      // The production tabs share group:1..4 with the rail. A portrait click
      // always addresses its squad, even with the production drawer open.
      const railGroup = button?.classList.contains('rail-group')
      if (railGroup && host.dataset.panel === 'production') use('production')
      const squad = id.startsWith('group:') && (railGroup || host.dataset.panel === 'combat')
      if ((e.ctrlKey || e.metaKey) && squad) use('save:' + id.slice(6))
      else if (e.shiftKey && squad) use('append:' + id.slice(6))
      else use(id, e.shiftKey)
      if (document.activeElement instanceof HTMLElement && !document.activeElement.matches('input,select,textarea')) {
        document.activeElement.blur()
      }
    }
    host.oncontextmenu = e => {
      e.preventDefault()
      const targetEl = e.target as Element
      const bagSlot = targetEl.closest<HTMLElement>('.wc-inventory [data-bag-slot]')
      if (bagSlot?.dataset.bagSlot !== undefined) {
        this.tooltip()
        use('bag:carry:' + bagSlot.dataset.bagSlot)
        return
      }
      const tileBtn = targetEl.closest<HTMLButtonElement>('.hud-actions button[data-action]')
      const act = tileBtn?.dataset.action
      if (act && this.lastHudView?.actions.some(a => a.id === act && a.autocastCommand)) {
        this.tooltip()
        use('autocast:' + act)
      }
    }
    host.onpointerover = e => {
      const target = e.target as Element
      if (isUiHover(e)) uiSound?.('uiHover')
      this.tooltip(target.closest<HTMLElement>('[data-tip]') ?? undefined)
    }
    host.onpointerout = e => {
      if (!e.relatedTarget || !host.contains(e.relatedTarget as Node)) this.tooltip()
    }
  }

  private tooltip(el?: HTMLElement): void {
    this.activeTip = el
    this.tip.hidden = !el
    if (!el) return
    const r = el.getBoundingClientRect()
    this.tip.textContent = el.dataset.tip ?? ''
    if (el.closest('.hud-left-rail')) {
      this.tip.style.bottom = 'auto'
      const h = this.tip.offsetHeight || 28
      this.tip.style.top = Math.max(52, Math.min(innerHeight - h - 8, r.top + (r.height - h) / 2)) + 'px'
      this.tip.style.left = Math.min(innerWidth - this.tip.offsetWidth - 8, r.right + 10) + 'px'
      return
    }
    const top = r.top < innerHeight / 2
    this.tip.style.top = top ? r.bottom + 10 + 'px' : 'auto'
    this.tip.style.bottom = top ? 'auto' : innerHeight - r.top + 10 + 'px'
    const width = this.tip.offsetWidth
    this.tip.style.left = Math.max(5, Math.min(innerWidth - width - 5, r.x + (r.width - width) / 2)) + 'px'
  }

  private header(v: HudView, race: Sc2Race): void {
    const f = v.frame
    const ended = f.winner !== null
    this.battleClock.render(f)
    const money = Math.floor(f.money)
    const gas = f.gas !== undefined ? Math.floor(f.gas) : undefined
    const ignoreSupply = Boolean(f.cheats?.ignoreSupply)
    const hideRes = Boolean(f.campaign?.hideResources)
    const hideSup = Boolean(f.campaign?.hideSupply)
    const frozen = v.modal === 'freeze'
    const wc = f.rules === 'warcraft'
    const head = [race, f.rules, f.goldIncomeTenths, money, gas, f.pop, f.cap, ignoreSupply, hideRes, hideSup, v.playing, ended, frozen].join()
    if (head === this.head) return
    this.head = head
    const text = (selector: string, value: string | number) => {
      const el = this.root.querySelector(selector)!
      if (el.textContent !== String(value)) el.textContent = String(value)
    }
    const rules = wc ? 'warcraft' : 'starcraft'
    const moneyBox = this.root.querySelector<HTMLElement>('#hud-money-box')!
    const gasBox = this.root.querySelector<HTMLElement>('#hud-gas-box')!
    const popBox = this.root.querySelector<HTMLElement>('#hud-pop-box')!
    const upkeep = this.root.querySelector<HTMLElement>('#hud-upkeep')!
    if (this.root.dataset.rules !== rules) {
      this.root.dataset.rules = rules
      moneyBox.querySelector('.stamp')!.outerHTML = glyph(wc ? 'goldCoins' : 'mineralCluster')
      gasBox.querySelector('.stamp')!.outerHTML = glyph(wc ? 'lumber' : 'gasCells')
      popBox.querySelector('.stamp')!.outerHTML = glyph(wc ? 'food' : 'capacity')
    }
    text('#hud-money',money)
    if (gas !== undefined) text('#hud-gas',gas)
    text('#hud-pop', f.pop + '/' + f.cap)
    moneyBox.hidden = hideRes
    gasBox.hidden = hideRes || gas === undefined
    popBox.hidden = hideSup
    moneyBox.dataset.tip = wc ? '黄金 · 矿洞采集' : '晶矿 / 辉晶储量'
    gasBox.dataset.tip = wc ? '木材 · 从树木或地表矿簇采集' : '高能瓦斯储量'
    popBox.dataset.tip = wc ? '食物 · 包含训练与复活的预留人口' :
      race === 'zerg' ? '虫群控制 / 王虫上限' : race === 'protoss' ? '已用灵能 / 水晶塔上限' : '已用补给 / 上限'
    this.root.querySelector('#hud-pop')!.classList.toggle('low', !ignoreSupply && f.pop >= f.cap)
    upkeep.hidden = !wc || hideRes || hideSup || f.goldIncomeTenths === undefined
    if (!upkeep.hidden) {
      const income = f.goldIncomeTenths!
      upkeep.dataset.income = String(income)
      upkeep.textContent = income===10 ? '无维护' : income===7 ? '低维护' : '高维护'
      upkeep.dataset.tip = '黄金收入 ' + income*10 + '%　按已出场人口计算，超过 50 / 80 人口分别保留 70% / 40%'
    }

    const menu = this.root.querySelector<HTMLButtonElement>('[data-action="battle-menu"]')!
    const pause = this.root.querySelector<HTMLButtonElement>('[data-action="freeze"]')!
    this.root.querySelector<HTMLElement>('[data-action="start"]')!.hidden = v.playing || ended
    pause.hidden = !v.playing || ended
    const menuLabel = ended ? '战绩结算' : '菜单'
    if (menu.textContent !== menuLabel) {
      menu.textContent = menuLabel
      menu.ariaLabel = menuLabel
      menu.dataset.tip = ended ? '查看战绩结算' : '打开对局菜单'
    }
    if (this.root.classList.contains('clock-frozen') !== frozen) {
      this.root.classList.toggle('clock-frozen', frozen)
      const label = frozen ? '继续' : '暂停'
      pause.innerHTML = glyph(frozen ? 'start' : 'pause') + label
      pause.ariaLabel = label
      pause.dataset.tip = frozen ? '继续对局' : '暂停对局，保留战场画面'
    }
  }

  private shortcuts(v: HudView, selSig: string, groupsSig: string): void {
    const fastKey = `${v.frame.tick}|${selSig}|${groupsSig}`
    if (fastKey === this.groupFastKey) return
    this.groupFastKey = fastKey
    const selected = v.selection.map(e => e.id)
    const current = new Set(v.frame.entities.filter(e => !e.team).map(e => e.id))
    const groups = [...v.groups].map(([n, ids]) => [n, ids.filter(id => current.has(id)).length] as const).filter(([, n]) => n)
    const signature = JSON.stringify([groups, selected, ...v.groups.values()])
    if (signature !== this.groupKey) {
      this.groupKey = signature
      this.groups.innerHTML = ['1', '2', '3', '4'].map(n => {
        const ids = v.groups.get(n) ?? []
        const live = ids.length > 0
        const active = live && ids.length === selected.length && selected.every(id => ids.includes(id))
        return key((live ? 'group:' : 'save:') + n, '编队 ' + n, live ? '选择编队，再按一次定位 · Shift + ' + n + ' 增编 · Ctrl + ' + n + ' 覆盖' :
          '点击或 Ctrl + ' + n + ' 保存当前编队', '<kbd>' + n + '</kbd><span>' + (live ? '编队' : '未编组') + '</span><b>' +
          (live ? ids.length : '−') + '</b>', active ? 'active' : '', !live && !v.selection.some(e => isOwnedByViewer(e.team, v.frame)))
      }).join('')
      this.extraGroups.innerHTML = groups.filter(([n]) => !/[1-4]/.test(n)).map(([n, count]) =>
        key('group:' + n, '编队 ' + n, '选择编队，再按一次定位', '<kbd>' + n + '</kbd>' + glyph('army') + count)).join('')
    }
  }

  private rememberInputHistory(value: string): void {
    if (this.cheatHistory[0] !== value) this.cheatHistory.unshift(value)
    if (this.cheatHistory.length > 16) this.cheatHistory.length = 16
  }

  private currentRecipient(): ChatRecipientOption {
    const found = this.recipients.find(r => r.key === this.activeRecipientKey)
    if (found) return found
    return this.recipients[0] ?? {
      key: 'all',
      scope: 'all',
      badge: '[所有人]',
      placeholder: '输入局内对话…',
      tone: 'all',
    }
  }

  private cycleRecipient(reverse = false): void {
    if (this.recipients.length <= 1) return
    const idx = Math.max(0, this.recipients.findIndex(r => r.key === this.activeRecipientKey))
    const next = this.recipients[(idx + (reverse ? -1 : 1) + this.recipients.length) % this.recipients.length]
    if (next) {
      this.activeRecipientKey = next.key
      this.syncRecipientUi()
      this.refreshCheatSuggestions()
    }
  }

  private syncRecipientUi(): void {
    const cur = this.currentRecipient()
    if (this.channelBtn.textContent !== cur.badge) {
      this.channelBtn.textContent = cur.badge
    }
    if (this.channelBtn.dataset.tone !== cur.tone) {
      this.channelBtn.dataset.tone = cur.tone
    }
    if (this.cheatInput.placeholder !== cur.placeholder) {
      this.cheatInput.placeholder = cur.placeholder
    }
    this.gmMicroBtn.hidden = this.isRemoteMatch
  }

  private syncSlashHighlight(scroll: boolean): void {
    const rows = this.cheatSuggest.querySelectorAll<HTMLButtonElement>('[data-slash-idx]')
    rows.forEach((row, idx) => {
      const active = idx === this.slashIndex
      row.classList.toggle('active', active)
      row.setAttribute('aria-selected', String(active))
      if (active && scroll) row.scrollIntoView({block: 'nearest'})
    })
  }

  private refreshCheatSuggestions(): void {
    const raw = this.cheatInput.value
    if (!raw.startsWith('/')) {
      this.slashView = null
      this.cheatSuggest.hidden = true
      this.cheatSuggest.replaceChildren()
      this.root.classList.remove('slash-menu-open')
      return
    }
    const resolved = resolveSlashMenu(raw, {
      isRemote: this.isRemoteMatch,
      race: this.activePlayerRace,
      roster: this.activeTechRoster,
      recipients: this.recipients,
      activeRecipientKey: this.activeRecipientKey,
    })
    this.slashView = resolved
    if (!resolved) {
      this.cheatSuggest.hidden = true
      this.cheatSuggest.replaceChildren()
      this.root.classList.remove('slash-menu-open')
      return
    }
    if (this.slashIndex >= resolved.items.length) {
      this.slashIndex = Math.max(0, resolved.items.length - 1)
    }
    this.cheatSuggest.hidden = false
    this.root.classList.add('slash-menu-open')
    this.cheatSuggest.innerHTML = renderSlashMenuHtml(resolved, this.slashIndex)
  }

  openCheatBar(forcedScope?: ChatChannelScope): boolean {
    if (!this.cheatForm.hidden && document.activeElement === this.cheatInput) {
      if (forcedScope && this.currentRecipient().scope !== forcedScope) {
        const match = this.recipients.find(r => r.scope === forcedScope)
        if (match) {
          this.activeRecipientKey = match.key
          this.syncRecipientUi()
          this.refreshCheatSuggestions()
          this.uiSound?.('uiTab')
        }
        return true
      }
      this.uiSound?.('uiClose')
      this.closeCheatBar()
      return true
    }
    if (this.lastHudView) {
      this.recipients = buildChatRecipients(this.lastHudView)
      if (!this.recipients.some(r => r.key === this.activeRecipientKey)) {
        this.activeRecipientKey = defaultRecipientKeyForMatch(this.lastHudView.frame)
      }
    }
    if (forcedScope) {
      const match = this.recipients.find(r => r.scope === forcedScope)
      if (match) this.activeRecipientKey = match.key
    }
    this.cheatForm.hidden = false
    this.root.classList.add('chat-bar-open')
    this.cheatHistoryIdx = -1
    this.slashIndex = 0
    this.syncRecipientUi()
    this.refreshCheatSuggestions()
    if (this.lastHudView) this.chatFeed.render(this.lastHudView, true)
    this.cheatInput.focus({preventScroll: true})
    this.cheatInput.select()
    this.uiSound?.('uiPopup')
    return true
  }

  closeCheatBar(): void {
    if (this.cheatForm.hidden) return
    this.cheatForm.hidden = true
    this.slashView = null
    this.slashIndex = 0
    this.cheatSuggest.hidden = true
    this.cheatSuggest.replaceChildren()
    this.root.classList.remove('chat-bar-open', 'slash-menu-open')
    this.cheatHistoryIdx = -1
    this.cheatInput.value = ''
    if (document.activeElement === this.cheatInput) this.cheatInput.blur()
    if (this.lastHudView) this.chatFeed.render(this.lastHudView, false)
  }

  private renderLeftRail(v: HudView, race: Sc2Race, selSig: string, groupsSig: string): void {
    const isSc2 = v.scenario === 'sc2'
    const roster = v.frame.rosterMode ?? v.rosterMode
    if (this.root.dataset.scenario !== v.scenario) {
      this.root.dataset.scenario = v.scenario
    }
    this.leftRail.hidden = !isSc2
    if (!isSc2) {
      if (this.leftRailKey) {
        this.leftRailKey = ''
        this.leftRailFastKey = ''
        this.leftRail.replaceChildren()
      }
      return
    }
    const subSig = v.groupSubgroups ? [...v.groupSubgroups.entries()].map(([k, val]) => `${k}:${val}`).join(',') : ''
    const fastKey = `${v.frame.tick}|${v.frame.rules}|${race}|${roster??''}|${v.skinMode}|${v.production?1:0}|${v.activeSubgroup??''}|${selSig}|${groupsSig}|${subSig}`
    if (fastKey === this.leftRailFastKey) return
    this.leftRailFastKey = fastKey
    const selfTeam = viewerTeamOf(v.frame)
    const allies = v.frame.entities.filter(e => e.team === selfTeam && e.hp > 0 && e.started !== false)
    const allyById = new Map<number, (typeof allies)[number]>()
    for (const a of allies) allyById.set(a.id, a)

    const hqCount = allies.filter(e => (e.build ?? 1) >= 1 && isFactionBase(e.kind)).length
    const prodOpen = Boolean(v.production)
    const selectedIds = new Set(v.selection.map(e => e.id))

    const leadRank = (kind: Kind): number => {
      if (kind === 'sc2_camp_raynor') return 120
      const du = sc2DataUnitForKind(kind)
      if (du) return du.subgroupPriority
      if (kind === 'firebat') return 82
      if (kind === 'medic') return 78
      if (military({kind})) return 60
      if (!D[kind].building) return 12
      return 5
    }

    const groupDigits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const
    const wcGroups = isWc3Race(race)
    const activeGroups: Array<{digit: string; iconId: Kind | 'anvil'; total: number; active: boolean; summary: string; health: number}> = []
    for (const d of groupDigits) {
      const ids = v.groups.get(d)
      if (!ids || !ids.length) continue
      const members = ids.map(id => allyById.get(id)).filter((e): e is (typeof allies)[number] => Boolean(e))
      if (!members.length) continue
      const counts = new Map<Kind, number>()
      let leadKind = members[0].kind
      let hasAnvil = false
      let bestPrio = -1
      let hp = 0, maxHp = 0
      for (const m of members) {
        if (wcGroups) {
          hp += Math.ceil(m.hp)
          maxHp += m.maxHp ?? D[m.kind].hp
        }
        if (m.anvil) hasAnvil = true
        counts.set(m.kind, (counts.get(m.kind) ?? 0) + 1)
        const p = leadRank(m.kind)
        if (p > bestPrio) { bestPrio = p; leadKind = m.kind }
      }
      const parts = [...counts.entries()]
        .sort((a, b) => leadRank(b[0]) - leadRank(a[0]) || b[1] - a[1])
        .map(([k, n]) => `${hasAnvil && k === 'sc2_marauder' ? ANVIL.name : unitName(k, roster)}×${n}`)
      const summary = parts.length > 4 ? parts.slice(0, 4).join(' · ') + ` 等${parts.length}类` : parts.join(' · ')
      const active = members.length === selectedIds.size && members.every(m => selectedIds.has(m.id))
      const remembered = v.groupSubgroups?.get(d)
      const avatarKind = active && v.activeSubgroup && counts.has(v.activeSubgroup)
        ? v.activeSubgroup
        : remembered && counts.has(remembered)
          ? remembered
          : leadKind
      const iconId = hasAnvil && avatarKind === 'sc2_marauder' ? 'anvil' : avatarKind
      activeGroups.push({digit: d, iconId, total: members.length, active, summary, health: hp / Math.max(1, maxHp)})
    }

    const heroes = v.frame.rules === 'warcraft' ? allies.filter(a=>a.heroView?.level).sort((a,b)=>a.id-b.id) : []
    const sig = [
      race, v.frame.rules, roster, v.skinMode, hqCount, prodOpen,
      ...heroes.map(h=>[h.id,h.kind,h.heroView!.level,h.heroView!.points,selectedIds.has(h.id)].join('/')),
      activeGroups.map(g => `${g.digit}:${g.iconId}:${g.total}:${g.active ? 1 : 0}:${g.summary}`).join('|'),
    ].join(':')
    // Health changes must not replace a group button between clicks.
    const updateVitals = () => {
      updateHeroRail(this.leftRail, heroes)
      if (wcGroups) updateGroupHealth(this.leftRail, activeGroups)
    }
    if (sig === this.leftRailKey) return updateVitals()
    this.leftRailKey = sig

    const hqLabel = factionHud(race)?.hall ?? (race === 'zerg' ? '主巢' : race === 'protoss' ? '星灵枢纽' : '基地')
    const hqIconKey = isWc3Race(race) ? WC3_ROSTERS[race].base : race === 'zerg' ? 'sc2_hatchery' : race === 'protoss' ? 'sc2_nexus' : 'sc2_command_center'
    const prodLabel = factionHud(race)?.production ?? (race === 'zerg' ? '虫群孵化' : race === 'protoss' ? '折跃调度' : '生产调度')

    const railBtn = (
      id: string,
      name: string,
      hotkey: string,
      extra: string,
      pic: string,
      count?: number,
      cls = '',
    ) => {
      const tip = `${name}　[${hotkey}]${extra ? ' · ' + extra : ''}`
      const badge = count && count > 0 ? `<b>${count}</b>` : ''
      return key(id, name, tip, `<i>${pic}</i>${badge}`, `rail-btn ${cls}`.trim())
    }

    const topButtons = [
      railBtn(
        'production',
        `${prodLabel}面板`,
        '~',
        '按住 ~ 配 1–4 极速补兵',
        glyph('production'),
        undefined,
        prodOpen ? 'active' : '',
      ),
      railBtn(
        'hq',
        `循环返回${hqLabel}`,
        'Tab / Backspace',
        `混编时 Tab 切兵种，平时 Tab 或 Backspace 切${hqLabel}`,
        icon(hqIconKey, v.skinMode) || glyph('hq'),
        hqCount > 1 ? hqCount : undefined,
        hqCount > 0 ? '' : 'empty',
      ),
    ]

    const groupButtons = activeGroups.map(g => {
      const tip = `编队 ${g.digit}（共 ${g.total}：${g.summary}）　[${g.digit}] 选中 · 双击定位 · Shift+${g.digit} 增编 · Ctrl+${g.digit} 覆盖`
      const portrait = wcGroups
        ? wcPortrait(g.iconId, v.skinMode, roster) + '<span class="wc-group-life" aria-hidden="true"></span>'
        : `<i>${icon(g.iconId, v.skinMode, roster) || glyph(g.iconId)}</i>`
      return key(
        'group:' + g.digit,
        '编队 ' + g.digit,
        escapeText(tip),
        `${portrait}<kbd>${g.digit}</kbd><b>${g.total}</b>`,
        'rail-btn rail-group' + (g.active ? ' active' : ''),
      )
    })

    if (heroes.length) topButtons.push(heroRail(heroes,selectedIds,v.frame,v.skinMode))
    this.leftRail.innerHTML = groupButtons.length
      ? topButtons.join('') + '<span class="rail-divider" aria-hidden="true"></span>' + groupButtons.join('')
      : topButtons.join('')
    updateVitals()
  }

  prepareRace(race: Sc2Race, rules: MatchRules = 'starcraft'): Promise<void> {
    return this.housing.prepareRace(race, rules)
  }

  revealWeather(frame: HudView['frame']): void {
    this.weather.reveal(frame)
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onGuardKeyDown, {capture: true})
    this.graphicsGuard.dispose()
    this.closeCheatBar()
    this.tooltip()
    const host = this.root
    host.onpointercancel?.(new PointerEvent('pointercancel'))
    host.onpointerdown = null
    host.onpointerup = null
    host.onpointercancel = null
    host.onlostpointercapture = null
    host.onpointermove = null
    host.onchange = null
    host.onclick = null
    host.oncontextmenu = null
    host.onpointerover = null
    host.onpointerout = null
    this.radar.dispose()
    this.radio.dispose()
    this.chatFeed.reset()
    this.campaignHud.dispose()
    this.housing.dispose()
    host.replaceChildren()
  }

  private renderInventoryWell(v: HudView, race: Sc2Race, showWell: boolean): void {
    if (this.inventoryWell.hidden !== !showWell) {
      this.inventoryWell.hidden = !showWell
    }
    if (!showWell) {
      if (this.inventoryKey) {
        this.inventoryKey = ''
        this.inventoryWell.replaceChildren()
        this.inventoryWell.dataset.covered = '1'
      }
      return
    }
    const lead = selectedHudEntity(v)
    const viewerRoster = v.frame.rosterMode ?? v.rosterMode
    const skin = skinForRoster(lead?.rosterMode, viewerRoster, v.skinMode)
    const slotsHtml = renderBagSlots(lead, v.frame, skin, v.mode)
    const covered = !slotsHtml
    const nextKey = covered ? `cov:${race}` : `bag:${race}:${v.mode}:${slotsHtml}`
    if (nextKey === this.inventoryKey) return
    this.inventoryKey = nextKey
    this.inventoryWell.dataset.covered = covered ? '1' : '0'
    this.inventoryWell.innerHTML = covered
      ? ''
      : '<div class="wc-inventory wc-hole-inventory" aria-label="背包">' + slotsHtml + '</div>'
  }

  prepareTutorial(v: HudView) {
    return this.tutorial.prepare(v, !this.cheatForm.hidden)
  }

  render(v: HudView, frameSeconds?: number): void {
    this.lastHudView = v
    this.isRemoteMatch = Boolean(v.isRemote)
    if (v.frame.tick === 0 && this.recipientInitializedForTick !== 0) {
      this.recipients = buildChatRecipients(v)
      this.activeRecipientKey = defaultRecipientKeyForMatch(v.frame)
      this.recipientInitializedForTick = 0
    } else if (v.frame.tick > 0) {
      this.recipientInitializedForTick = v.frame.tick
      if (!this.recipients.length) {
        this.recipients = buildChatRecipients(v)
        this.activeRecipientKey = defaultRecipientKeyForMatch(v.frame)
      }
    }
    if (v.modal !== 'pause' && this.graphicsGuard.active) {
      this.graphicsGuard.cancelAndRevertIfActive()
    }
    if (!this.cheatForm.hidden && (v.modal || v.frame.winner !== null)) {
      this.closeCheatBar()
    }
    const activeRace = resolveActiveRace(v)
    const tick = v.frame.tick
    // A local response on targeting or on the selected squad's opening shot.
    // Simulation time keeps the material still while paused and during postgame.
    if (tick < this.lastTick || activeRace !== this.activePlayerRace) this.pulseAt = -HZ
    const tickChanged = tick !== this.lastTick
    const running = v.playing && !v.modal && v.frame.winner === null
    if (running) {
      const targeting = v.mode !== this.currentMode && v.mode.startsWith('ability:')
      const firing = tickChanged && tick - this.pulseAt >= HZ && v.selection.length > 0 && v.frame.fx.some(fx =>
        fx.type === 'shot' && fx.team === viewerTeamOf(v.frame) && v.selection.some(unit => unit.id === fx.shooterId))
      if (targeting || firing) this.pulseAt = tick
    }
    // Smooth the fantasy relief between snapshots without advancing beyond the match
    // clock. Manual steps, new matches and faction changes use exact ticks.
    if (isWc3Race(activeRace) && activeRace === this.activePlayerRace &&
        tick >= this.lastTick && frameSeconds !== undefined) {
      const dt = running && !document.hidden ? frameSeconds * v.speed : 0
      this.reliefTime = Math.min(tick / HZ, Math.max((tick - 1) / HZ, this.reliefTime + dt))
    } else this.reliefTime = tick / HZ
    const modeChanged = v.mode !== this.currentMode
    this.lastTick = tick
    this.currentMode = v.mode
    this.activePlayerRace = activeRace
    this.activeTechRoster = v.scenario === 'sc2' ? v.frame.rosterMode ?? v.rosterMode : undefined
    syncBattleCursorTheme(activeRace)
    const selSig = v.selection.length ? v.selection.map(e => e.id).join(',') : ''
    let groupsSig = ''
    for (const [k, ids] of v.groups) {
      if (ids.length) groupsSig += `${k}:${ids.join(',')};`
    }
    const pulse = Math.max(0, 1 - (tick - this.pulseAt) / (HZ * .55)) ** 2
    const rules = v.frame.rules ?? 'starcraft'
    this.housing.render(!!v.production, v.production?.quick, activeRace, this.reliefTime, pulse, rules)
    this.header(v, activeRace)
    this.weather.render(v.frame)
    this.renderLeftRail(v, activeRace, selSig, groupsSig)
    this.ambush.render(v)
    syncTeamPaletteFrame(v.frame)
    this.radar.render(v)
    const pingBtn = this.radarRail.querySelector<HTMLButtonElement>('[data-action="radar:ping"]')
    if (pingBtn) pingBtn.classList.toggle('active', v.mode === 'tactical_ping')
    const alliesBtn = this.radarRail.querySelector<HTMLButtonElement>('[data-action="radar:allies"]')
    if (alliesBtn) {
      const allyMode = getAllyColorMode()
      const modeStr = String(allyMode)
      if (alliesBtn.dataset.allyMode !== modeStr) {
        alliesBtn.dataset.allyMode = modeStr
        alliesBtn.classList.toggle('active', allyMode !== 0)
        alliesBtn.dataset.tip = allyColorModeTip(allyMode)
      }
    }
    const externalBag = rules === 'warcraft' && !v.production && this.root.dataset.relief === activeRace
    this.inspector.render(v, isWc3Race(activeRace), externalBag)
    this.renderInventoryWell(v, activeRace, externalBag)
    this.production.render(v)
    if (!v.production) {
      this.commands.render(v, dispatchStatus(v.plan, v.frame))
      this.radio.render(v, frameSeconds)
    }
    this.dialog.render(v)
    this.shortcuts(v, selSig, groupsSig)
    this.tutorial.render(v, !this.cheatForm.hidden)
    this.chatFeed.render(v, !this.cheatForm.hidden)
    this.campaignHud.render(v.frame.campaign, v.muted, v.voiceLang)
    const aim = v.actions.find(a => a.id === v.mode)
    const heroAim = (v.mode.startsWith('ability:hero:') || v.mode.startsWith('ability:ugc:cast:'))
      ? v.selection.find(e => !v.activeSubgroup || e.kind === v.activeSubgroup)?.heroView?.actions.find(a=>'ability:'+a.id===v.mode)
      : undefined
    const label = heroAim?.name ?? (aim ? aim.label : v.mode.startsWith('build:') ? D[v.mode.slice(6) as Kind]?.name : '')
    const line = v.message || (v.mode === 'tactical_ping' ? '战术信号　左键点选小地图或战场位置 · 右键或 Esc 取消'
      : v.mode === 'ability:ghost_deploy' ? `左键定向 · 最远 ${GHOST.range/SC2_SCALE} 格 · 近 ${GHOST.minRange/SC2_SCALE} 格盲区 · 斜纹需补视野 · 右键取消`
      : v.mode === 'heal' ? '优先治疗　左键指定友方地面生物或飞行死神 · 右键取消'
      : label ? label + (heroAim?.targeting==='unit' ? '　左键选择目标单位 · 右键取消' : '　左键指定位置 · 右键取消') : '')
    if (this.messageEl.textContent !== line) this.messageEl.textContent = line
    if (this.activeTip) {
      if (!this.activeTip.isConnected || this.activeTip.hidden) {
        this.tooltip()
      } else if (this.activeTip.dataset.tip !== this.tip.textContent) {
        this.tooltip(this.activeTip)
      }
    }
  }
}
