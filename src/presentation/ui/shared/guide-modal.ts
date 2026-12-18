const guideItems: readonly [string, string][] = [
  ['胜负规则', '采集晶矿与高能瓦斯建造基地产线，摧毁敌方全部建筑即可获胜；暂停菜单内可主动投降并进入双页签战绩结算。'],
  ['SCV 基建', 'F3 选空闲 SCV：Q 基础建筑（基地/补给站/精炼厂/兵营/工程站/地堡/防空塔），W 高级建筑（重工/军械库/星港/聚变核心/幽灵军校），F 或右键维修机械与建筑。'],
  ['挂件与变形', '兵营/重工厂/星港按 Z 加挂科技实验室、C 加挂反应炉（双槽并发造兵），按 L 起飞互换挂件；基地按 W 升星轨总部、E 升行星要塞。'],
  ['特色兵种', '自研火蝠 07 按 Q 定向平推；陆战队员/劫掠者按 T 注射兴奋剂；攻城坦克/维京/恶火/解放者/寡妇雷按 E 切换形态；战列舰 E 大和炮 / T 战术折跃。'],
  ['版本与配音', '对战大厅与局内 GM 面板均支持随时切换「新做兵种优先（火蝠07 + 机枪兵08） ↔ 星际 II 原版模型」及「中/英配音」。'],
  ['宏观调度', '轻按 B 打开生产调度面板，1–4 快速切换兵营 / 重工厂 / 星港 / 指挥中心批量训练。'],
  ['镜头与时间', '中键拖拽或方向键/屏幕边缘平移，滚轮缩放，空格回基地，V 看敌营，J 跳交战区；Tab 切倍速，P / Esc 暂停。'],
]

export function renderGuideModal(open: boolean): string {
  if (!open) return ''
  const rows = guideItems.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('')
  return `<div class="shell-guide-backdrop" role="dialog" aria-modal="true" aria-label="指挥手册">
    <section class="shell-guide-dialog sc2-frame-box">
      <header>
        <h2>指挥手册</h2>
        <button type="button" class="sc2-small-btn" data-ui-cmd="toggle-guide">关闭 (Esc)</button>
      </header>
      <dl>${rows}</dl>
    </section>
  </div>`
}
