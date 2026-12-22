# 盘根抱石 · 修形与材质对照

[审片册](盘根抱石-改形与材质.pdf) · [Blender 工程](D52-02-v02.blend) · [GLB 模型](D52-02-v02.glb) · [本版制作卡](../02.md) · [原画主稿](../art-01/01-assembly.png)

## 先看形体

| [01 独根](../gray-01/root.png) | [02 独根](clay-root.png) |
|---|---|
| ![旧版](../gray-01/root.png) | ![本版](clay-root.png) |

| [02 粗根与岩壁](clay-core.png) | [02 加细须](clay-assembly.png) | [同灯光上材质](dry-assembly.png) |
|---|---|---|
| ![无须](clay-core.png) | ![灰模](clay-assembly.png) | ![中性光材质](dry-assembly.png) |

## 同灯光看干湿

| [侧光干态](sun-assembly.png) | [雨后湿态](wet-assembly.png) |
|---|---|
| ![干](sun-assembly.png) | ![湿](wet-assembly.png) |

湿态改变底色、表面粗糙度和高光，保留同机位与灯光。这是离线材质对照。顶部平切处是预留的树干接口。

## 局部与俯视

| [主根贴岩处](sun-saddle.png) | [低位分叉](sun-fork.png) |
|---|---|
| ![贴岩近景](sun-saddle.png) | ![低叉近景](sun-fork.png) |

[独根](sun-root.png) · [裸岩](sun-rock.png) · [40.1° 俯视](sun-field.png) · [左支剖面](side-left.png) · [右支剖面](side.png)

Blender 工程中 A_Slate 为岩壁，B_Buttress 为主根，C_Rootlets 为细须。三者可分别隐藏。材质按 stone、wood、fibre 各自保留 dry 和 rain，模型默认干态。GLB 是干态单文件，带三组底色、粗糙度及切线法线贴图。
