# 菌毯形态源工程

`bio-field.mjs`保留项目自有Weather-02生成器；`field-math.mjs`保留同版本的确定性噪声及原图集边界。旧坐标仅在此离线生成器内定义形态，主工程运行时按自己的世界XZ范围放置图集，不使用旧演练坐标换算。

运行`node tools/art/environment/creep/bake.mjs`生成`assets/environment/creep/01/`。RGB数据与囊泡数据分成两张不透明PNG，保证浏览器载入后通道值仍正确。版本、通道与来源哈希一并导出。
