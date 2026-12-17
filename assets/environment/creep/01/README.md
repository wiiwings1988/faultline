# 菌毯组织图集 01

完整保留本项目Weather-02的`bioField`分枝网络与形态生成逻辑。主工程将其映射到统一XZ地面，用连续有厚度的Three.js组织表面承接。

`field.png`的RGB分别为到达时间、起伏、根须；`vesicles.png`的R为囊泡。两张图片始终不透明，避免浏览器对透明PNG的RGB预乘/清零破坏科学通道。材质使用线性数据，不把这些通道当sRGB颜料。

自包含重建：`node tools/art/environment/creep/bake.mjs`。生成器、场函数与种子均已入库；无运行时旧HTML依赖。哈希与通道清单见`manifest.json`。雨雪材质来自同项目Environment-03.5的组织/附雪算法，受主工程统一光照和阴影。
