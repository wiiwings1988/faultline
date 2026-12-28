# 酒馆静态肖像

PLACEHOLDER_SC2 · 来自制作人提供的本地 SC2 3.1.4 数据，仅用于开发。转成无损 WebP，保留原始 152 × 232 画幅。`tavern-ui.css` 分别对齐眼睛高度。狂热者用于兼容已有存档。

在根目录用以下命令重建。需要本地参考库和 ImageMagick。

```sh
work=.work/tavern-portraits-25/source
dest=assets/placeholder-sc2/hud-portraits/stills
mkdir -p "$work" "$dest"
for role in marine zergling zealot hightemplar; do
  mod=core
  if [ "$role" = hightemplar ]; then mod=liberty; fi
  file="mods/$mod.sc2mod/base.sc2assets/assets/textures/${role}portrait_static.dds"
  参考/tools/casc_tool extract 参考/sc2-casc "$file" "$work"
  magick "$work/$file" -define webp:lossless=true "$dest/$role.webp"
done
```
