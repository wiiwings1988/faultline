import type {ConsoleView as HudView} from '../console.ts'
import {
  D, GM_TECH_ABILITIES, GM_UPGRADE_CHAINS, HZ, STARCRAFT_CHEATS, gmAllowsUpgrade, military,
  type HotkeyPreset, type Kind, type RosterMode, type Sc2Race,
} from '../../domain/shared.ts'
import {
  isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, isSc2ZergKind, SC2_SCALE,
} from '../../units/sc2-terran.ts'
import {sc2DataUnitForKind} from '../../units/sc2-gamedata.generated.ts'
import {MISSILE_PODS} from '../../units/missile-pods.ts'
import {GHOST} from '../../units/ghost.ts'
import {Housing} from './housing.mjs'
import {Communications, type RadioOptions} from './communications.ts'
import {CommandDeck, key} from './controls.ts'
import {icon, unitName} from './icons.ts'
import {ProductionPanel} from './production.ts'
import {dispatchStatus} from './dispatch.ts'
import {glyph, stamps} from './glyphs.ts'
import {Inspector} from './inspector.ts'
import {Radar, type MapInput} from './radar.ts'
import {AmbushEdges} from './ambush.ts'
import {TutorialPanel, type TutorialOptions} from './tutorial.ts'
import {v19UiArt} from '../ui/shared/v19-art.ts'
import {syncBattleCursorTheme} from '../ui/shared/cursors.ts'
import {installV19Foundry} from '../ui/shared/v19-foundry.ts'

function timer(tick: number): string {
  const seconds = Math.floor(tick / HZ)
  return [Math.floor(seconds / 60), seconds % 60].map(v => String(v).padStart(2, '0')).join(':')
}

const shell = `${stamps}
<header class="hud-top">
  <div class="hud-port">
    ${key('battle-menu', '菜单', '打开对局菜单', '菜单')}
    ${key('start', '开始演练', 'Enter　开始演练', glyph('start') + '开始')}
    ${key('freeze', '暂停', '暂停对局，保留战场画面', glyph('pause') + '暂停')}
  </div>
  <div class="hud-bank telemetry">
    <span data-tip="战场时间">${glyph('clock')}<b id="hud-time"></b></span>
    <span id="hud-money-box" data-tip="晶矿 / 辉晶储量">${glyph('mineralCluster')}<b id="hud-money"></b></span>
    <span id="hud-gas-box" data-tip="高能瓦斯储量" hidden>${glyph('gasCells')}<b id="hud-gas">0</b></span>
    <span id="hud-pop-box" data-tip="已用人口 / 上限">${glyph('capacity')}<b id="hud-pop"></b></span>
  </div>
</header>
<aside class="hud-message" role="status"></aside>
<form class="hud-cheat-bar" aria-label="星际秘籍指令栏" autocomplete="off" hidden>
  <div class="hud-cheat-suggest" aria-label="快捷秘籍与科技候选"></div>
  <div class="hud-cheat-row">
    <span class="cheat-tag">[GM指令]</span>
    <input class="hud-cheat-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
      placeholder="输入指令，如 显示GM面板 / 重看新手引导 / show me the money…" aria-label="输入星际秘籍、场景切换或科技指令">
    <span class="cheat-hint"><kbd>Tab</kbd> 补全 · <kbd>Enter</kbd> 执行 · <kbd>Esc</kbd> 关闭</span>
  </div>
</form>
<nav class="hud-left-rail" aria-label="战场全局快捷栏" hidden></nav>
<nav class="extra-groups"></nav>
<footer class="hud-deck">
  <canvas class="housing" aria-hidden="true"></canvas>
  <canvas class="housing-fg" aria-hidden="true"></canvas>
  <div class="radar glass"><canvas id="minimap" aria-label="战术小地图" data-tip="左键定位镜头　右键下令"></canvas></div>
  <nav class="hud-groups"></nav>
  <div class="inspector"></div>
  <div class="radio">
    <div class="glass"><canvas aria-label="前线通讯员"></canvas></div>
    <span class="pilot-light"></span><div class="readout">前线通讯</div>
  </div>
  <div class="hud-actions"></div>
  <div class="quick-queue"></div>
  <div class="factory-dock"></div>
</footer>
<aside class="factory-panel" aria-label="生产调度"></aside>
<div class="hud-tip" role="tooltip" hidden></div>
<div class="hud-modal" hidden></div>`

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
  ['时间', 'Tab 切换倍速，P 暂停。发出首条命令也可启动演练。'],
  ['秘籍', '对局中按 Enter 输入「显示GM面板」打开面板。指令栏也支持 show me the money、black sheep wall 等经典指令。'],
].map(([title, text]) => '<dt>' + title + '</dt><dd>' + text + '</dd>').join('')

