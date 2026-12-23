# 战役近景材质遮罩

**PLACEHOLDER_SC2**。这三张[参数贴图](../../../assets/placeholder-sc2/campaign-surfaces/)只对应[战役的三份头像模型](../../../assets/placeholder-sc2/campaign/)。替换为自有资产时同步撤下。脚本不修改原 GLB。

| 贴图及适用材质 | R · 环境遮蔽 | G · 高光强度 | B · 反射遮罩或高光辅助 |
| --- | --- | --- | --- |
| `marine.webp` 的 `MarineMain_mat` 与 `MarineMain_matff` | `marineportrait_emiss.dds` 的 A | `marineportrait_diff.dds` 的 A | 复制 G |
| `hydra.webp` 的 `BodyTeeth` | 从 `hydraliskportrait_normal.dds` 估算的褶皱可见度 | `hydraliskportrait_diffuse.dds` 的 A | 与 G 同源 |
| `templar.webp` 的 `12 - Default` | 白 | `hightemplarportrait_spec.dds` 的 RGB 算术平均 | 同张 DDS 的 A |

源 M3 中的高光层和遮蔽层使用不同数据。人族眼睛 `Marine_eye_mat` 的高光单独取自 `marineportrait_spec.dds`，可沿用眼部 GLB 高光数据。脸和盔甲共用图集，眼睛只适用人族参数图的 R 通道。异虫舌头与甲壳共用原始材质。圣堂的自发光仍由模型内的蓝色发光图控制。

三张图都是 1024 × 1024 无损 WebP，按 UV0、`flipY=false`、`NoColorSpace` 读取。人族 2048² 高光遮罩单独取 Alpha 后按 2 × 2 区域求平均，其余均按源分辨率保存。R 越高说明遮蔽越少，G 和 B 越高说明原始高光或反射越强。G 需按材质转换成粗糙度，不宜当作现成的粗糙度图。

三族头像网格都由着色器根据 UV 导数求切线。GLTFLoader 在这种情况下把法线的 Y 缩放设为负值。调整强度时保留加载器提供的符号，神族金甲的清漆也要沿用底层的法线方向。刺蛇湿膜的 RG 直接按图像行列生成，已适配这一切线方向。

## 重新导出

项目根目录执行 `python3 -B tools/art/campaign-surfaces/export.py`。依赖 NumPy、支持 WebP 的 Pillow、本地 `参考/tools` 与 `参考/sc2-casc`。脚本从本地 CASC 提取 `mods/liberty.sc2mod/base.sc2assets/assets/` 下的头像模型及 DDS 到工具目录内的临时目录，核对材质名、图层路径、通道和 UV 来源后打包。已有解包目录时可传 `--source-cache <包含 mods 子目录的缓存根目录>` 直接读取。

## 生成运行时角色包

生成上述贴图后，执行 `python3 -B tools/art/campaign-surfaces/pack.py`，也可传同一份 `--source-cache`。脚本从原始 GLB 保留网格、UV、骨骼和动作，读取未提亮截断的 DDS 基色，并用上述线性遮罩替换预览包内估算的粗糙度和金属度贴图。[战役着色器](../../../src/presentation/ui/pages/campaign/scene/portrait-pbr.mjs)按各材质解释通道。人族眼球单独使用原眼部高光。

同一脚本从运输机的 `hdUri` 取回可见机身贴图，生成战役独立渲染器使用的 `medivac.glb`。若对局贴图重新拆包，重新运行本步骤即可。四个 GLB 位于 `assets/placeholder-sc2/campaign-surfaces/`，普通构建直接读取这些成品。更换拓扑或重排顶点后还需要[重建顶点遮蔽](../campaign-light/README.md)。

## 刺蛇表面湿膜

[导出器](export.py)从解包后的法线估算褶皱。沿四条轴线比较两侧相距中心 1、2、4、6 个像素的法线，仅在两侧向内倾斜时增加遮蔽。结果写入原来全白的 R 通道，补足顶点遮蔽难以表现的细沟。战役材质用它减弱沟内的环境光，并分别控制硬壳、软组织和牙齿的法线强度。更换原始法线时需重新导出遮罩和角色包。

在项目根目录运行 `node tools/art/campaign-surfaces/wet-film.mjs`，依赖 `@napi-rs/canvas` 和 libwebp 的 `cwebp`。[生成器](wet-film.mjs)使用固定随机种子，输出 1024 × 1024 无损线性贴图 [hydra-film.webp](../../../assets/ui/campaign-optics/hydra-film.webp)。RG 保存切线空间的表面坡度，B 控制局部膜厚。普通构建直接读取成品。

[刺蛇着色器](../../../src/presentation/ui/pages/campaign/scene/hydra-skin.mjs)沿用头像 UV0 和原始高光遮罩 G，结合顶点遮蔽调节暗部透光和反射。湿膜跟随骨骼动作，细小起伏只影响反光。更换头像时需重新核对牙齿和口腔的 UV 分区，以及[材质绑定](../../../src/presentation/ui/pages/campaign/scene/portrait-pbr.mjs)中用 74 个顶点识别的舌头网格。
