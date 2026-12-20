// Own-authored HD Flame Tongues, Ballistic Impact Sparks & Smoldering Ash Flipbooks (v01, 11 sheets).
import flame2 from '../../../../assets/vfx/flipbooks/01/flame2-8x4.webp'
import flame3R1 from '../../../../assets/vfx/flipbooks/01/flame3-r1-2x2.webp'
import flame3BlueR1 from '../../../../assets/vfx/flipbooks/01/flame3blue-r1-2x2.webp'
import flame4 from '../../../../assets/vfx/flipbooks/01/flame4-2x2.webp'
import flame4Green from '../../../../assets/vfx/flipbooks/01/flame4green-2x2.webp'
import flame4Saturated from '../../../../assets/vfx/flipbooks/01/flame4saturated-2x2.webp'
import firetile6 from '../../../../assets/vfx/flipbooks/01/firetile6-2x2.webp'
import sparks4 from '../../../../assets/vfx/flipbooks/01/sparks4-2x2.webp'
import ashR1 from '../../../../assets/vfx/flipbooks/01/ash-r1-2x2.webp'
import stormAshes01 from '../../../../assets/vfx/flipbooks/01/storm-fb-ashes01-4x4.webp'
import stormWhitea01 from '../../../../assets/vfx/flipbooks/01/storm-whitea01-3x3.webp'

export const HD_FLAME_FLIPBOOKS_01 = {
  version: '01',
  group: 'flame',
  textures: {
    flame2: {url: flame2, cols: 8, rows: 4},
    flame3_r1: {url: flame3R1, cols: 2, rows: 2, prewarm: true},
    flame3blue_r1: {url: flame3BlueR1, cols: 2, rows: 2},
    flame4: {url: flame4, cols: 2, rows: 2},
    flame4green: {url: flame4Green, cols: 2, rows: 2},
    flame4saturated: {url: flame4Saturated, cols: 2, rows: 2},
    firetile6: {url: firetile6, cols: 2, rows: 2},
    sparks4: {url: sparks4, cols: 2, rows: 2, prewarm: true},
    ash_r1: {url: ashR1, cols: 2, rows: 2},
    storm_fb_ashes01_diff: {url: stormAshes01, cols: 4, rows: 4},
    storm_whitea01: {url: stormWhitea01, cols: 3, rows: 3},
  },
}

export default HD_FLAME_FLIPBOOKS_01
