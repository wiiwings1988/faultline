# 工业基地干道 01 · 离线场景

[组合卡与出图](../../../../../docs/maps/terrain-art/sets/industrial-corridor/01/README.md)

从项目根目录用 Blender 5.2.2 重建。使用内置 Python、NumPy 和 Cycles，沿用 `tools/art/environment/d52-02/02/` 的噪声、向量和 PNG 写出函数。既不读取截图，也不载入游戏、美术参考库或其他单位模型。

```sh
work=$(mktemp -d)
blender -b --factory-startup -t 10 --python-exit-code 1 \
  -P tools/art/environment/industrial-corridor/01/build.py -- \
  --work "$work/atlas" --out "$work/review" --size 1872 --samples 18 \
  --maps 2560 --save road shaft grate wall clay plan
```

- `paving.py` 以 Blender 原生 Z 向上、Y 沿路、路面 Z=0 组合板面、嵌条、格栅和积屑。板面左右至 X=±29.54，步距 39.6。路缘约在 X=±37.7。数值仅用于美术放样。
- `finishes.py` 生成随世界坐标变化的磨损、断续锈迹、细裂纹、浅色沉积与对应法线。原图没有材质标签，`frost` 是本版冷灰配色函数，`drifting` 独立决定风纹几何。修改配色不需要改动道路。
- `wall.py` 将检修门、承重柱、散热片、设备罐和管道分组合并，脚座埋入起伏地面。与主路之间留出浅色风纹带。
- `pit.py` 接收 X=52–136、Y=-52–32 的预留方口，中心 (94, -10)。内部八角开口宽约 52，长约 62，深约 47。面向检修栈桥布置实灯，灯光强度在组合处调整。
- `build.py` 负责组合、灯光、正交相机与导出。GLB 内含分组网格、贴图和自发光表面，不包含审片灯和相机。导出器对同一张金属度与粗糙度合图的多通道引用会提示共用采样器，两路采用相同 UV 和过滤方式。如需查看含点光源的效果，请以 Blender 或出图为准。

没有调用游戏构建或测试。文件供离线审阅，后续还需运行时减面与贴图预算。
