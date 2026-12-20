# 次世代流体爆轰序列帧与三维锐利微特效 02（`assets/vfx/flipbooks/02/`）

针对大屏幕上大尺度爆轰（重炮落点、机械与建筑殉爆、高能星灵等离子爆炸）的像素密度与物理质感，02 版将四大核心主爆轰母板从程序噪声球升级为 **Blender 5.2 LTS Mantaflow Navier-Stokes 真实三维气体燃烧流体解算 + 小波湍流（`88 × 2 = 176³` OpenVDB）+ Cycles 体积路径追踪**，单格分辨率翻 4 倍面积至 **`512 × 512` 像素**（`8×4` 共 32 帧，`4096 × 2048` `.webp`，对应 ~0.53s 爆炸寿命原生 60Hz 一帧一格，彻底关闭无光流双帧 `mix()` 叠影）。

## 四大 `512×512/格` Mantaflow 流体主母板

| 运行键名 | 资产文件 | 规格 | 物理流体特征 |
| --- | --- | --- | --- |
| `explosiona1_orange` | `explosion-orange-8x4-512.webp` | `4096×2048`（`8×4`，`512px/格`） | 7 股非对称炸药子团初速喷射，白金裂隙核心裹挟焦黑烟脊翻滚撕裂 |
| `fireboom1` | `fireboom-orange-8x4-512.webp` | `4096×2048`（`8×4`，`512px/格`） | 高燃料富油爆燃蘑菇云，炽烈橘红涡环与深炭黑烟柱强烈明暗反差 |
| `blueboom1` | `blueboom1-8x4-512.webp` | `4096×2048`（`8×4`，`512px/格`） | 星灵幽蓝电离爆轰，青白核心裂纹向深蓝电离烟云卷曲扩散 |
| `plasmaburn_blue_orange1` | `plasmaburn-blue-orange-8x4-512.webp` | `4096×2048`（`8×4`，`512px/格`） | 双温区高能等离子爆裂，青白电离内芯与赤橙外缘剪切交织 |

## 配套实时三维锐利战斗微特效与动态受光

- **三维弹道二段跳地形火星与 `fwidth` 1.5px 刀锋激波环**（`src/presentation/effects/crisp-combat-vfx.mjs`）：几何无限分辨率的 `InstancedMesh` 金属火星沿真实地形高度 `surfaceHeightAt` 完成两次重力弹跳与滑行冷却；屏幕偏导 `fwidth()` 超音速马赫激波环在任意 4K Retina 缩放下恒定保持 1.5 像素锐度，同时剥离早期遮挡核心的 `64~128px` 糊光球与旧激波贴图。
- **零重编译 8 槽位战场动态点光源池**（`src/presentation/effects/battle-lights.mjs`）：常驻挂载 8 盏 `decay = 0` 无阴影 `PointLight`，空闲归零停泊避免中途触发着色器重编译；爆炸、步枪齐射、火蝠持续喷火与医疗光束实时照亮地面法线、湿润积水反射与周边单位 PBR 金属装甲，并自然汇入 `EnvironmentComposite` 12-tap HDR Bloom。
- **默认训练场体积烟火同步升级**：`VolumeAsset` 三维流场纹理由 `64³` 升至 `128³`（体素量 8 倍），`cloud.mjs` 体积步进由 `6` 步升至 `14` 步并增强炭黑褶皱与炽热裂隙对比；默认训练场地面爆炸、机械/建筑损毁与火蝠喷火统一接入上述流体爆轰、三维弹跳火星与实时点光源。

## 重建命令

```bash
# 渲染 6 帧 512x512 流体标定预览条
blender --factory-startup --background --python-exit-code 1 --python tools/art/vfx/02/bake_mantaflow_explosions.py -- --preview /tmp/mantaflow-preview.png

# 烘焙单张或全量 4 张 4096x2048 Mantaflow 流体主母板
blender --factory-startup --background --python-exit-code 1 --python tools/art/vfx/02/bake_mantaflow_explosions.py -- --preset explosion_orange
blender --factory-startup --background --python-exit-code 1 --python tools/art/vfx/02/bake_mantaflow_explosions.py
```
