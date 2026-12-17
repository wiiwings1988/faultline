# 主工程环境资源

运行资源按`<id>/<两位版本号>/`入库，由`src/presentation/stage/environment/`导入。日常构建只读这些资源，不读取旧页或实验目录。

- `terrain/01/`：项目自有旧天气场景的岩土细节裁片。正式地形和遮挡实时生成；源裁片在`tools/art/environment/terrain/source-soil.png`，可离线重建平铺纹理。
- `creep/01/`：原Weather-02枝状组织生成器的到达时间、起伏、根须与囊泡。正式源工程已迁入`tools/art/environment/creep/`。

两类资源的旧来源、哈希与处理均在各自版本清单中。资产是Three.js PBR/几何的输入，不能作为预绘战场背景替代实时场景。单位资源和高低模版本不在本次接入中修改。
