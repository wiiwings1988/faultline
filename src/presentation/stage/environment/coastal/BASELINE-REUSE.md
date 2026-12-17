# 海岸 02：03.3 材质与岸草迁回记录

本轮以制作人明确指定的 Environment-03.3 实际画面为美术标准。03.3 固定原件是 `experiments/environment-03/review/r3/Faultline-Environment-03.html`，SHA-256 `5c1f8d49d97372fe0d8e3d6466ac3a92c5b94ba138a54ad9bb8de2df2f4f5787`；`experiments/environment-03/film/assets/scene.html` 与其逐字节相同。当前 `out/Faultline-Environment-03.html` 已为 03.5，查询参数不能锁定旧文件。03.3/03.5 的 `monsoonFrag`、`makeTerrain` 块相同，岸草后续版本仅涉及风运动修订。

## 实际复用

- `materials.mjs` 使用原 `monsoonFrag` 的 `mat=5/11/10` 地表、岩面、水面结构，迁回多尺度噪声、冷暖岩土/湿膜、水洼场、岩面湿亮、碎浪与岸沫。Three.js 提供舞台已有的日光方向/强度、投影和真实阴影；没有创建旧 WebGL renderer 或第二个相机。旧显示空间颜色先转为线性再交给 Three 输出，避免重复 gamma。
- 原 `reviewTextures.land`（1774×887 PNG）与 `reviewTextures.apron`（2304×1152 JPEG）原样导出到 `assets/environment/coastal/02/`；没有裁剪、缩放或重绘。精确来源及资源摘要见 `provenance.json`，复现命令是 `node tools/art/environment/coastal/02/extract-baseline.mjs`。运行时只导入版本资源，不读取旧 HTML。
- 原 apron 的阴影/磨损、涂装、作业硬地三个通道保持原含义，按四基地局部 chart 采样；运输道与矿屑辅助掩码另由公开海岸地图数据生成。没有把旧矿区整块静态底图平铺到新地图。
- `shore.mjs` 迁回 `tmp/hud-sketch/operations2/shore.js` 的逐段草叶、穗头、色阶、旗杆/撑脚、破旗缺口与褪色人字纹。沿真实海岸两排不齐的草带和岩脚斑块布置；原宽桥、南堤和基地空间保留清楚。全部为无碰撞的表现几何，单位与规则不受影响。
- 岸草、旗布复用舞台传入的同一 `WindField` 与阻尼支点响应；相机和阴影使用相同形变。草不再是单三角占位。初始公共地图下生成 1336 丛、20873 片草叶/穗头、6 面破旗、193422 个动态三角形，合并为一个动态网格及一个旗杆网格。

## 组合接口

`CoastalMaterials` 保留 `surface.soil`、`surface.rock`、`surface.layout`、`ready`、`update(time,settings)`、`dispose()`，原装饰材质接口也保留。新增公开 `uniforms`，与 `surface.uniforms` 为同一对象。

`coastalSurfaceSampling` 导出完整统一 GLSL 采样块，含 `noiseMap/landMap/apronMap/coastalLayout/coastalMapSize/terrainTime/terrainWet/coastalSnow` 声明，及 `legacyXZ()`、`cN()`、`cFB()`、`coastalApron()`、`coastalWetMask()`。组合器直接复用这些 uniform 对象和函数，避免雨洼 mask 与地表不一致。

- `legacyXZ(vec2 world)`：`(world.x, world.z - H/2)`，1世界单位对应1旧材质单位；四基地apron/光带另用局部chart，避免把全图压缩后在正常战斗镜头里只采到原舞台半幅的低频云斑。
- 噪声为旧 256² R8、种子 `0x891338` 的 xorshift序列，双线性/重复采样；`cFB(p)=.48*n(p)+.26*n(p*2.41)+.15*n(p*5.73)+.11*n(p*13)`。
- 噪声、原图和掩码均为 `NoColorSpace`；原图 `flipY=false` 对齐旧 typed-array 上传方向。
- `oceanMaterial(mask)` 继续返回 `{material,uniforms}`，保留 `coastalTime/coastalWind` 更新方式，另公开 `coastalWet/coastalSnow`，父组件可绑定地表同名状态以对应降雨/降雪水色。海面高度由父组件设为 -42，浪高继续用共享 `water-surface.mjs`，雨圈和海网格一致。该函数不自行设相机/水位规则。
- `new CoastalShore(root,wind)` 暴露 `root`、`update(time,settings)`、`stats()`、`dispose()`；`settings.vegetation` 控制可见性，时钟只来自舞台。可替换原 `CoastalVegetation`。

## 验证与真实边界

`node tools/art/environment/coastal/02/check-materials.mjs` 仅使用 about:blank 临时场景、正式 Lighting、原物理阴影和本轮材质/岸草，esbuild 为 write:false，不写正式构建或新的试玩 HTML。晴、雨、雪三种状态的 shader 编译和 GL 均无错误，报告 `material-proof.json`。该检查只证明组件可渲染，不是美术接受、整局/输入回归或性能结论。

旧 03.3 的地面积水 SSR、AO、细微 bloom、调色由主会话在同一舞台/渲染器的海岸合成通道迁回，不包含在单独材质检查结论内。新地貌体量、主入口正常战斗镜头的整体观感、天气合成、真实单位遮挡及制作人接受仍须独立看样。旧训练地图的材质文件未修改。

## 主入口看样后的尺度修正

首轮实际主入口被指出仍有大块灰云斑、低碎屑蓝黑噪点、水面白浪过粗。第二轮恢复旧look1冷暖斜射光带/苔色分支，按四基地真实尺度平滑叠加；补原矿灯暖溢光和低碎屑mat11的rock/asphalt混合及贴地天光，原display颜色软肩压缩也恢复。水面回到旧world频率、完整clear碎浪和噪声细纹；雨雪水色通过新增uniform与父组件对齐。正常战斗镜头的最终美术接受仍由主入口复核，不能用私有shader检查代替。
