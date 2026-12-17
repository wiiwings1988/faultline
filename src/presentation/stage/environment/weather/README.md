# 天气表现组件

运行时归属Three.js主舞台，所有位置使用模拟`(x,y)`→世界`(X,0,Z)`，时间由比赛秒数传入。禁止加载旧演练HTML或旧模拟。迁移依据为项目Weather-02和Environment-03.5的自有源码；旧工程只作为迁移时的源资料，当前目录没有运行时归档依赖。

- `wind-field.mjs`：纯场景逻辑。有限空气脉冲、粒子出生后的介质阻尼积分、附着草旗的恢复力。实例隔离，不访问DOM、GPU、随机全局或墙钟。
- `wind-shader.mjs`：相同脉冲与积分方程的GPU实现及显式uniform适配；降水、沙尘、草旗色彩/阴影共用。
- `precipitation.mjs`：世界空间雨线/雪片。头尾使用同一出生历史与参考位置；不是相机前粒子层。
- `rain-impacts.mjs`：同一雨滴在落地时固定的涟漪，后续气流不拖动地面落点。
- `sand-volume.mjs`：世界空间盒内三维积分，包含主沙墙、冠卷、破口、贴地流与强雪悬浮层。用共享相机的opaque深度截断，不用全屏色罩；统一方向与光照来自共享scene。
- `index.mjs`：只读可见快照中的blast驱动局部风；独立thunder计算`flash`，共享Lighting决定真实受光，不创建专用环境灯。

`Weather.update(time,settings,camera)`后，在最终render前调用`prepare(renderer,scene,camera)`。它只在需要体积时使用同一个renderer/scene/camera做深度前传，不替换材质，尊重Visibility/引导圈等原材质的`depthWrite:false`；不另建战场或渲染器。`dispose/reset/stats`提供资源与重开边界。

配置字段为`weather, intensity, windStrength, windDirection, thunder`，纯视觉，不修改速度、命中、生命或生产。暂停和重开由主舞台统一驱动。动态复杂交火可读性、性能及最终美术接受仍需主工程浏览器实测；独立shader检查不能替代它们。
