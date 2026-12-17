# 玄武岩土面 01

`basalt-albedo.png`来自本项目Weather-02内已有可行走土面区域，排除预绘天空、设备、悬崖和水。仅作为岩土细节漫反射，实际立体地貌、湿润高光、接收阴影由Three.js实时计算；不是背景贴图。

来源哈希、裁切位置和处理见`provenance.json`。离线复现：`python3 tools/art/environment/terrain/import-basalt.py`（需Pillow，输入为已入库的`tools/art/environment/terrain/source-soil.png`，不再依赖旧HTML）。运行时只读取此版本PNG，不加载原HTML、外部网址或生成工具。
