# 海岸地图 · Environment-03.3 实现复用

本轮依据制作人明确要求重做首轮海岸实景。视觉基准是 Environment-03.3 实际运行页面；固定原件位于 `experiments/environment-03/review/r3/Faultline-Environment-03.html`，SHA-256 `5c1f8d49d97372fe0d8e3d6466ac3a92c5b94ba138a54ad9bb8de2df2f4f5787`。旧概念画和第一次海岸版都不是验收替代物。

## 迁移归属

- `coastal/relief.mjs`：迁移 `operations2/lib/art/basin.js` 的连续多尺度 `grotto` 地貌、岸岩与碎屑生成方式。按公共海陆边界生成岸崖；按公共阻挡圆并集生成密集侵蚀岩群。行军地面保持 Y=0，正高度岩群服从真实阻挡。
- `coastal/materials.mjs`：复用03.3地表、湿膜、水洼、岩面和海水着色结构，原完整land与apron资源置于 `assets/environment/coastal/02/`；不是旧局部裁图平铺。四基地作业图按实际尺度采样。仍由舞台统一光源与真实阴影供给光照。
- `coastal/shore.mjs`：复用原 `shore.js` 分段草叶、穗头与撕裂破旗；沿实际岸线和岩壁落点布置。颜色与阴影共享原有 WindField 形变，暂停服从20Hz快照时间。
- `coastal/landing-pad.mjs`：保留原Forge与makePad，重建脚本是 `tools/art/environment/coastal/import-structures.mjs`；同一锻造方式组装分段桥板、接缝、螺栓和承重边。南堤只在出海口处显示工程结构，两侧仍为连续陆路。
- `stage/composite.mjs`：从03.3 `filmFrag` 迁移12方向深度遮蔽、细微泛光、金属细节重建与调色；用当前正交相机重建世界位置，实现仅限真实湿地的反射。复用同一舞台/渲染器/相机和公开可见场景；不是加载旧Renderer或模拟。只有海岸正式地表使用此合成，训练白盒与原训练风貌保持原管线。

原页、原模型、归档模拟和tmp目录均不是主工程运行时依赖。新增源码及资产通过原build模块机制进入根目录 `StarCraft3.html`；没有新建地图试玩HTML。

## 地图与镜头

`shared.ts` 仅调整海岸公共岩体坐标表：北部两组扩大，新增西南/东北对应的连续岩群；四基地、海陆、三路端点、矿点及旧training布局和全部兵种数值不变。新增岩组经过独立净空与100秒开局复验。精确单项保护清单审查见 `.work/coastal-r3/shared-baseline-review.md`，原件保留，旧parity与原测试断言不改。

海岸相机允许在地图边缘多看160世界单位，解决低处海水被HUD裁掉的问题；俯角、缩放、拾取和投影仍使用同一FieldCamera。旧training的8段相机轨迹与投影经独立比较完全一致。全部质量对照使用正常1060世界单位视野，另有总览但不以总览掩盖细节。

## 状态

最终重做版工程与实景复核完成：完整 `npm run verify` 和 `npm run smoke` 均exit0；80项Node（包括2项雪面接缝覆盖回归）、原环境/GM各29项、海岸40项、私有37项与16张正常镜头复核通过。最终整包 `df1f00de3e6f7e2acdfa7178f5f7b1a1c7a59bc18983a9e5a4a381a0d2cbf471` 前后稳定，运行源码无漂移；交付README更新另列。制作人美术接受仍待看样。基线、首轮失败、净空修复、四个正常战斗镜头与最终证据维护在 [r3-rebuild-review.md](r3-rebuild-review.md)。巨兽/营地/泵站仍为未来玩法预留，本轮未增加四玩家经济、中立收益或天气机动规则。

雪景收尾发现的出海口悬空雪带已经修复：旧版实际三角覆盖测试能复现，修复仅让完整雪格需要0.01净空，排除零宽水域接缝；未改导航。旧失败图与完整通过记录保留在 `visual-before-snow-fix/`、`verify-before-snow-fix.log`，最终16张新版图逐张复看无此白条。
