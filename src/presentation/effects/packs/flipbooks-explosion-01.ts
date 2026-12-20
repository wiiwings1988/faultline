// Own-authored HD Explosion, Muzzle Plume & Blast Smoke Flipbooks (v01/v02: 512px/cell Mantaflow fluid hero cores + 256px/cell standard).
import explosionOrange from '../../../../assets/vfx/flipbooks/02/explosion-orange-8x4-512.webp'
import fireboomOrange from '../../../../assets/vfx/flipbooks/02/fireboom-orange-8x4-512.webp'
import voidFireExplosion from '../../../../assets/vfx/flipbooks/01/void-fireexplosion01-8x8.webp'
import stormWhispyFire from '../../../../assets/vfx/flipbooks/01/storm-whispyexplosion01-8x8.webp'
import fireblast09 from '../../../../assets/vfx/flipbooks/01/fireblast09anim-8x4.webp'
import newboom1 from '../../../../assets/vfx/flipbooks/01/newboom1-8x4.webp'
import animfireghost from '../../../../assets/vfx/flipbooks/01/animfireghost4-2-4x2.webp'
import gunflashR1 from '../../../../assets/vfx/flipbooks/01/gunflash1-r1-2x1.webp'
import explosionBubble from '../../../../assets/vfx/flipbooks/01/explosionbubble1-2x2.webp'
import newsmoke01 from '../../../../assets/vfx/flipbooks/01/newsmoke01-8x8.webp'
import smoke1Blend from '../../../../assets/vfx/flipbooks/01/smoke1-blend-1x1.webp'
import smokelit from '../../../../assets/vfx/flipbooks/01/smokelit-1x1.webp'
import smokewetalpha from '../../../../assets/vfx/flipbooks/01/smokewetalpha-2x2.webp'

export const HD_EXPLOSION_FLIPBOOKS_01 = {
  version: '02',
  group: 'explosion',
  textures: {
    explosiona1_orange: {url: explosionOrange, cols: 8, rows: 4, prewarm: true},
    fireboom1: {url: fireboomOrange, cols: 8, rows: 4, prewarm: true},
    void_fireexplosion01: {url: voidFireExplosion, cols: 8, rows: 8},
    storm_fb_whispyexplosion01_fire: {url: stormWhispyFire, cols: 8, rows: 8},
    fireblast09anim: {url: fireblast09, cols: 8, rows: 4},
    newboom1: {url: newboom1, cols: 8, rows: 4},
    animfireghost4_2: {url: animfireghost, cols: 4, rows: 2},
    gunflash1_r1: {url: gunflashR1, cols: 2, rows: 1},
    explosionbubble1: {url: explosionBubble, cols: 2, rows: 2},
    newsmoke01: {url: newsmoke01, cols: 8, rows: 8},
    smoke1_blend: {url: smoke1Blend, cols: 1, rows: 1},
    smokelit: {url: smokelit, cols: 1, rows: 1, prewarm: true},
    smokewetalpha: {url: smokewetalpha, cols: 2, rows: 2},
  },
}

export default HD_EXPLOSION_FLIPBOOKS_01
