# 菌毯材质

## WC-SC · 02

制作人指定取消自制菌毯外观，改用本地提供的《虚空之遗》3.1.4.41219 资料。五张源贴图均为 `PLACEHOLDER_SC2`，只供开发期使用。源库保留在 `参考/`，遵守[经典资产手册](../../../../docs/Classic-Reference-Assets.md)。替换时从[贴图入口](../../../../src/presentation/stage/environment/creep/index.mjs)移除引用。

需要重新转码时，在仓库根目录运行 `node tools/art/environment/creep/sc2.mjs`。脚本读取 `参考/sc2-placeholder/raw/mods/` 下 Core 与 Void 两层的 `terraindata.xml` 默认段，调用本地 `参考/tools/casc_tool` 和 ImageMagick 7，从 `参考/sc2-casc/` 转出[材质 02](../../../../assets/environment/creep/02/README.md)。没有引入运行时 CASC 依赖。

主菜单与战场分开编译着色器。主菜单只改菌毯时，使用下列命令在当前场景包内更新菌毯代码，保留包内已有的天气过渡。旧版完整菜单生成器缺少这组过渡，不能直接覆盖现有包。若本工作树没有固定 03.3 原件，可将环境变量指向旁边主工作树的同一份文件。

```sh
FAULTLINE_ENV_03_HTML=../StarCraft/experiments/environment-03/review/r3/Faultline-Environment-03.html node tools/ui/build_main_menu_scene.mjs --creep-only
```

日常更新整局只运行 `npm run build`。接入说明见[动态菌毯边缘](../../../../src/presentation/stage/environment/README.md#动态菌毯边缘)。

## 历史样片 · 01

`bio-field.mjs` 和 `field-math.mjs` 保留 Weather-02 的分叉网络、确定性噪声及图集边界。`node tools/art/environment/creep/bake.mjs` 可重建 `assets/environment/creep/01/`。当前战场、GM 和开场战斗均不再读取这套图集。
