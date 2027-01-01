# 四图地形转换 · Linux 空缓存复跑

供 WC/SC 融合版隔离生产使用。这里只处理地图转换和比对。没有向主入口注册地图，没有提交游戏素材、原始数据仓、私人索引、缓存、截图和录像。项目已有的 SC2、WC3、贝尔石转换工具按本轮使用的版本随分支保存。所有游戏素材由操作者在本机提供，保留 PLACEHOLDER_SC2、PLACEHOLDER_WC3 边界。

## 这次验证的范围

- [任务清单](pipeline/jobs.json) 只有四个身份字段。[配置](pipeline/sets/) 按游戏和 Tileset 唯一。海文星沦陷用 Haven，罪与罚用 KorhalCity，两版回音群岛都用 L。四图不覆盖各自的配置。相机安排独立保存在 shots。
- Mac 从已安装的 CASC 读取原始输入。Linux 从精简的原始输入归档开始，按要求从零提取地貌库、生成 WC3 摆放数据、读取 W3E、DOO、WPM、烘焙与校验。适配器不提供通用 CASC 数据仓解包功能。WC3 原图直接用项目的 MPQ 读取器，不执行局内脚本。
- Linux 只依赖 Node 24、Python 3.12 及以上、NumPy、SciPy、Pillow 和带 Theora 与 PNG 的 FFmpeg。先准备隔离的 Python 环境，并让它的 bin 目录在 PATH 最前面。使用 Linux 本地文件系统，原始资源名含冒号且大小写敏感。
- 本轮以原先 Mac 的四项包摘要为准。先修复输入遗漏和原始地貌库重建，再修复跨架构的动态广告静帧转换。保留原始 Mac 目标摘要，只对离线首帧的 FFmpeg 调用指定 `-cpuflags 0`。不更改游戏渲染、视频播放或全机设置。

## 1　在拥有原始素材的机器制作私有输入

从仓库根目录运行。ROOT 指向含本分支转换源码、原版游戏数据及已授权本地工具的完整工作副本。ATLAS 是本地图鉴根目录，内部包含 data。REQUESTS 下保存本次四图的 sc2.txt 和 wc3.txt，每行一个原始库相对路径。精确数量及校验值见 [request-digests.json](request-digests.json)。私有输入必须来自经授权的本机资料，单独克隆 Git 仓库无法取得。

```sh
set -eu
KIT=tools/art/environment/tileset-pipeline
python3 -B "$KIT/prepare.py" --root "$ROOT" --atlas "$ATLAS" --requests "$REQUESTS" --out "$INPUT"
python3 -B "$KIT/verify_inputs.py" "$INPUT" > "$LOCAL_INPUT_HASHES"
```

原料清单要同时采集普通读取、打包器整批请求、仅做存在性检查的文件、辅助进程处理的视频源以及地貌库直接引用。新增地图时要重新采集。只追踪 open 会漏掉 mapinfo 和未直接解码的变体。提交新的任务与配置后重新冻结对应源基线，第一轮失败只写入自己的结果目录。对输入缺件要更新私有清单并重做输入。不要把上轮 .work、编译包或图鉴全库搬进新目录。

## 2　在 Linux 独立目录从零重建

在目标机上使用相同的 KIT 目录。INPUT 是已私下交接的只读输入。RUN 必须不存在。比较 LOCAL_INPUT_HASHES 和 CLOUD_INPUT_HASHES 解析后的 JSON 字段，归档成员还会逐个校验 SHA256。不要从待测的 Linux 包改写 Mac 基线。

```sh
set -eu
python3 -m venv "$VENV"
. "$VENV/bin/activate"
python3 -m pip install --only-binary=:all: -r "$KIT/requirements.txt"
python3 -m pip check
python3 -B "$KIT/verify_inputs.py" "$INPUT" > "$CLOUD_INPUT_HASHES"
python3 -B "$KIT/cold.py" "$INPUT" "$RUN"
python3 -B "$KIT/fingerprints.py" "$RUN/client" "$INPUT/plan-lock.json" "$RUN/evidence/cloud-digests.json"
```

cold.py 将创建私有的新目录，检查输入中不存在旧包和工作缓存，重新提取原始文件并运行同一套转换器。查看 evidence/cold.json 的 ok、byteIdentical 和 evidence/run/run.json 的逐图状态。任一命令失败或摘要不一致即停止放行，失败记录原样留存。即使两个生成包名相同，也必须重新校验源图、配置和产物。

## 3　从 Mac 基线独立比对

将云端证据目录和该批次的 WC3 scenery 压缩文件取回。MAC_ROOT 指向原先的 Mac 隔离产物，CLOUD_SCENERY 中只放本批的摆放文件。本机运行下列命令。

```sh
python3 -B "$KIT/fingerprints.py" "$MAC_ROOT" "$KIT/mac-reference.json" "$MAC_DIGESTS"
python3 -B "$KIT/compare.py" "$MAC_DIGESTS" "$CLOUD_DIGESTS" "$KIT/mac-reference.json" "$REPORT" --local-scenery "$MAC_ROOT/.work/wc3/scenery" --cloud-scenery "$CLOUD_SCENERY"
```

校验完整包大小、SHA256 和每 1 MiB 分块摘要。两个 WC3 场景的附属 gzip 不同平台可产生不同压缩字节，需要解压后精确比对内容。最终 terrain.bin 和 scene.bin 仍按原始文件比对。保留冷跑与逐图证据。

## 批量边界

本流程只覆盖四图的转换。不能由此推断完整 CASC 在 Linux 上可以直接读取、全部地图可免干预、战役脚本已还原或云端可实机录制。新图按一套 Tileset 一份配置，每个任务使用隔离写目录和单独临时文件。未知笔刷、缺件、接缝、地标投影和水岸异常保持待复核。实机验收和发布独立安排。
