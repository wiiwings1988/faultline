# 剑刃风暴的 Web 粒子播放验证

**结论**　项目当前的 Three.js r187 战场可以直接把本机重制版的 `BladeStorm.pkb` 交给 WebAssembly 中的兼容解释器，逐步生成粒子，由战场绘制。Chromium 的 WebGPU 和 WebGL2 后端都通过这一项专项验证。证据限本次剑刃风暴，默认试玩版保持原有实现。

[播放 8.85 秒无声战场视频](../../../.work/bladestorm-pkfx/review/BladeStorm-WebGPU.mp4) · [同一时刻三组对照](../../../.work/bladestorm-pkfx/review/BladeStorm-compare.png) · [WebGPU 记录](../../../.work/bladestorm-pkfx/gpu/scene.json) · [WebGL2 记录](../../../.work/bladestorm-pkfx/gl/scene.json)

## 运行原理

[PopcornFX 官方 SDK 的平台清单](https://documentation.popcornfx.com/PopcornFX/v2.26/popcornfx-sdk/index.html)未列出浏览器。专项目标是运行这份游戏资源，使用 [W3ModelViewer 的兼容解释器](https://github.com/Darithos/W3ModelViewer/tree/042f4c1a1a923b8446a9b4d0a5c2c1fbebeb8adb/src/Wc3ModelViewer.Core/Formats/Popcorn)，未引入官方 SDK。其[虚拟机说明](https://github.com/Darithos/W3ModelViewer/blob/042f4c1a1a923b8446a9b4d0a5c2c1fbebeb8adb/mdxres/research/popcornfx-vm.md)记录了解码和模拟能力的边界。图层里的内置函数、随机数和渲染细节仍可能与游戏不同。

1. [构建工具](build.py)读取制作人提供的本地资源。剑圣模型中名为 BladeStorm 的 CORN 节点只在 Attack Walk Stand Spin 1 打开。原时间段为 26300–27167 毫秒，KPPV 和 KPPE 控制显隐及发射。脚下英雄蓝光是独立效果。
2. [本次资源记录](../../../.work/bladestorm-pkfx/source.json)指向 SharedFX/Blademaster/BladeStorm.pkb，大小 87,330 字节。浏览器对原始字节做 SHA-256 校验，仅接受此样本。四张本地图按原 DDS 分辨率转为无损 PNG。运行包没有预先模拟的轨迹或视频。
3. [桥接层](Bridge.cs)用同一套 MIT 源码分别构建桌面和浏览器版本。浏览器运行时解析 1,087 条记录、10 层、22 个脚本、413 条指令、11 个事件槽。每个模拟步把位置、尺寸、颜色、朝向、旋转和帧号交给[战场绘制](draw.mjs)。树叶与烟尘朝向镜头，两层旋风按脚本给出的法线放置。原始画面宽度沿用社区解释器每米 50 个魔兽单位的换算，再乘项目比例 0.375 和剑圣的 1.12 倍体型，无额外放大。
4. [专项场景](scenario.mjs)使用实际英雄学习、施法、魔法消耗、20 Hz 状态和观察者快照。施法中间安排一段 86 战场单位的位移，核对效果跟随。未执行完整对局或寻路。战场按每个规则步三次绘制采样，粒子以每秒 60 步推进。
5. [浏览器夹具](arena.mjs)只在 Playwright 的本地测试进程捕获根入口的 Stage，临时接管单名剑圣的 AOww 图层。场景使用正式地形、模型、动作、视角和深度。审片时隐藏菜单和教程，关闭雾面显示。对照拍摄时保持场景和角色姿态，分别显示现版、关闭该技能、开启原文件脚本。未改业务代码、入口、线上环境和默认素材包。

## 验收与局限

- **数值**　[对照脚本](compare.mjs)在同一随机种子下检查 540 个静止采样时刻，包括 7 秒发射和 2 秒消散，共 20,994 条可见粒子快照，单时刻峰值 56。浏览器与桌面兼容内核的每步数量和粒子编号一致，最大坐标差约 4.77 × 10⁻⁷ 米，其他导出字段一致。这里的桌面对照使用同一兼容实现，不能替代与原生游戏逐帧对比。
- **画面**　本人检查了起手、移动、遮挡、收招和停发后的画面。脚本产生白色旋风、尘雾和落叶。关闭技能时蓝色英雄光仍在。现版的红色符文与成对刀弧未叠加到 PKB 播放中。固定时钟重复绘制没有额外发射，结束后粒子回到零。原效果视觉外沿比项目现版小，未修改伤害和范围。
- **成本**　研究包 local.json 约 3.71 MB，包含兼容运行时、程序集、四张图与一份技能文件。浏览器在本地离线运行，测试构建阶段需要获取公开依赖。视频逐帧导出，帧率属于采样设置。scene.json 中的 costs 只包含单实例 CPU 解释、跨语言传值和顶点更新，不包括 GPU 完成、整帧及输入延迟。现有三维材质有两条 Three.js 弃用提示，专项未发现页面异常。
最后一轮同一台 Mac 上，Chromium 156.0.8078.4 的专项记录如下。初始化从浏览器已收到本地包后计时，包含解压、兼容内核启动、PKB 解析及图片解码，未包含游戏启动、磁盘读包及首次 GPU 绘制。两次不同后端的初始化耗时不用于比较 GPU 性能。

| 后端 | 本轮初始化 | 单实例 CPU 中位数 | 单实例 CPU P95 | 结束后第 0.70 秒 |
| --- | ---: | ---: | ---: | --- |
| WebGPU | 832 ms | 0.8 ms | 约 1.38 ms | 可见粒子为零 |
| WebGL2 | 926 ms | 0.8 ms | 约 1.38 ms | 可见粒子为零 |

不同轮次有波动。曾在并行录制时观察到 WebGL2 专项初始化约 3.77 秒，不宜放在首次按键时同步等待。

- **上线前仍需验证**　单实例与四层粒子面片已覆盖。未验证全部其他 PKB、复杂束带、折射、场景碰撞及多人团战预算。试验包在场景开始前解码，正式方案应共享运行时并分摊加载，保留逐技能回退。未与同版魔兽原客户端做同镜头录像比对，尚不能认定视觉完全一致。

## 重现

在项目根目录运行。需要本机原始资源、已构建的根入口、Python 和 Pillow、.NET 8 SDK、Node、Playwright Chromium 及项目依赖。制作视频另需 FFmpeg。用户仅授权此次剑刃风暴专项验证。

```sh
python3 -B tools/wc3/bladestorm/build.py
node --experimental-strip-types tools/wc3/bladestorm/verify.mjs --record
node --experimental-strip-types tools/wc3/bladestorm/verify.mjs --webgl
node tools/wc3/bladestorm/proof-sheet.mjs --video
```

首个命令会在 `.work/bladestorm-pkfx/` 下获取固定版本的开源代码与 .NET 运行组件，并在本机处理原始素材。第二个命令保留 531 张连续画面，去掉 --record 可只做验证。所有中间件与产物留在该目录，不打入项目发行包。

## 来源

[W3ModelViewer](https://github.com/Darithos/W3ModelViewer) 使用 MIT 许可，作者 Darithos。构建取固定提交的四个解释器源文件及两个枚举，[许可证](../../../.work/bladestorm-pkfx/W3ModelViewer-LICENSE.txt)和 .NET 声明随本地构建保留。游戏资源只来自工作区内制作人提供的本地库，沿用 PLACEHOLDER_WC3 的本地使用边界。
