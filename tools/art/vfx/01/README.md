# 原创高清特效序列帧全集 01（`assets/vfx/flipbooks/01/`，共 70 张）

全量重制并接管整局全部 **70 张**多格（及双模引用）序列帧图集，统一按 **单格基准 `256 × 256` 像素**（`8×8` 为 `2048×2048`、`8×4` 为 `2048×1024`、`4×4` 为 `1024×1024`、`3×3` 为 `768×768`、`2×2` 为 `512×512`，长条尾迹/火舌按原比例 `256×512` 或 `128×256`）离线生成，并经 `cwebp -exact -near_lossless 45` 无宏块编码落盘。

## 五大按需懒加载分包与资产族

| 懒加载分包模块 | 覆盖张数 | 代表运行键名 | 离线渲染管线 |
| --- | --- | --- | --- |
| `flipbooks-explosion-01.ts` | 13 张 | `explosiona1_orange`、`fireboom1`、`void_fireexplosion01`、`fireblast09anim`、`newsmoke01`、`animfireghost4_2`、`smokelit` | `Blender 5.2 CYCLES` 体积路径追踪 + 三维 Beer-Lambert 40° 阳光自阴影火烟积分 |
| `flipbooks-plasma-01.ts` | 18 张 | `blueboom1`、`greenboom1`、`photonenergyanim1`、`plasmaburn_blue_orange1`、`newboom1_blue`、`lightningblue4x2`、`energyplane3` | 三维双温区等离子体积积分 + 2× SSAA Lichtenberg 分形电弧与能量激波环 |
| `flipbooks-flame-01.ts` | 11 张 | `flame2`、`flame3_r1`、`flame3blue_r1`、`flame4`、`sparks4`、`ash_r1`、`storm_fb_ashes01_diff` | 三维抬升火舌体积积分 + 2× SSAA 高速弹道金属火星与卷曲余烬 |
| `flipbooks-bio-01.ts` | 18 张 | `bloodsquirtrandom_r1`、`bloodsquirtrandom_r1sculpted`、`animgoosplat1`、`newgoosculpted_diffuse`、`gootrailsculpted_diffuse`、`zerg_guts2` | 2× SSAA 三维融球液面法线 + 40° 湿润菲涅尔高光与次表面透射 |
| `flipbooks-debris-01.ts` | 10 张 | `terrandebrissculpted_diffuse`、`protossdebrissculpted_diffuse`、`crystalsculpted_diffuse`、`glasssculpted_diffuse`、`zergsculptedcarapacered_diffuse` | `Blender 5.2 CYCLES` 三维倒角/折弯金属装甲、星灵金铜板、凯达林晶簇、舱盖玻璃与异虫甲壳实体 PBR |

## 统一边缘与压缩质量门禁

1. **零邻格渗边**：70 张图集全部通过逐格四边扫描（`maxCellBorderAlpha === 0`，保留 ≥8px 安全透明边），配合 `vfx-runtime.mjs` 子格 `1.2%` UV 内缩，彻底杜绝 trilinear mipmap 渗边。
2. **零宏块光晕**：统一采用 `VP8L -exact -near_lossless 45` 编码，解码核验全透明像素 `maxRGB_where_Alpha0 === 0`，并配合 `firesmoke` 片元着色器 `sc2EdgeGate` 零透明门限钳制。
3. **显存按需上传**：仅对 8 张高频通用战斗图集执行空闲预热上传（约 `38 MB` 显存），其余 62 张种族/专武序列帧在局内首次触发 `getFrames` 时才送入 GPU。

## 重建命令

```bash
# 1. Blender 5.2 Cycles 主爆轰双母板（explosiona1_orange / fireboom1）
blender --factory-startup --background --python-exit-code 1 --python tools/art/vfx/01/bake_explosion_flipbooks.py -- --all

# 2. 多核并行烘焙 58 张体积等离子、火焰、电弧与三维流体图集
python3 tools/art/vfx/01/bake_all_flipbooks.py

# 3. Blender 5.2 Cycles 烘焙 10 张三族三维实体 PBR 残片/晶矿/虫壳图集
blender --factory-startup --background --python-exit-code 1 --python tools/art/vfx/01/bake_debris_flipbooks.py
```
