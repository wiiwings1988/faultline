// Own-authored HD Biological Blood Spray, Corrosive Zerg Acid & Viscera Flipbooks (v01, 18 sheets).
import bloodSquirtR1 from '../../../../assets/vfx/flipbooks/01/bloodsquirtrandom-r1-2x2.webp'
import bloodSquirtR1Sculpted from '../../../../assets/vfx/flipbooks/01/bloodsquirtrandom-r1sculpted-2x2.webp'
import bloodSquirtR2 from '../../../../assets/vfx/flipbooks/01/bloodsquirtrandom-r2-2x2.webp'
import bloodSquirtBlueR1 from '../../../../assets/vfx/flipbooks/01/bloodsquirtrandomblue-r1-2x2.webp'
import bloodTrailSculpted from '../../../../assets/vfx/flipbooks/01/blood-trailsculpted-2x1.webp'
import bloodSquirtA2 from '../../../../assets/vfx/flipbooks/01/bloodsquirt-a2-2x1.webp'
import bloodTerranTile from '../../../../assets/vfx/flipbooks/01/bloodterrantile-1x1.webp'
import bloodTerranTileBlue from '../../../../assets/vfx/flipbooks/01/bloodterrantileblue-2x2.webp'
import animGooSplat1 from '../../../../assets/vfx/flipbooks/01/animgoosplat1-4x4.webp'
import animGooSplat1White from '../../../../assets/vfx/flipbooks/01/animgoosplat1-white-4x4.webp'
import animGooSplat1Yellow from '../../../../assets/vfx/flipbooks/01/animgoosplat1-yellow-4x4.webp'
import newGooSculpted from '../../../../assets/vfx/flipbooks/01/newgoosculpted-4x4.webp'
import gooball1 from '../../../../assets/vfx/flipbooks/01/gooball-1-1x1.webp'
import stormGooball1Yellow from '../../../../assets/vfx/flipbooks/01/storm-gooball-1yellow-2x2.webp'
import gooTailsOrange from '../../../../assets/vfx/flipbooks/01/gootailssculpted-orange-2x1.webp'
import gooTailsSticky from '../../../../assets/vfx/flipbooks/01/gootailsstickysculpted-3x1.webp'
import gooTrailSculpted from '../../../../assets/vfx/flipbooks/01/gootrailsculpted-2x1.webp'
import zergGuts2 from '../../../../assets/vfx/flipbooks/01/zerg-guts2-2x2.webp'

export const HD_BIO_FLIPBOOKS_01 = {
  version: '01',
  group: 'bio',
  textures: {
    bloodsquirtrandom_r1: {url: bloodSquirtR1, cols: 2, rows: 2, prewarm: true},
    bloodsquirtrandom_r1sculpted: {url: bloodSquirtR1Sculpted, cols: 2, rows: 2, prewarm: true},
    bloodsquirtrandom_r2: {url: bloodSquirtR2, cols: 2, rows: 2},
    bloodsquirtrandomblue_r1: {url: bloodSquirtBlueR1, cols: 2, rows: 2},
    blood_trailsculpted_diffuse: {url: bloodTrailSculpted, cols: 2, rows: 1},
    bloodsquirt_a2: {url: bloodSquirtA2, cols: 2, rows: 1},
    bloodterrantile: {url: bloodTerranTile, cols: 1, rows: 1},
    bloodterrantileblue: {url: bloodTerranTileBlue, cols: 2, rows: 2},
    animgoosplat1: {url: animGooSplat1, cols: 4, rows: 4},
    animgoosplat1_white: {url: animGooSplat1White, cols: 4, rows: 4},
    animgoosplat1_yellow: {url: animGooSplat1Yellow, cols: 4, rows: 4},
    newgoosculpted_diffuse: {url: newGooSculpted, cols: 4, rows: 4},
    gooball_1: {url: gooball1, cols: 1, rows: 1},
    storm_gooball_1yellow: {url: stormGooball1Yellow, cols: 2, rows: 2},
    gootailssculpted_orange: {url: gooTailsOrange, cols: 2, rows: 1},
    gootailsstickysculpted_diffuse: {url: gooTailsSticky, cols: 3, rows: 1},
    gootrailsculpted_diffuse: {url: gooTrailSculpted, cols: 2, rows: 1},
    zerg_guts2: {url: zergGuts2, cols: 2, rows: 2},
  },
}

export default HD_BIO_FLIPBOOKS_01
