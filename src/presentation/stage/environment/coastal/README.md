# 断潮矿湾：主舞台地貌组件

`CoastalTerrain` 仅创建舞台内容；使用调用方已有的 Three.js 场景、渲染器、镜头、光照、阴影、`WindField` 和显式场景时间。运行时不读取图稿、旧 HTML 或演练源码。

## 接入

```js
const terrain = new CoastalTerrain(scene, {wind})
await terrain.ready
terrain.update(time, settings, visiblePoses)
```

公开 `root`、`vegetationRoot`、`ready`、`seaLevel=-60`、`snowTexture`、`snowSize`；方法为 `update`、`surfaceHeightAt` / `heightAt`、`reset`、`stats`、`dispose`。组件自行拥有并释放资源。`settings.weather`、`settings.intensity`、`settings.vegetation` 与主环境一致，暂停由舞台时间控制。

四座停机坪共用 `padMaterial`。整局环境在这份材质上接入[菌毯遮挡](../README.md#动态菌毯边缘)，桥面单独保留原材质。独立使用 `CoastalTerrain` 时无需提供菌毯数据。

## 几何和规则边界

- 手动切换风貌时，[地标底座](../prop-seats.mjs)只调整被占用的岩体副本，同时按 `rockAnchor` 隐藏该处原旗杆与设备。`CoastalSnowCaps.setBed` 更换雪帽采样网格，清除旧雪顶并让开设备。切回时恢复原网格、附属物的原始显隐和雪帽采样。原阻挡轮廓与通行数据保持不变。

- `src/domain/shared.ts` 的 `coastalTerrain`、`coastalToWorld`、`coastalWalkable`、`mapLayout('coastal')` 是唯一地图来源。岸线多边形由外岛、内潟湖、南出口推导；水位 -60。桥面与堤面为 Y0，涵洞在其下连续通水。
- 所有走路面保持同一平面；仅既有公开阻挡圆内生成升高岩体。北侧矿坑由这些岩脊围合，首版没有改变寻路/脚底的真实坑底高差或坡道规则。桥、海堤、空基地基座和泵站检修盖均不增添隐藏碰撞。
- 海岸和玄武岩沿用正式地表的三向投射 PBR 工厂与 `assets/environment/terrain/01/basalt-albedo.png`，另有受雨影响的混凝土、金属与风浪海面。海面和雨接触由公共 `water-surface.mjs` 共享波高公式。
- 岸壁在不可走海侧向下形成三级岩棚，公开阻挡圆内为放大的破碎层叠岩脊。作业区、运输磨损、矿屑带和岸边风化采用地图尺度材质分区。桥/海堤为有分板接缝和细小锈蚀的钢面，下设桁架、承重梁、管道与涵洞；它们不增加走路面的高度或阻挡。
- 地面雪层沿用正式 `SnowSurface` / `SnowField` 的压痕和按雪量回填。网格间距取自 `SnowField.cell`，当前为 4 世界单位。三角形按岸线与桥堤边缘裁切，不覆盖外海和潟湖。
- 草、破旗的颜色与阴影通道共享原有全局/局部风方程。根部保持固定；海浪由同一个全局风参数驱动。组件不预铺菌毯。
- 四基地只画空地基；真正建筑、矿、兵种来自 ActorLayer 的玩家快照。半透明矿兽是有体积的场景投影，四营地和泵站也只是公开位置标记，没有生命、攻击、碰撞、奖励或水位规则。

## 雨后积水

在[断潮矿湾雨景](../../../../../StarCraft3.html?map=coastal&scene=terrain&weather=rain&fog=0&rev=bay-pools04)点击“开始演练”，观察铸造厂门前、辉晶矿旁和岩脚的水线随[累计水量](../README.md#雨地水膜)扩展和回退。`depressions.mjs` 为不规则坑形的拐角做曲线过渡，按两世界单位间距记录深浅，避开海岸、桥、矿点和固定地基。`puddles.mjs` 依据像素覆盖范围平滑水线，接收主光阴影。湿泥边、涟漪和倒影共用积水范围。浅水不改变行军、建造或鼠标落点。此版未测试。

## 静态积雪

在[断潮矿湾雪景](../../../../../StarCraft3.html?map=coastal&scene=terrain&weather=snow&fog=0&rev=snowpack01)点击“开始演练”。下方静态分布决定先后积雪的位置，[累计雪量](../README.md#积雪厚度)决定当下厚度。GM 积雪厚度设置上限倍率，默认 100%。观察融化时将“雨雪沙量”降到 0% 或切换晴天。

- `snow-bed.ts` 使用真实岩面高度、岸线、草丛根部、停机坪轮廓与地表作业区数据，按主风向计算各处的积雪量和吹蚀量。仅初次下雪或主风参数改变时重算分布。滑杆只改变已有分布的覆盖范围与高度。
- 道路仅引导局部磨损。按世界坐标错开路线采样位置，用地表斑块控制磨损强弱和间断。积雪增厚时，底土上的等宽道路色带逐渐淡出。停机坪标线、晴雨材质和通行数据保持原样。
- `snow-caps.mjs` 按 2 世界单位间距采样岩体向上的三角形，在有支撑的岩架生成局部受光并投影的雪帽。地面与岩帽均无额外碰撞。
- `powder.mjs` 与 `materials.mjs` 在同一世界坐标采样碎石高度和坡度。石粒凸处先露出岩土，缝隙保留成簇残雪。雪网格在不透明地面之后绘制，按薄雪覆盖率混合底色，同时保留深度写入。边界宽度随像素覆盖范围调整，厚雪与压痕仍使用原来受光方式。足迹和回填由共用 `SnowField` 维护。

本轮只构建，未运行测试。下方历史验收不包含本版积雪。

## 检查

私有组件离屏检查：`node tools/art/environment/coastal/check.mjs`。它在 `about:blank` 使用现有 `FieldCamera`、`Lighting` 和环境组件，检查着色器及释放，并把几种机位存入 `.work/coastal-render/`；不生成试玩 HTML，不修改正式构建。

该检查不包含 ActorLayer、降水、迷雾、对局、输入和性能验收，不能代替从根目录 `StarCraft3.html` 进行的主工程回归或制作人验收。主会话负责 `npm run verify` 和实际主入口画面对照。

最终根入口整局验收已完成：`npm run verify` 与 `npm run smoke` 均exit0，海岸40项、原环境/GM各29项通过，整包 `718cd4e5…08b73e` 验收前后稳定。组件离屏结论没有代替这轮根入口交互；完整证据、早期失败和未验层级见地图 [implementation-review](../../../../../docs/maps/coastal-2v2-v01/implementation-review.md)。
