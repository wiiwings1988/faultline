# 医疗兵 01C · 战场低模源工程

[制作卡](../../../../docs/units/medic/README.md) · [运行清单](../../../../src/units/medic.spec.json) · [战场低模](../../../../assets/units/medic/01/Medic-01C-Low.glb)

从工程根目录按顺序重建。日常试玩只需最后一步。

1. `python3 -B tools/art/medic/01/source.py` 从项目本地战役参考 `medic.m3` 获取关节与片段。中间文件写入临时目录。自有模型由 head、suit、gear 生成。motion 按 40 Hz 映射动作、软管与脚底，export 在关节局部空间减面，输出 `Medic-01C-Low.glb`。无需先建整身高模。
2. `node tools/art/medic/01/casualty-motion.mjs --write` 从当前低模重算两组着地，并从项目已有步兵分件提取爆炸、腰斩轨迹，输出 `Medic-01C-Death.json`。低模几何或动作变化后需重做。动作来源标记为 `PLACEHOLDER_SC2`，原外壳、贴图和原碎片几何不进入本单位。
3. `blender --factory-startup --background --python-exit-code 1 --python tools/art/medic/01/studio.py` 导出模型返图与 HUD 头像。追加 `-- Lineup Low Face` 可仅出同框、全身与头部，追加 `-- Portrait` 可只出头像。全族同框使用 `tools/art/human/lineup.py`。
4. `npm run build` 与 `npm run build:showcase` 分别更新整局与展示台，两者读取已入库资产，无需重新导出或访问参考库。

[配色](../../../../src/presentation/models/medic/paint.mjs)供运行时、导出器和离线取帧共用。保留旧分件名 `teal`，与 `team`、`medDark` 一起按玩家着色。固定白十字不入队色。单独打开 GLB 显示蓝队待机，实战治疗点亮药筒和左臂发射口。冷瓷白装甲使用共用工业底色、法线、金属粗糙度三张 1024 贴图和顶点遮蔽，面部、镜片与灯具独立处理。旧版 Base 仅用于追溯试装体量。