function buildSc2Help(race: Sc2Race, preset: HotkeyPreset, roster: RosterMode): string {
  const isStd = preset === 'standard'
  const stance = isStd ? 'V' : 'R'
  const mixedPack = isStd ? 'Z' : 'Shift+R'
  const heavy = unitName('sc2_marauder', roster)
  const presetName = isStd ? '方案 B · 星际 II 标准' : '方案 A · 左手分区（默认）'
  const presetHint = `${presetName}。按 F10 在暂停终端切换方案。混编按 Tab 切换兵种，键位看当前指令卡。`
  const orders = isStd
    ? 'A 攻击移动 / M 移动 / S 停止 / H 坚守 / P 巡逻。'
    : 'A 攻击移动 / S 停止 / D 坚守 / F 巡逻 / G 移动。战斗技能固定在 Q W E R，未解锁的技能留空。'
  const mixedHint = '混选时若正反操作同键，按 Shift 加原键执行反向操作。'
  if (race === 'zerg') {
    return [
      ['当前键位', presetHint],
      ['战斗指令', orders + mixedHint],
      ['胜负目标', '铺展菌毯并孵化虫群吞噬矿脉，摧毁敌方全部建筑即可获胜。'],
      ['工蜂变异', isStd
        ? '工蜂支持自动续采（建造完毕或停步后自动回矿/补气）。B 基础建筑（H 孵化场 / E 萃取场 / S 分裂池 / V 进化腔 / R 蟑螂巢 / B 毒爆巢 / C 脊针 / A 孢子），V 高级建筑。'
        : '工蜂支持自动续采（建造完毕或停步后自动回矿/补气）。Q 基础建筑、W 高级建筑，子菜单用 Q W E R / A S D F，E 采集，X 返回。'],
      ['主巢孵化', isStd
        ? '选中孵化场后，S 选幼虫，Q 产虫后，P 王虫提速，L 升虫穴或虫巢。幼虫变异用 D 工蜂 / V 王虫 / Z 跳虫 / R 蟑螂 / H 刺蛇 / T 飞龙 / C 腐化 / A 百生兽 / F 感染 / E 飞蛇 / U 雷兽。'
        : '选中孵化场后，Q 选幼虫，W 产虫后，A 王虫提速，Z 升虫穴或虫巢。幼虫按 Q W E R T / A S D F G / Z 变异。~ 调度台「孵化场」页沿用幼虫键位，C 产虫后。'],
      ['虫后与技能', isStd
        ? '虫后 V 注卵 / C 铺菌毯瘤 / T 输血。跳虫和刺蛇 E 变异，蟑螂 V 变破坏者，破坏者 C 胆汁，感染者 F 真菌，飞蛇 D 绑架 / B 毒云。'
        : '虫后 Q 注卵 / W 铺菌毯瘤 / E 输血。破坏者 Q 胆汁，感染者 Q 真菌，飞蛇 Q 绑架 / W 毒云。'],
      ['王虫与眼虫', isStd
        ? '王虫 V 变眼虫，D 卸载。王虫和眼虫均按 B 开始或停止铺毯。'
        : '王虫 Q 变眼虫，W 开始或停止铺毯，R 卸载。变成眼虫后按 Q 开始或停止铺毯。'],
      ['左侧编队与空格', '左侧上方是生产调度和基地，下方只显示已编组的部队。Ctrl + 数字保存编队，点击头像选组，再点定位。空格回看交战位置。'],
      ['星际秘籍', '局内按 Enter 输入「显示GM面板」打开面板。指令栏也支持 show me the money、black sheep wall、operation cwal、power overwhelming 等经典秘籍。'],
    ].map(([title, text]) => '<dt>' + title + '</dt><dd>' + text + '</dd>').join('')
  }
  if (race === 'protoss') {
    return [
      ['当前键位', presetHint],
      ['战斗指令', orders + mixedHint],
      ['胜负目标', '构筑水晶塔灵能矩阵折跃星灵大军，摧毁敌方全部建筑即可获胜。'],
      ['探机折跃', isStd
        ? '探机放下折跃信标后自动回矿续采：B 基础建筑（N 枢纽 / E 水晶塔 / A 同化炉 / G 传送门 / F 锻炉 / Y 控制核心 / C 光子炮台），V 高级建筑。'
        : '探机放下折跃信标后自动回矿续采：Q 基础建筑、W 高级建筑，子菜单按格子顺序 Q W E R / A S D F 折跃，E 采集。'],
      ['折跃与星舰', isStd
        ? '传送门：Z 狂热者 / S 追猎者 / E 哨兵 / H 使徒 / T 高阶圣堂 / D 暗影圣堂（G/M 切换折跃门）；星灵枢纽 C 星空加速。'
        : '传送门/机械台/星门统一按格子顺序 Q W E R T A 生产（Z 切换折跃门）；星灵枢纽 E 星空加速。'],
      ['灵能施法', isStd
        ? '追猎者 B 闪烁，哨兵 G 守护盾，干扰者 V 净化新星。高阶圣堂 T 灵能风暴 / F 反馈。高阶和暗影圣堂均按 C 合体。'
        : '追猎者 Q 闪烁，哨兵 Q 守护盾，干扰者 Q 净化新星。高阶圣堂 Q 灵能风暴 / W 反馈。风暴未研发时 Q 留空，反馈仍用 W。高阶和暗影圣堂均按 E 合体。'],
      ['折跃棱镜', isStd ? 'E 切换运输与相位模式，两种模式均按 D 卸载。' : 'Q 切换运输与相位模式，两种模式均按 R 卸载。'],
      ['左侧编队与空格', '左侧上方是生产调度和基地，下方只显示已编组的部队。Ctrl + 数字保存编队，点击头像选组，再点定位。空格回看交战位置。'],
      ['星际秘籍', '局内按 Enter 输入「显示GM面板」打开面板。指令栏也支持 show me the money、black sheep wall、operation cwal、power overwhelming 等经典秘籍。'],
    ].map(([title, text]) => '<dt>' + title + '</dt><dd>' + text + '</dd>').join('')
  }
  return [
    ['当前键位', presetHint],
    ['战斗指令', orders + mixedHint],
    ['胜负目标', '采集晶矿与高能瓦斯扩张基地，摧毁敌方全部建筑即可获胜。'],
    ['SCV 基建', isStd
      ? 'SCV 建造与维修完毕后自动回矿/补气：B 基础建筑（C 基地 / S 补给站 / R 精炼厂 / B 兵营 / E 工程站 / U 地堡 / T 防空塔），V 高级建筑，R 维修，G 采集。'
      : 'SCV 建造与维修完毕后自动回矿/补气：Q 基础建筑、W 高级建筑，子菜单按格子顺序 Q W E R / A S D F 建造，E 采集，R 维修，T 暂停施工。'],
    ['产兵与挂件', isStd
      ? `兵营 A 枪兵 / F 火蝠 / R 死神 / D ${heavy} / G 幽灵` + (roster === 'custom' ? ' / E 医护' : '') + '。底排 Z 加挂科技实验室、C 反应堆、L 起飞降落。基地 B 升星轨、P 升行星要塞。要塞 S 造 SCV，Shift+S 停止。'
      : `兵营/重工/星港上两排按 Q W E R T / A 产兵，兵营 R 训练${heavy}。底排固定 Z 科技实验室、C 反应堆、V 起飞降落。基地 W 升星轨、E 升要塞。星轨 W 扫描、E 矿骡、R 补给。`],
    ['兵营实验室', (isStd
      ? roster === 'custom' ? '点选挂件研发 T 兴奋剂、S 战斗护盾。J 飞羽系统需星港。' : '点选挂件研发 T 兴奋剂、S 战斗护盾、V 震撼弹。'
      : '点选科技实验室，Q 兴奋剂、W 战斗护盾、E ' + (roster === 'custom' ? '飞羽系统（需星港）。' : '震撼弹。') + '研究完成后，其他项目键位不变。')],
    ...(roster === 'custom' ? [[`${MISSILE_PODS.name} 04A`, `在兵营加挂科技实验室后训练。${MISSILE_PODS.erosionTip}停步锁定地面目标，双舱用 ${MISSILE_PODS.open} 秒展开，左右各发一枚反甲导弹。中途移动会取消尚未发射的导弹。脱战后保持展开 ${MISSILE_PODS.hold} 秒，便于短距离换位。`]] : []),
    ...(roster === 'custom' ? [['幽灵 01A', `按 ${stance} 后左键定向，卧倒后自动狙击可见生物。再次按 ${stance} 或移动可收架。站卧混选时 ${stance} 部署、${mixedPack} 收架。小地图菱形标出己方幽灵，虚线扇形表示预览或部署中，实线表示已警戒。遇袭方前两枪看屏边橙色箭头，第三枪起箭头变红，小地图红色虚线圈提示大致范围。`]] : []),
    ['战术技能', isStd
      ? `${roster === 'custom' ? '火蝠 Q 平推，医护 E 治疗。' : '火蝠、'}枪兵和${heavy} T 兴奋剂。幽灵 R 狙击 / E EMP / C 隐形。`
      : `${roster === 'custom' ? '火蝠 Q 平推，医护 Q 治疗。' : '火蝠、'}枪兵和${heavy} Q 兴奋剂。幽灵 Q 狙击 / W EMP / E 隐形。`],
    ['机械与空军', isStd
      ? '坦克和解放者 E 部署 / D 收起，寡妇雷 E 潜地 / D 起身，维京 D 降落 / E 起飞，运输机 B 推进 / D 卸载。'
      : '坦克、维京和解放者 Q 变形。寡妇雷 Q 潜地或起身，地上地下混选时 Q 潜地、Shift+Q 起身。运输机 Q 推进 / R 卸载。'],
    ['左侧编队与空格', '左侧上方是生产调度和基地，下方只显示已编组的部队。Ctrl + 数字保存编队，点击头像选组，再点定位。空格回看交战位置。'],
    ['星际秘籍', '局内按 Enter 输入「显示GM面板」打开面板。指令栏也支持 show me the money、black sheep wall、operation cwal、power overwhelming 等经典秘籍。'],
  ].map(([title, text]) => '<dt>' + title + '</dt><dd>' + text + '</dd>').join('')
}

