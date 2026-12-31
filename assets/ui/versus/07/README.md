# 对战信息 · 酒馆外观 07

第七稿的切片原件保留在本目录。第九稿的 [tavern-art.ts](../../../../src/presentation/ui/pages/versus-lobby/tavern-art.ts) 仅引用本目录的设置齿轮，地图库按键改用人族铸铁素材。七枚铜章独立使用 [V19 徽记](../../../../src/presentation/ui/shared/race-crests.ts)。动态数字、文字和状态由各控件负责。场景和地图都不使用母版截图作为背景。

常规构建运行 `npm run build`，直接读取本目录中的 WebP。仅重新切片时需要 ImageMagick 7 和本机 1672 × 941 母版，命令如下。

```sh
node tools/ui/slice-versus-07.mjs "outputs/酒馆整备页设计/07-对战信息/01-对战信息.png"
```

如另存了原稿，命令参数可改为该 PNG 路径。母版的面板位置或尺寸变化时，应同步调整 [切片范围](../../../../tools/ui/slice-versus-07.mjs) 和 CSS 的边框分割值。
