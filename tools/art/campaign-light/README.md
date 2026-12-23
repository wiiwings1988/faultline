# 战役 02 角色近场遮蔽 · PLACEHOLDER_SC2

这组顶点可见度对应[三族通讯肖像](../../../assets/placeholder-sc2/campaign/)，仅供战役选择页的近景材质使用。原始 GLB 保持不变。开发期临时占位资产的使用及退场范围见[参考资产手册](../../../docs/Classic-Reference-Assets.md)。

## 重建

在工作区根目录执行以下命令。需要项目现有的 Node.js、Three.js 和可在命令行调用的 Blender。本次离线烘焙使用 Blender 5.2.2 LTS。

```sh
node tools/art/campaign-light/bake.mjs
```

[姿势采样](bake.mjs)按[战役角色](../../../src/presentation/ui/pages/campaign/scene/actors.mjs)的主待机动作，在各片段的四分之一处取得骨骼变换后的顶点和法线。只选取可见的身体、头部、牙齿及眼睛。通讯框、辅助体、背景和镜头光斑均不参与遮挡。

| 角色键 | 主动作 | 顶点数 | 局部坐标中的采样半径 |
|---|---|---:|---:|
| marine | Stand | 2,049 | 0.02646 |
| hydra | Stand | 3,724 | 0.19260 |
| templar | Stand 03 | 1,298 | 0.13410 |

[遮蔽烘焙](occlusion.py)为每个角色单独建立 BVH，从均匀分布的 288 个球面方向中选择朝向法线的半球做余弦加权。半径取当前姿势最长轴的 5.5% 与原始取景高度的 9% 中较小值。刺蛇改为头部特写后仍按原始高度 2.14 烘焙，保持褶皱的明暗不变。近处被遮挡的方向权重更大。数据绑定顶点，会随角色移动，但仅反映参考姿势，无法逐帧更新眨眼、转头或开合嘴部带来的遮蔽变化。

## 数据约定

[portrait-ao.bin](../../../assets/placeholder-sc2/campaign-light/portrait-ao.bin)包含 7,071 个无符号字节，每个顶点一个。0 表示完全遮挡，255 表示完全可见。[portrait-parts.json](../../../assets/placeholder-sc2/campaign-light/portrait-parts.json)按角色键分组，每组保持 GLB 初始网格遍历顺序。每行依次为材质名、在合并二进制文件中的绝对字节偏移、顶点数。刺蛇有两段同名的 `BodyTeeth`，需要同时核对材质名和顶点数。

着色时按归一化单通道读取 `ao.subarray(start, start + count)`。眼球位于眼眶内部，原始可见度通常较低。建议减弱眼部间接光遮蔽并保留自发光。更换 GLB、可见材质、顶点顺序或主动作时，应同步检查采样参数并重新生成两份产物。
