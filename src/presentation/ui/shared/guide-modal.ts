import type {HotkeyPreset, RosterMode} from '../../../domain/shared.ts'

export function renderGuideModal(open: boolean, preset: HotkeyPreset = 'grid', roster: RosterMode = 'custom'): string {
  if (!open) return ''
  const isStd = preset === 'standard'
  const heavy = roster === 'custom' ? '啄木鸟' : '劫掠者'
  const presetName = isStd ? '方案 B · 星际 II 标准' : '方案 A · 左手分区（默认）'
  const guideItems: readonly [string, string][] = [
    ['当前方案', `${presetName}。在主界面「游戏设置」或局内 F10 暂停终端切换。混编按 Tab 切换兵种，键位看当前指令卡。`],
    ['胜负规则', '采集晶矿与高能瓦斯建造基地产线，摧毁敌方全部建筑即可获胜；暂停终端内可主动投降并进入战绩结算。'],
    ['三族基建', isStd
      ? 'F1 选空闲工人，Ctrl+F1 全选。B 基础建筑，V 高级建筑，G 采集，SCV 按 R 维修，X 返回上级。'
      : 'F1 选空闲工人，Ctrl+F1 全选。Q 基础建筑，W 高级建筑，子菜单用 Q W E R / A S D F。E 采集，SCV 按 R 维修，X 返回上级。'],
    ['产兵与进阶', isStd
      ? `兵营 A 枪兵 / D ${heavy} / R 死神 / G 幽灵。Z 科技实验室，C 反应堆，L 起降。传送门 Z 狂热者 / S 追猎者 / E 哨兵。异虫主巢 S 选幼虫，Q 产虫后，L 升级。`
      : `产兵用 Q W E R T / A，兵营 R 训练${heavy}。Z 科技实验室，C 反应堆，V 起降。单选兵营科技实验室后按 Q / W / E 研发，完成后其他键位不变。异虫主巢 Q 选幼虫，W 产虫后，Z 升级。`],
    ['交火与施法', isStd
      ? 'A 攻击移动 / M 移动 / S 停止 / H 坚守 / P 巡逻。枪兵 T 兴奋剂，虫后 V 注卵 / C 铺瘤 / T 输血，高阶圣堂 T 风暴 / F 反馈 / C 合体。'
      : 'A 攻击移动 / S 停止 / D 坚守 / F 巡逻 / G 移动。战斗技能固定在 Q W E R。虫后 Q 注卵 / W 铺瘤 / E 输血，高阶圣堂 Q 风暴 / W 反馈 / E 合体。风暴未研发时 Q 留空。'],
    ['变形与卸载', isStd
      ? '维京 D 降落 / E 起飞，寡妇雷 E 潜地 / D 起身。运输机、王虫和两种模式的折跃棱镜都按 D 卸载。'
      : '维京 Q 切换形态，寡妇雷 Q 潜地或起身。运输机、王虫和两种模式的折跃棱镜都按 R 卸载。'],
    ['混选操作', '正反操作同键时，按 Shift 加原键执行反向操作。'
      + (isStd ? '' : '地上地下的寡妇雷混选时，Q 潜地，Shift+Q 起身。')
      + (roster === 'custom' ? (isStd ? '幽灵站卧混选时，V 部署，Z 收架。' : '幽灵站卧混选时，R 部署，Shift+R 收架。') : '')],
    ['宏观调度', '轻按 ~ 开关生产调度台。按住 ~ 配合数字键切换产线，松开返回前线。'
      + (isStd ? '' : '异虫「孵化场」页沿用幼虫键位 Q W E R T / A S D F G / Z，另按 C 产虫后。')],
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
