# 对战整备 · 吉姆·雷诺

2026-12-29，制作人选定军械库坐姿，随后按标注截图指定默认角度、右脚平踩箱顶、转头看向玩家与点香般的慢烟，取消从嘴里吐烟。动作依据为制作人提供的诺娃坐姿截图、确认的雷诺三维静帧与右脚标注。仅用于选族及纯画面，属于 [PLACEHOLDER_SC2](../../../docs/Classic-Reference-Assets.md)。旧大厅火蝠保留，战场兵种、战役雷诺、双单位机库、编制与语音均不变。

## 角色与场景

- [导出](export.py)从本地剧情资源读取动力甲雷诺、陆战队步枪、军械库和两组背景箱。军械库只取箱体、盖板和箱内备用枪，排除原坐姿人物与隐形特效。为露出战场，导出时撤掉后排上层三只箱子及倚靠它们的备用枪，两侧货箱往舱门旁移动。雷诺保留骨骼。装甲发光使用 M3 的第三组坐标，单独映射到 GLB 的第二组坐标。
- [坐姿](seat.mjs)以剧情版 Stand 片段四分之一处为基础，在雷诺自身骨架上调整腰背与抬头角度。制作人以诺娃膝踝关节的局部截图纠正了原先的翘脚方案。右腿屈膝收回，小腿近乎竖直，脚踝略在膝盖前方，靴底平踩水平箱顶。脚踝高度由箱顶高度与靴底偏移共同确定。`footrest` 复用同组军械箱里的完整闭箱，降低箱身作为支撑。前方斜靠的盖板仅作前景。上身、步枪和默认镜头保持不变。左脚仍然落地。两臂按腕部位置与肘部朝向解算，右手握柄，左手搭在横置的步枪上。人物、坐箱、枪和远处货箱固定在同一个场景中。
- [军械库](../../../src/presentation/stage/command-room/raynor.mjs)沿用大厅环境反射和钢板地面。舱门两侧复用原绘景里的液压装置和弹药架。人族初始和复位视角按标注图取约 32° 侧向。按制作人要求，选族页和 H 纯画面拖动时由 `projectArmory` 让镜头绕雷诺环视整座基地。甲板、箱堆、舱门和炮火保持相对位置。复位、左右拖动范围和预演推进沿用原先设置。雷诺微转头，眼睛补足转角看向玩家，拖动时限制头颈和眼球的转动范围。呼吸带动胸甲、手臂和枪。
- [抽烟](../../../src/presentation/stage/command-room/raynor-smoke.mjs)按整备时钟每 11.8 秒吸一口。为避开这个角度的护颈遮挡，烟叼在雷诺右嘴角。吸气时烟头变亮，随后回暗。只有烟头产生细烟。按场景时间保留烟头经过的位置，细烟从下到上逐渐卷曲、变宽和散去，约 6.6 秒散尽。无新增声音或对局事件。
- [动力甲战损](../../../src/presentation/stage/command-room/raynor-damage.mjs)在两侧肩甲、胸甲、左前臂、右小腿和左膝附近轮换漏电。按制作人要求把放电间隔从 2.85–5.6 秒缩短到 1.4–2.7 秒。电弧跟随骨骼，火星脱离后按重力下落，在矮箱或甲板上短暂弹跳并冷却。切走后不积攒火星。
- [军械库外景](../../../src/presentation/stage/command-room/raynor-front.mjs)在主线和 WCSC 中采用敞开的舱口。远处燃烧的工业城使用 [ImageGen 绘景](../../../assets/ui/versus/05/raynor-siege.webp)，保留[生成提示词](siege-prompt.txt)。近处的货箱、舱门框架和护栏遮挡远景。两侧舱壁与门边相接，远景向两翼弯折，侧视时按相机到中心的水平距离计算焦平面。人族舱外的景深和压暗强度在[合成模块](../../../src/presentation/stage/lobby-hangar.mjs)单独调节。
- [炮火](../../../src/presentation/stage/command-room/raynor-barrage.mjs)按展示时钟计算实景中的弹道、命中、碎屑和升起的烟团。六条炮击路径、高空拦截和城市曳光弹分别计时，落点驱动两侧的反射光。复用项目的火球图集、烟雾纹理和[光迹批次](../../../src/presentation/stage/command-room/raynor-streaks.mjs)。雷诺保持抽烟节奏，镜头不受冲击。只做出战展示，不新增音效，不影响对局。

## 重建

在仓库根运行 `python3 -B tools/art/lobby-raynor/export.py`。需要本地 `参考/sc2-casc`、`参考/sc2-placeholder/data`、`参考/tools`，以及 Python 3、NumPy、Pillow、Node.js 和项目的 Three.js。模型位于 [sm_raynormarine.glb](../../../assets/placeholder-sc2/lobby/sm_raynormarine.glb)，外置高清纹理位于同目录的 [raynor](../../../assets/placeholder-sc2/lobby/raynor/) 下。[模型包](../../../src/presentation/sc2/packs/model-sm_raynormarine.ts)与 [三个独立高清包](../../../src/presentation/sc2/packs/shared-tex-lobby/) 由大厅按需读取。无需重打全军贴图。普通构建直接运行 `npm run build`。

2026-12-30 主线和 WCSC 均已构建通过。离线 WebGPU 动作样片使用主线的雷诺模型、炮火和机库合成模块，以宽幅镜头展示环视，未叠加选族控件。尚未进行两端主入口实机、拖动切换与性能验收。
