# 风暴矿脊 · 工业风貌切换与直达

2026-12-26　[打开主入口定位河岸](../../../../../StarCraft3.html?scene=storm-foundry) · [雨天直达](../../../../../StarCraft3.html?scene=storm-foundry&weather=rain) · [专项结果](../../../../../.work/freeze-industrial/verified/report.json)

## 复现和修复

| 路径 | 修复前 | 修复后 |
| --- | --- | --- |
| GM 从基础地表切到工业风貌 | [首轮带分析器的记录](../../../../../.work/freeze-industrial/before-switch/trace.log)中出现约 7.27 秒帧间隔，随后恢复。 | 地图保留固定灯位，降低材质管线反复编译的开销。地标扫描分帧，切换前用当前场景预热材质。首次切换仍有短顿。 |
| [雨天直达记录](../../../../../.work/freeze-industrial/before-direct-rain/trace.log) | 首帧照明调用了 Three.js 颜色对象不存在的 `addScaledVector`，加载没有完成。 | 舞台光照和环境光照改用颜色乘权重再相加。普通直达与雨天直达都可进入和缩放。 |
| 同一局切回基础地表 | 原有路径同步重建全部 64 个分块。 | 只重建视野及缓冲区内的装饰，保留区域种子和基础地表密度。 |

## 专项复查

从根目录启动实际构建，Chrome 159，1600 × 1000，正常运行对局，无手动模拟步进。运行目录摘要前缀为 `29cec9e5e185`。[专项脚本](../../../../../tests/environment-storm-industry.browser.mjs)核对场景选项、游戏时钟、定位、缩放、试点对照和页面错误。保留了[工业风貌主矿](../../../../../.work/freeze-industrial/verified/switch-industrial.png)、[河岸近景](../../../../../.work/freeze-industrial/verified/switch-near.png)、[缩放后](../../../../../.work/freeze-industrial/verified/switch-wide.png)、[普通直达](../../../../../.work/freeze-industrial/verified/direct-wide.png)和[雨天直达](../../../../../.work/freeze-industrial/verified/rain-wide.png)。

最终记录中，首次切入、切回、再切入对应的最长浏览器帧间隔约为 250、67、183 毫秒。等待期间时钟继续推进，未记录页面错误。首轮使用了 CPU 分析器，最终复查关闭了分析器，浏览器缓存和开局天气也会影响结果。这些数据用于定位长停顿，不能换算为稳定帧率或提速倍数。

本次未刷新制作人的原页面，不确定其具体触发条件。未检查其他地图、主菜单或全量回归。已有页面仍运行载入时的旧代码，另开主入口可载入修复版。
