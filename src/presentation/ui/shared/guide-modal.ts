import {D, type HotkeyPreset, type RosterMode} from '../../../domain/shared.ts'
import {MISSILE_PODS} from '../../../units/missile-pods.ts'

export function renderGuideModal(open: boolean, preset: HotkeyPreset = 'grid', roster: RosterMode = 'custom'): string {
  if (!open) return ''
  const isStd = preset === 'standard'
  const heavy = roster === 'custom' ? MISSILE_PODS.name : D.sc2_marauder.name
  const guideItems: readonly [string, string][] = [
    ['当前方案', isStd
      ? '当前启用「方案 B · 星际 II 标准」——主界面「游戏设置」或局内按 F10 / Esc 暂停终端均可随时切换为「方案 A · 左手分区」。'
      : '当前启用「方案 A · 左手分区（默认）」——主界面「游戏设置」或局内按 F10 / Esc 暂停终端均可随时切换为「方案 B · 星际 II 标准」。'],
    ['胜负规则', '采集晶矿与高能瓦斯建造基地产线，摧毁敌方全部建筑即可获胜；暂停终端内可主动投降并进入战绩结算。'],
    ['三族基建', isStd
      ? 'F1 选空闲工人（Ctrl+F1 全选）：B 基础建筑、V 高级建筑（按原版首字母如 B 兵营 / S 补给站 / E 水晶塔 / G 传送门 / H 孵化所 / S 分裂池），G 采集，R 维修。'
      : 'F1 选空闲工人（Ctrl+F1 全选）：Q 基础建筑、W 高级建筑，建造子菜单统一按两排格子 Q W E R / A S D F 盲按，E 采集，R 维修，X 返回。'],
    ['产兵与进阶', isStd
      ? `兵营 A 枪兵 / D ${heavy} / R 死神 / G 幽灵。虫族 D 工蜂 / V 王虫 / Z 跳虫 / R 蟑螂。星灵 Z 狂热 / S 追猎 / E 哨兵。Z 科技挂件 / C 反应炉 / L 起降。`
      : `产兵按格子顺序 Q W E R T A，兵营 R 训练${heavy}。异虫 11 项为 Q..S / D..Z。Z 科技实验室、C 反应炉（挂件研发固定 Z / C / B），V 起降与主巢升本。`],
    ['交火与施法', isStd
      ? '战斗指令 A 进攻 / M 移动 / S 停止 / H 坚守 / P 巡逻；火蝠 Q 平推，枪兵 T 兴奋剂，追猎 B 闪烁，虫后 V 注卵 / C 铺瘤 / T 输血，圣堂 T 风暴 / F 反馈；Tab 切混编。'
      : '中排 A 进攻 / S 急停 / D 坚守 / F 巡逻 / G 移动；上排统一 Q / W / E 放主动技能（火蝠平推、兴奋剂、闪烁、注卵、灵能风暴、坦克变形均在 Q）；Tab 切混编。'],
    ['宏观调度', '波浪键 ~（数字 1 左侧）轻按开关右侧生产调度台；按住 ~ 不松配 1–4 切产线快速补兵，松开自动返回前线。'],
    ['镜头与编队', '空格跳最近交战警报点，Backspace 循环主基地，F2 选全军，F5 看敌营；0–9 选编队、Ctrl+0–9 编组、Shift+0–9 增编；= / - 调倍速，F10 暂停设置，F12 手册。'],
  ]
  const rows = guideItems.map(([dt, dd]) => `<div class="guide-row"><dt>${dt}</dt><dd>${dd}</dd></div>`).join('')
  return `<div class="shell-guide-backdrop" role="dialog" aria-modal="true" aria-label="指挥手册">
    <section class="shell-guide-dialog v19-boiler-hazard">
      <header class="shell-guide-head">
        <h2>战地指挥手册</h2>
        <button type="button" class="v19-btn" data-ui-cmd="toggle-guide">关闭 · Esc</button>
      </header>
      <div class="shell-guide-crt v19-crt">
        <dl>${rows}</dl>
      </div>
    </section>
  </div>`
}