function resolveActiveRace(v: HudView): Sc2Race {
  if (v.scenario !== 'sc2') return 'terran'
  if (v.frame.playerRace) return v.frame.playerRace
  if (v.playerRace) return v.playerRace
  const allies = v.frame.entities.filter(e => e.team === 0)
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

class Dialog {
  private root: HTMLElement
  private current = ''
  private tab: 'summary' | 'units' = 'summary'
  private lastView?: HudView
  constructor(root: HTMLElement) { this.root = root }
  setTab(next: 'summary' | 'units'): void {
    if (this.tab === next) return
    this.tab = next
    this.current = ''
    if (this.lastView) this.render(this.lastView)
  }

  render(v: HudView): void {
    this.lastView = v
    const {modal, frame, scenario, skinMode} = v
    if (!modal) this.tab = 'summary'
    const activeRace = resolveActiveRace(v)
    const preset: HotkeyPreset = v.hotkeyPreset ?? 'grid'
    const roster = frame.rosterMode ?? v.rosterMode
    const sig = modal ? [modal, this.tab, activeRace, roster, preset, v.voiceLang, v.muted, v.speed, frame.winner, frame.tick, scenario, skinMode, !!v.surrendered, v.mapName].join(':') : ''
    if (sig === this.current) return
    this.current = sig
    this.root.hidden = !modal
    this.root.classList.toggle('freeze-shield', modal === 'freeze')
    if (!modal || modal === 'freeze') { this.root.replaceChildren(); return }
    const swap = scenario === 'training' ? '切换至标准开局' : scenario === 'classic' ? '切换至星际 II 人族' : '切换至训练场 01'
    if (modal === 'help') {
      const manualHtml = scenario === 'sc2'
        ? buildSc2Help(activeRace, preset, roster)
        : legacyHelp
      const manualTitle = activeRace === 'zerg' ? '虫群进化与战术手册' : activeRace === 'protoss' ? '卡拉星灵战术法典' : '战地指挥手册'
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
      const pauseTitle = activeRace === 'zerg' ? '主巢意识 · 暂停' : activeRace === 'protoss' ? '星灵枢纽 · 暂停' : '战术终端 · 暂停'
      const popTitle = activeRace === 'zerg' ? '控制' : activeRace === 'protoss' ? '灵能' : '人口'
      const presetDigest = preset === 'standard'
        ? '当前：星际 II 标准（B/V 建造 · A/M/S/H/P 战斗 · T 兴奋剂 / B 闪烁 / V 注卵 · ~ 调度台）'
        : '当前：左手分区（QWER 固定技能位 · ASDFG 战斗指令 · ~ 调度台 · 空格 警报 · Tab 切兵种）'
      const preferences = `<div class="pause-audio-row">
        ${key('speed', '切换倍速', '切换游戏速度，返回战场后生效', '速度 · ' + v.speed + '×', 'v19-btn')}
        ${key('mute', '切换音效静音', '开启或关闭全局音效与配音', '音效 · ' + (v.muted ? '静音' : '开启'), 'v19-btn')}
        ${key('help', '指挥手册', '查看快捷键', scenario === 'sc2' ? '手册 · F12' : '手册 · H', 'v19-btn')}
      </div>`
      const settingsBlock = scenario === 'sc2'
        ? `<div class="pause-settings" role="group" aria-label="快捷键与音频设置">
            <div class="pause-setting-head">
              <b>快捷键方案</b>
              <span>实时生效 · 自动保存</span>
              ${key('voice-lang', '切换单位配音', '切换单位中英文语音', '配音 · ' + (v.voiceLang === 'en' ? '英文' : '中文'), 'v19-btn')}
            </div>
            <div class="pause-preset-row">
              ${key('hotkey:grid', '方案 A 左手分区', '切换到方案 A，战斗技能固定在 Q W E R', '方案 A · 左手分区', 'v19-btn' + (preset === 'grid' ? ' active amber' : ''))}
              ${key('hotkey:standard', '方案 B 星际 II 标准', '切换到方案 B，按兵种使用经典键位', '方案 B · 星际 II 标准', 'v19-btn' + (preset === 'standard' ? ' active amber' : ''))}
            </div>
            <div class="pause-preset-digest">${presetDigest}</div>
            ${preferences}
          </div>`
        : preferences
      const secondAction = scenario === 'sc2'
        ? (frame.winner === null
          ? key('surrender', '投降', '主动结束本局并进入战绩结算', '投降并结算', 'v19-btn pause-danger')
          : key('scenario', swap, '更改阵容会重开本局', swap, 'v19-btn'))
        : key('scenario', swap, '更改阵容会重开本局', swap, 'v19-btn')
      const extraSurrender = scenario !== 'sc2' && frame.winner === null
        ? key('surrender', '投降', '主动结束本局并进入战绩结算', '投降并结算', 'v19-btn pause-danger pause-primary-span')
        : ''
      return void (this.root.innerHTML = `<section role="dialog" aria-modal="true" class="pause-dialog v19-boiler-hazard" data-race="${activeRace}" aria-label="演练暂停">
        <div class="v19-modal-titleplate v19-plate-box"><h2>${pauseTitle}</h2></div>
        <div class="pause-crt v19-crt">
          <div class="crt-kpis">
            <div><span>用时</span><b>${timer(frame.tick)}</b></div>
            <div><span>歼敌</span><b>${frame.kills}</b></div>
            <div><span>${frame.gas !== undefined ? '晶矿' : '辉晶'}</span><b>${Math.floor(frame.money)}</b></div>
            <div><span>${popTitle}</span><b>${frame.pop}/${frame.cap}</b></div>
          </div>
          ${settingsBlock}
        </div>
        <div class="pause-grid">
          <div class="v19-hazard-collar pause-primary-span">
            ${key('close', '返回战场', 'Esc / F10　继续当前对局', '返回战场', 'v19-btn amber pause-primary')}
          </div>
          ${key('restart', '重开本局', '按当前地图与编制重新开始', '重开本局', 'v19-btn')}
          ${secondAction}
          ${extraSurrender}
          ${key('lobby', '返回对战大厅', '退出当前对局，返回选族与选图大厅', '返回大厅', 'v19-btn')}
          ${key('menu', '返回主菜单', '退出当前对局，回到开始画面', '返回主页', 'v19-btn')}
        </div>
      </section>`)
    }

    const win = frame.winner === 0
    const title = win ? '战区胜利' : '中枢陷落'
    const allies = frame.entities.filter(e => e.team === 0 && e.hp > 0 && e.started !== false)
    const enemies = frame.entities.filter(e => e.team === 1)
    const liveCount = (k: Kind) => allies.filter(e => e.kind === k).length
    const peakCount = (k: Kind) => Math.max(liveCount(k), v.peaks?.[k] ?? 0)

    const playerRace = scenario === 'sc2'
      ? (frame.playerRace ?? (allies.some(e => isSc2ZergKind(e.kind)) ? 'zerg' : allies.some(e => isSc2ProtossKind(e.kind)) ? 'protoss' : 'terran'))
      : 'terran'
    const playerRaceCn = playerRace === 'zerg' ? '异虫' : playerRace === 'protoss' ? '星灵' : '人类'

    let units: Kind[]
    let facilities: Kind[]
    if (scenario === 'sc2') {
      const seenKeys = [...new Set<Kind>([
        ...(Object.keys(v.peaks ?? {}) as Kind[]),
        ...allies.map(e => e.kind),
      ])].filter(k =>
        k !== 'ore' && k !== 'sc2_mineral' && k !== 'sc2_geyser' && k !== 'sc2_larva' && k !== 'sc2_egg' &&
        (isSc2Kind(k) || k === 'firebat' || k === 'marine'),
      )
      units = seenKeys.filter(k => !D[k]?.building)
      facilities = seenKeys.filter(k => !!D[k]?.building)
      if (!units.length) {
        units = playerRace === 'zerg'
          ? ['sc2_drone', 'sc2_zergling', 'sc2_hydralisk']
          : playerRace === 'protoss'
            ? ['sc2_probe', 'sc2_zealot', 'sc2_stalker']
            : ['sc2_scv', 'sc2_marine', 'firebat']
      }
      if (!facilities.length) {
        facilities = playerRace === 'zerg'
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
      ? (playerRace === 'zerg' ? ['sc2_drone'] : playerRace === 'protoss' ? ['sc2_probe'] : ['sc2_scv'])
      : ['worker']
    const combatLive = units.filter(k => !isWorkerKind(k)).reduce((s, k) => s + liveCount(k), 0)
    const combatPeak = units.filter(k => !isWorkerKind(k)).reduce((s, k) => s + peakCount(k), 0)
    const workerLive = workerKinds.reduce((s, k) => s + liveCount(k), 0)
    const workerPeak = workerKinds.reduce((s, k) => s + peakCount(k), 0)
    const structLive = facilities.reduce((s, k) => s + liveCount(k), 0)
    const structPeak = facilities.reduce((s, k) => s + peakCount(k), 0)

    const aiRaceCn = enemies.some(e => isSc2ZergKind(e.kind))
      ? '异虫'
      : enemies.some(e => isSc2ProtossKind(e.kind))
        ? '星灵'
        : '人类'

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
    const popLabel = playerRace === 'zerg' ? '控制' : playerRace === 'protoss' ? '灵能' : '人口'
    const workerLabel = playerRace === 'zerg' ? '工蜂单位' : playerRace === 'protoss' ? '探机单位' : '工程单位'
    const facilityLabel = playerRace === 'zerg' ? '虫巢建筑' : playerRace === 'protoss' ? '星灵建筑' : '战区设施'
    const summaryCrt = `<div class="crt-kpis">
        <div><span>用时</span><b>${timer(frame.tick)}</b></div>
        <div><span>歼敌</span><b>${frame.kills}</b></div>
        <div><span>${frame.gas !== undefined ? '晶矿' : '辉晶'}</span><b>${Math.floor(frame.money)}</b></div>
        <div><span>${popLabel}</span><b>${frame.pop}/${frame.cap}</b></div>
      </div>
      <div class="crt-matchup" aria-label="${escapeText(mapTitle(frame.map ?? v.map, v.mapName))}">
        <div class="crt-side-row ${win ? 'winner' : 'loser'}">
          <b>指挥官 · ${playerRaceCn}</b>
          <em class="crt-outcome">${win ? '❖ ' : ''}${playerOutcome}</em>
        </div>
        <div class="crt-side-row ${!win ? 'winner' : 'loser'}">
          <b>电脑 AI · ${aiRaceCn}</b>
          <em class="crt-outcome">${!win ? '❖ 胜利' : '战败'}</em>
        </div>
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

    const crownImg = playerRace === 'zerg'
      ? v19UiArt.crestZerg
      : playerRace === 'protoss'
        ? v19UiArt.crestProtoss
        : (win ? v19UiArt.victoryCrest : v19UiArt.crestTerran)

    this.root.innerHTML = `<section role="dialog" aria-modal="true" class="score-dialog v19-boiler-hazard" data-race="${playerRace}" data-outcome="${win ? 'victory' : 'defeat'}" aria-label="${title}">
      <div class="score-crown" aria-hidden="true">
        <img class="v19-crest-img" alt="" src="${crownImg}">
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
          ${key('restart', '再战一局', 'Enter　同地图与编制立即重开一局', '再战一局', 'v19-btn amber score-primary')}
        </div>
        ${key('close', '查看战场', 'Esc　返回冻结战场自由移动镜头观察残局', '查看战场', 'v19-btn')}
        ${key('lobby', '返回大厅', '回到选族与选图大厅重新配置', '返回大厅', 'v19-btn')}
        ${key('menu', '返回主页', '回到断层前线主菜单画面', '返回主页', 'v19-btn')}
      </div>
    </section>`
  }
}

function escapeText(text: string): string {
  return text.replace(/[&<>"']/g, ch =>
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;')
}

type CheatSuggestion = {
  readonly code: string
  readonly label: string
  readonly search: string
  readonly race?: Sc2Race
  readonly upgradeId?: string
}

const CHEAT_SUGGESTIONS: readonly CheatSuggestion[] = [
  {code: '显示GM面板', label: '显示 GM 面板', search: '显示gm面板'},
  {code: '隐藏GM面板', label: '隐藏 GM 面板', search: '隐藏gm面板'},
  {code: '重看新手引导', label: '重看新手引导', search: '重看新手引导 教学'},
  {
    code: '美术场景',
    label: '美术场景 · 切换地表/白盒',
    search: '美术场景 美术地形 美术地表 切换地形 切换地表 切换场景 正式地表 矿区地表 风暴矿脊 art scene terrain',
  },
  {
    code: '坐标白盒',
    label: '坐标白盒 · 切回网格训练场',
    search: '坐标白盒 白盒 白盒场景 白盒地形 whitebox grid',
  },
  {
    code: '晴天',
    label: '美术场景 · 晴天',
    search: '晴天 天气晴 美术晴天 weather clear',
  },
  {
    code: '降雨',
    label: '美术场景 · 降雨',
    search: '降雨 雨天 下雨 雨景 天气雨 weather rain',
  },
  {
    code: '降雪',
    label: '美术场景 · 降雪',
    search: '降雪 雪天 雪景 下雪 天气雪 weather snow',
  },
  {
    code: '沙尘暴',
    label: '美术场景 · 沙尘暴',
    search: '沙尘暴 沙墙 风沙 weather sand storm',
  },
  {
    code: '阵风',
    label: '美术场景 · 阵风',
    search: '阵风 强风 大风 weather wind',
  },
  ...STARCRAFT_CHEATS.map(c => ({
    code: c.code,
    label: `${c.nameZh} · ${c.code}`,
    search: [c.code, c.nameZh, c.descZh, ...c.aliases].join(' ').toLowerCase(),
  })),
  {code: ' full tech'.trim(), label: '全满科技 (技能+Lv.3)', search: 'full tech all tech 全满科技 解锁全科技'},
  {code: '全技能', label: '全兵种技能 (不改攻防)', search: 'medieval man all skills 全技能 兵种技能'},
  {code: '满攻防', label: '满级攻防护盾 Lv.3', search: '3/3 max upgrades 满攻防 三攻三防'},
  {code: '秒完在研', label: '秒完当前建造与在研', search: 'instant finish 秒完在研 秒完建造'},
  {code: '敌方满科技', label: '敌方 AI 全满科技', search: 'enemy tech 敌方满科技'},
  ...GM_TECH_ABILITIES.map(a => ({
    upgradeId: a.id,
    code: a.aliases[0],
    label: `解锁·${a.nameZh} (${a.unitZh})`,
    search: [a.id, a.nameZh, a.unitZh, ...a.aliases].join(' ').toLowerCase(),
    race: a.race,
  })),
  ...GM_UPGRADE_CHAINS.map(ch => ({
    code: ch.aliases[0],
    label: `${ch.nameZh} +1级`,
    search: [ch.key, ch.nameZh, ...ch.aliases].join(' ').toLowerCase(),
    race: ch.race,
  })),
]

/** Read-only HUD adapter. Every action is routed through the same command port as the keyboard. */
export class Hud {
  private housing: Housing
  private radio: Communications
  private production: ProductionPanel
  private inspector: Inspector
  private radar: Radar
  private ambush: AmbushEdges
  private tutorial: TutorialPanel
  private commands: CommandDeck
  private dialog: Dialog
  private root: HTMLElement
  private leftRail: HTMLElement
  private leftRailKey = ''
  private leftRailFastKey = ''
  private groups: HTMLElement
  private extraGroups: HTMLElement
  private groupKey = ''
  private groupFastKey = ''
  private messageEl: HTMLElement
  private tip: HTMLElement
  private cheatForm: HTMLFormElement
  private cheatInput: HTMLInputElement
  private cheatSuggest: HTMLElement
  private currentSuggestions: CheatSuggestion[] = []
  private activePlayerRace: Sc2Race = 'terran'
  private pulseAt = -HZ
  private lastTick = -1
  private activeTechRoster?: RosterMode
  private cheatHistory: string[] = []
  private cheatHistoryIdx = -1
  private uiSound?: (cue: string) => void
  private activeTip?: HTMLElement
  private hoverButton?: HTMLButtonElement
  private currentMode = ''
  private head = ''

  constructor(
    host: HTMLElement,
    use: (id: string, shift?: boolean) => void,
    map: MapInput,
    uiSound?: (cue: string) => void,
    tutorialOptions?: TutorialOptions,
    radio?: RadioOptions,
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
    this.dialog = new Dialog(host.querySelector('.hud-modal')!)
    this.leftRail = host.querySelector('.hud-left-rail')!
    this.ambush = new AmbushEdges(host)
    this.tutorial = new TutorialPanel(host, tutorialOptions)
    this.groups = host.querySelector('.hud-groups')!
    this.extraGroups = host.querySelector('.extra-groups')!
    this.messageEl = host.querySelector<HTMLElement>('.hud-message')!
    this.tip = host.querySelector('.hud-tip')!
    this.cheatForm = host.querySelector<HTMLFormElement>('.hud-cheat-bar')!
    this.cheatInput = host.querySelector<HTMLInputElement>('.hud-cheat-input')!
    this.cheatSuggest = host.querySelector<HTMLElement>('.hud-cheat-suggest')!
    this.uiSound = uiSound

    this.cheatForm.addEventListener('pointerdown', e => e.stopPropagation())
    this.cheatForm.addEventListener('click', e => {
      const pill = (e.target as Element).closest<HTMLButtonElement>('[data-cheat-pill]')
      if (!pill) return
      e.preventDefault()
      e.stopPropagation()
      const code = pill.dataset.cheatPill?.trim()
      this.closeCheatBar()
      if (code) {
        if (this.cheatHistory[0] !== code) this.cheatHistory.unshift(code)
        if (this.cheatHistory.length > 16) this.cheatHistory.length = 16
        use('cheat:' + code)
      }
    })
    this.cheatInput.addEventListener('input', () => this.refreshCheatSuggestions())
    this.cheatForm.addEventListener('keydown', e => {
      e.stopPropagation()
      if (e.isComposing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        uiSound?.('uiClose')
        this.closeCheatBar()
      } else if (e.key === 'Tab' && this.currentSuggestions.length > 0) {
        e.preventDefault()
        this.cheatInput.value = this.currentSuggestions[0].code
        this.refreshCheatSuggestions()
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
      const code = this.cheatInput.value.trim()
      this.closeCheatBar()
      if (code) {
        if (this.cheatHistory[0] !== code) this.cheatHistory.unshift(code)
        if (this.cheatHistory.length > 16) this.cheatHistory.length = 16
        use('cheat:' + code)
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
    host.oncontextmenu = e => e.preventDefault()
    host.onpointerover = e => {
      const target = e.target as Element
      const btn = target.closest<HTMLButtonElement>('button:not(:disabled)')
      if (btn && btn !== this.hoverButton) {
        this.hoverButton = btn
        uiSound?.('uiHover')
      }
      this.tooltip(target.closest<HTMLElement>('[data-tip]') ?? undefined)
    }
    host.onpointerout = e => {
      const btn = (e.target as Element).closest<HTMLButtonElement>('button')
      if (btn && btn === this.hoverButton && (!e.relatedTarget || !btn.contains(e.relatedTarget as Node))) {
        this.hoverButton = undefined
      }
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
    const clock = timer(f.tick)
    const money = Math.floor(f.money)
    const gas = f.gas !== undefined ? Math.floor(f.gas) : undefined
    const ignoreSupply = Boolean(f.cheats?.ignoreSupply)
    const frozen = v.modal === 'freeze'
    const head = [race, money, gas, f.pop, f.cap, ignoreSupply, clock, v.playing, ended, frozen].join()
    if (head === this.head) return
    this.head = head
    const text = (selector: string, value: string | number) => {
      const el = this.root.querySelector(selector)!
      if (el.textContent !== String(value)) el.textContent = String(value)
    }
    text('#hud-time', clock)
    text('#hud-money', money)
    this.root.querySelector<HTMLElement>('#hud-gas-box')!.hidden = gas === undefined
    if (gas !== undefined) text('#hud-gas', gas)
    text('#hud-pop', f.pop + '/' + f.cap)
    this.root.querySelector('#hud-pop')!.classList.toggle('low', !ignoreSupply && f.pop >= f.cap)
    this.root.querySelector<HTMLElement>('#hud-pop-box')!.dataset.tip =
      race === 'zerg' ? '虫群控制 / 王虫上限' : race === 'protoss' ? '已用灵能 / 水晶塔上限' : '已用补给 / 上限'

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
          (live ? ids.length : '−') + '</b>', active ? 'active' : '', !live && !v.selection.some(e => e.team === 0))
      }).join('')
      this.extraGroups.innerHTML = groups.filter(([n]) => !/[1-4]/.test(n)).map(([n, count]) =>
        key('group:' + n, '编队 ' + n, '选择编队，再按一次定位', '<kbd>' + n + '</kbd>' + glyph('army') + count)).join('')
    }
  }

  private refreshCheatSuggestions(): void {
    const q = this.cheatInput.value.trim().toLowerCase()
    const race = this.activePlayerRace
    const available = CHEAT_SUGGESTIONS.filter(s => !s.upgradeId || gmAllowsUpgrade(s.upgradeId, this.activeTechRoster))
    let list: CheatSuggestion[]
    if (!q) {
      const defaults = [
        '显示GM面板',
        '美术场景',
        'show me the money',
        'black sheep wall',
        'full tech',
        '全技能',
        '满攻防',
        '秒完在研',
      ]
      list = defaults
        .map(code => available.find(s => s.code === code))
        .filter((s): s is CheatSuggestion => Boolean(s))
      const raceExtras = available.filter(s => s.race === race).slice(0, 2)
      list.push(...raceExtras)
    } else {
      const compact = q.replace(/\s+/g, '')
      list = available
        .filter(s => s.search.includes(q) || s.search.replace(/\s+/g, '').includes(compact))
        .sort((a, b) => Number(b.race === race) - Number(a.race === race))
        .slice(0, 7)
    }
    this.currentSuggestions = list
    this.cheatSuggest.innerHTML = list.map(s =>
      `<button type="button" class="cheat-pill" data-cheat-pill="${escapeText(s.code)}">${escapeText(s.label)}</button>`,
    ).join('')
  }

  openCheatBar(): boolean {
    if (!this.cheatForm.hidden && document.activeElement === this.cheatInput) {
      this.uiSound?.('uiClose')
      this.closeCheatBar()
      return true
    }
    this.cheatForm.hidden = false
    this.cheatHistoryIdx = -1
    this.refreshCheatSuggestions()
    this.cheatInput.focus({preventScroll: true})
    this.cheatInput.select()
    this.uiSound?.('uiPopup')
    return true
  }

  closeCheatBar(): void {
    if (this.cheatForm.hidden) return
    this.cheatForm.hidden = true
    this.cheatHistoryIdx = -1
    this.cheatInput.value = ''
    if (document.activeElement === this.cheatInput) this.cheatInput.blur()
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
    const fastKey = `${v.frame.tick}|${race}|${roster??''}|${v.skinMode}|${v.production?1:0}|${v.activeSubgroup??''}|${selSig}|${groupsSig}|${subSig}`
    if (fastKey === this.leftRailFastKey) return
    this.leftRailFastKey = fastKey
    const allies = v.frame.entities.filter(e => e.team === 0 && e.hp > 0 && e.started !== false)
    const allyById = new Map<number, (typeof allies)[number]>()
    for (const a of allies) allyById.set(a.id, a)

    const hqCount = allies.filter(e => (e.build ?? 1) >= 1 && (
      e.kind === 'sc2_command_center' || e.kind === 'sc2_orbital_command' || e.kind === 'sc2_planetary_fortress' ||
      e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive' ||
      e.kind === 'sc2_nexus'
    )).length
    const prodOpen = Boolean(v.production)
    const selectedIds = new Set(v.selection.map(e => e.id))

    const leadRank = (kind: Kind): number => {
      const du = sc2DataUnitForKind(kind)
      if (du) return du.subgroupPriority
      if (kind === 'firebat') return 82
      if (kind === 'medic') return 78
      if (military({kind})) return 60
      if (!D[kind].building) return 12
      return 5
    }

    const groupDigits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const
    const activeGroups: Array<{digit: string; leadKind: Kind; total: number; active: boolean; summary: string}> = []
    for (const d of groupDigits) {
      const ids = v.groups.get(d)
      if (!ids || !ids.length) continue
      const members = ids.map(id => allyById.get(id)).filter((e): e is (typeof allies)[number] => Boolean(e))
      if (!members.length) continue
      const counts = new Map<Kind, number>()
      let leadKind = members[0].kind
      let bestPrio = -1
      for (const m of members) {
        counts.set(m.kind, (counts.get(m.kind) ?? 0) + 1)
        const p = leadRank(m.kind)
        if (p > bestPrio) { bestPrio = p; leadKind = m.kind }
      }
      const parts = [...counts.entries()]
        .sort((a, b) => leadRank(b[0]) - leadRank(a[0]) || b[1] - a[1])
        .map(([k, n]) => `${unitName(k, roster)}×${n}`)
      const summary = parts.length > 4 ? parts.slice(0, 4).join(' · ') + ` 等${parts.length}类` : parts.join(' · ')
      const active = members.length === selectedIds.size && members.every(m => selectedIds.has(m.id))
      const remembered = v.groupSubgroups?.get(d)
      const avatarKind = active && v.activeSubgroup && counts.has(v.activeSubgroup)
        ? v.activeSubgroup
        : remembered && counts.has(remembered)
          ? remembered
          : leadKind
      activeGroups.push({digit: d, leadKind: avatarKind, total: members.length, active, summary})
    }

    const sig = [
      race, roster, v.skinMode, hqCount, prodOpen,
      activeGroups.map(g => `${g.digit}:${g.leadKind}:${g.total}:${g.active ? 1 : 0}:${g.summary}`).join('|'),
    ].join(':')
    if (sig === this.leftRailKey) return
    this.leftRailKey = sig

    const hqLabel = race === 'zerg' ? '主巢' : race === 'protoss' ? '星灵枢纽' : '基地'
    const hqIconKey = race === 'zerg' ? 'sc2_hatchery' : race === 'protoss' ? 'sc2_nexus' : 'sc2_command_center'
    const prodLabel = race === 'zerg' ? '虫群孵化' : race === 'protoss' ? '折跃调度' : '生产调度'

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
      const pic = icon(g.leadKind, v.skinMode, roster) || glyph(g.leadKind)
      return key(
        'group:' + g.digit,
        '编队 ' + g.digit,
        escapeText(tip),
        `<i>${pic}</i><kbd>${g.digit}</kbd><b>${g.total}</b>`,
        'rail-btn rail-group' + (g.active ? ' active' : ''),
      )
    })

    this.leftRail.innerHTML = groupButtons.length
      ? topButtons.join('') + '<span class="rail-divider" aria-hidden="true"></span>' + groupButtons.join('')
      : topButtons.join('')
  }

  prepareRace(race: Sc2Race): Promise<void> {
    return this.housing.prepareRace(race)
  }

  dispose(): void {
    this.closeCheatBar()
    this.tooltip()
    this.hoverButton = undefined
    const host = this.root
    host.onpointercancel?.(new PointerEvent('pointercancel'))
    host.onpointerdown = null
    host.onpointerup = null
    host.onpointercancel = null
    host.onlostpointercapture = null
    host.onpointermove = null
    host.onclick = null
    host.oncontextmenu = null
    host.onpointerover = null
    host.onpointerout = null
    this.radar.dispose()
    this.radio.dispose()
    this.housing.dispose()
    host.replaceChildren()
  }

  prepareTutorial(v: HudView) {
    return this.tutorial.prepare(v, !this.cheatForm.hidden)
  }

  render(v: HudView, frameSeconds?: number): void {
    if (!this.cheatForm.hidden && (v.modal || v.frame.winner !== null)) {
      this.closeCheatBar()
    }
    const activeRace = resolveActiveRace(v)
    const tick = v.frame.tick
    // A local response on targeting or on the selected squad's opening shot.
    // Simulation time keeps the material still while paused and during postgame.
    if (tick < this.lastTick || activeRace !== this.activePlayerRace) this.pulseAt = -HZ
    const tickChanged = tick !== this.lastTick
    if (v.playing && !v.modal && v.frame.winner === null) {
      const targeting = v.mode !== this.currentMode && v.mode.startsWith('ability:')
      const firing = tickChanged && tick - this.pulseAt >= HZ && v.selection.length > 0 && v.frame.fx.some(fx =>
        fx.type === 'shot' && fx.team === 0 && v.selection.some(unit => unit.id === fx.shooterId))
      if (targeting || firing) this.pulseAt = tick
    }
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
    this.housing.render(!!v.production, v.production?.quick, activeRace, tick / HZ, pulse)
    this.header(v, activeRace)
    this.renderLeftRail(v, activeRace, selSig, groupsSig)
    this.ambush.render(v)
    this.radar.render(v)
    this.inspector.render(v)
    this.production.render(v)
    if (!v.production) {
      this.commands.render(v, dispatchStatus(v.plan, v.frame))
      this.radio.render(v, frameSeconds)
    }
    this.dialog.render(v)
    this.shortcuts(v, selSig, groupsSig)
    this.tutorial.render(v, !this.cheatForm.hidden)
    const aim = v.actions.find(a => a.id === v.mode)
    const label = aim ? aim.label : v.mode.startsWith('build:') ? D[v.mode.slice(6) as Kind]?.name : ''
    const line = v.message || (v.mode === 'ability:ghost_deploy' ? `左键定向 · 最远 ${GHOST.range/SC2_SCALE} 格 · 近 ${GHOST.minRange/SC2_SCALE} 格盲区 · 斜纹需补视野 · 右键取消`
      : v.mode === 'heal' ? '优先治疗　左键指定友方地面生物或飞行死神 · 右键取消'
      : label ? label + '　左键指定位置 · 右键取消' : '')
    if (this.messageEl.textContent !== line) this.messageEl.textContent = line
    if (this.activeTip) {
      if (!this.activeTip.isConnected || this.activeTip.hidden || ((tickChanged || modeChanged) && !this.activeTip.getClientRects().length)) {
        this.tooltip()
      } else if (this.activeTip.dataset.tip !== this.tip.textContent) {
        this.tooltip(this.activeTip)
      }
    }
  }
}
