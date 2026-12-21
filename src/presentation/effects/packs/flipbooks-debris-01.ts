// Own-authored HD 3D-Sculpted PBR Terran Armor, Protoss Hull, Khaydarin Crystal & Zerg Chitin Debris Flipbooks (v01, 10 sheets).
import terranDebrisDiffuse from '../../../../assets/vfx/flipbooks/01/terrandebrissculpted-diffuse-3x3.webp'
import terranDebrisSpecular from '../../../../assets/vfx/flipbooks/01/terrandebrissculpted-specular-3x3.webp'
import fallingJunk from '../../../../assets/vfx/flipbooks/01/falling-junk-diffuse-4x1.webp'
import protossDebrisDiffuse from '../../../../assets/vfx/flipbooks/01/protossdebrissculpted-diffuse-3x3.webp'
import protossDebrisBits from '../../../../assets/vfx/flipbooks/01/protossdebrisbits1-2x2.webp'
import crystalSculpted from '../../../../assets/vfx/flipbooks/01/crystalsculpted-diffuse-3x3.webp'
import crystalDebrisR1 from '../../../../assets/vfx/flipbooks/01/crystal-debrisr1-2x2.webp'
import glassSculpted from '../../../../assets/vfx/flipbooks/01/glasssculpted-diffuse-3x3.webp'
import zergCarapaceRed from '../../../../assets/vfx/flipbooks/01/zergsculptedcarapacered-diffuse-2x2.webp'
import zergCarapaceYellow from '../../../../assets/vfx/flipbooks/01/zergsculptedcarapaceyellow-diffuse-2x2.webp'

export const HD_DEBRIS_FLIPBOOKS_01 = {
  version: '01',
  group: 'debris',
  textures: {
    terrandebrissculpted_diffuse: {url: terranDebrisDiffuse, cols: 3, rows: 3, prewarm: true},
    terrandebrissculpted_specular: {url: terranDebrisSpecular, cols: 3, rows: 3},
    falling_junk_diffuse: {url: fallingJunk, cols: 4, rows: 1, prewarm: true},
    protossdebrissculpted_diffuse: {url: protossDebrisDiffuse, cols: 3, rows: 3, prewarm: true},
    protossdebrisbits1: {url: protossDebrisBits, cols: 2, rows: 2},
    crystalsculpted_diffuse: {url: crystalSculpted, cols: 3, rows: 3, prewarm: true},
    crystal_debrisr1: {url: crystalDebrisR1, cols: 2, rows: 2},
    glasssculpted_diffuse: {url: glassSculpted, cols: 3, rows: 3},
    zergsculptedcarapacered_diffuse: {url: zergCarapaceRed, cols: 2, rows: 2, prewarm: true},
    zergsculptedcarapaceyellow_diffuse: {url: zergCarapaceYellow, cols: 2, rows: 2},
  },
}

export default HD_DEBRIS_FLIPBOOKS_01
