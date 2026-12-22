# 对战大厅三族外框

编辑 `assets/hud/19/plate-{terran,zerg,protoss}.webp`、公共 V19 模具或大厅切片参数后，在项目根目录运行 `node tools/art/lobby-skins/bake.mjs`。生成器使用项目已有的 esbuild、Playwright 和本机 Chrome 的离线空白画布。三份产物位于 `assets/ui/lobby-skins/`，随正常的 `npm run build` 并入对战大厅按需模块。整局构建不自动重烘。

`stamp.mjs` 保留大厅专用的切片、键帽比例和种族配色。它直接调用 `src/presentation/ui/shared/v19-foundry.ts` 中的原始模具。每份资源包包含 4 字节小端头长度、UTF-8 JSON 索引和去重后的 WebP 数据，索引偏移量相对于图像区起点。

`src/presentation/ui/pages/versus-lobby/foundry.mjs` 首次选中对应种族才解码图像。样式只写入大厅根节点，重新进入大厅时复用已解码的资源。销毁大厅实例时释放全部对象 URL。
