# 幽灵狙击预警 · 01D 配色

2026-12-23 · [效果图](Ghost-01D-Ambush-UI.png) · [制作卡](README.md#ambush-warning)

内置图像生成工具以 [01C](Ghost-01C-Ambush-UI.png) 为底稿。制作人指定第一、二枪用橙色，第三枪起用红色。沿用前两枪的屏边方向提示，第三枪起仅在小地图提示大致范围。图中标题只用于看稿，红色取值为试色。

```text
Use case: precise-object-edit. Perform ONLY a localized orange-to-red color substitution in the THIRD (far right) panel of the supplied extra-wide three-panel interface concept. Keep intact the complete 2.65:1 widescreen composition, all three panels and all three minimaps, no cropping, no redesign. Everything in the left and middle panels remains exactly unchanged, especially the orange edge crescents and orange single and double chevrons, the orange header accents and the original text.
In the RIGHTMOST / THIRD panel ONLY change these existing orange pixels to bright vivid scarlet red (#FF3838) with good visibility on dark gray:
1. The small orange DASHED CIRCLE inside the little square minimap in the bottom LEFT corner of the THIRD panel (center x 73.5%, y 84% of whole image). Recolor the existing circle outline vivid bright RED, its transparent tint faint red too. Keep identical diameter and dashes, completely empty center with underlying map details still showing and no dot, no icon or pin. Leave the blue allies on the minimap blue.
2. The orange vertical accent bar and existing orange text “第三枪” in the top header of the rightmost panel become matching bright red. The white “疑似范围” stays white.
This is an extremely small color change to an existing graphic. All three exact headers remain “第一枪  来弹方向”, “第二枪  再次来袭”, “第三枪  疑似范围”. Preserve the terrain, character details, green health bars, original frame layout, text, all icons, all other colors, and camera angle exactly. The rightmost battlefield itself must remain entirely free of red markers: no additional graphics on the ground, no new arcs or arrows, no enemy position. Only the existing right-panel header accent and minimap circle are red.
```
