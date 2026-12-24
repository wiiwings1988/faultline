// PLACEHOLDER_SC2: Dedicated lightweight Main Menu combat VFX sprite & emitter micro-pack (~0.6 MB raw vs 6.07 MB full 3-race vfx-terran.ts)
import tex_0 from '../../../../assets/placeholder-sc2/terran/vfx/ash_r1.png'
import tex_1 from '../../../../assets/placeholder-sc2/terran/vfx/bloodsquirt_a2.png'
import tex_2 from '../../../../assets/placeholder-sc2/terran/vfx/bloodsquirtrandom_r1.png'
import tex_3 from '../../../../assets/placeholder-sc2/terran/vfx/bloodterrantile.png'
import tex_4 from '../../../../assets/placeholder-sc2/terran/vfx/dirtdebris1.png'
import tex_5 from '../../../../assets/placeholder-sc2/terran/vfx/dust3.png'
import tex_6 from '../../../../assets/placeholder-sc2/terran/vfx/explosiona1_orange.png'
import tex_7 from '../../../../assets/placeholder-sc2/terran/vfx/fireblast09anim.png'
import tex_8 from '../../../../assets/placeholder-sc2/terran/vfx/fireboom1.png'
import tex_9 from '../../../../assets/placeholder-sc2/terran/vfx/firestreak7.png'
import tex_10 from '../../../../assets/placeholder-sc2/terran/vfx/flame3_r1.png'
import tex_11 from '../../../../assets/placeholder-sc2/terran/vfx/flame4saturated.png'
import tex_12 from '../../../../assets/placeholder-sc2/terran/vfx/flare1_orange4.png'
import tex_13 from '../../../../assets/placeholder-sc2/terran/vfx/glow_haze1.png'
import tex_14 from '../../../../assets/placeholder-sc2/terran/vfx/glow_orange1.png'
import tex_15 from '../../../../assets/placeholder-sc2/terran/vfx/glow_yellow1.png'
import tex_16 from '../../../../assets/placeholder-sc2/terran/vfx/gooball_1.png'
import tex_17 from '../../../../assets/placeholder-sc2/terran/vfx/gooball_1_yellow.png'
import tex_18 from '../../../../assets/placeholder-sc2/terran/vfx/goosplat_3.png'
import tex_19 from '../../../../assets/placeholder-sc2/terran/vfx/gunflash1.png'
import tex_20 from '../../../../assets/placeholder-sc2/terran/vfx/newgoosculpted_diffuse.png'
import tex_21 from '../../../../assets/placeholder-sc2/terran/vfx/smokelit.png'
import tex_22 from '../../../../assets/placeholder-sc2/terran/vfx/smokewetalpha.png'
import tex_23 from '../../../../assets/placeholder-sc2/terran/vfx/smokewispy9green.png'
import tex_24 from '../../../../assets/placeholder-sc2/terran/vfx/sparks4.png'

export default {
  textures: {
    "ash_r1": tex_0,
    "bloodsquirt_a2": tex_1,
    "bloodsquirtrandom_r1": tex_2,
    "bloodterrantile": tex_3,
    "dirtdebris1": tex_4,
    "dust3": tex_5,
    "explosiona1_orange": tex_6,
    "fireblast09anim": tex_7,
    "fireboom1": tex_8,
    "firestreak7": tex_9,
    "flame3_r1": tex_10,
    "flame4saturated": tex_11,
    "flare1_orange4": tex_12,
    "glow_haze1": tex_13,
    "glow_orange1": tex_14,
    "glow_yellow1": tex_15,
    "gooball_1": tex_16,
    "gooball_1_yellow": tex_17,
    "goosplat_3": tex_18,
    "gunflash1": tex_19,
    "newgoosculpted_diffuse": tex_20,
    "smokelit": tex_21,
    "smokewetalpha": tex_22,
    "smokewispy9green": tex_23,
    "sparks4": tex_24,
  },
  emitters: {
    "blood_target_impact": [
      {
        "kind": "par",
        "texture": "bloodsquirtrandom_r1",
        "additive": false,
        "cols": 2,
        "rows": 1,
        "speedMin": 0.98,
        "speedMax": 2.4,
        "lifeMin": 0.25,
        "lifeMax": 0.4,
        "sizes": [
          0.09,
          0.12,
          0.04
        ],
        "colorStart": [
          255,
          255,
          255,
          255
        ],
        "colorMid": [
          255,
          255,
          255,
          186
        ],
        "colorEnd": [
          255,
          255,
          255,
          0
        ],
        "gravity": 0,
        "maxParticles": 29
      },
      {
        "kind": "par",
        "texture": "bloodsquirtrandom_r1",
        "additive": false,
        "cols": 2,
        "rows": 2,
        "speedMin": 0.86,
        "speedMax": 2.17,
        "lifeMin": 0.5,
        "lifeMax": 0.8,
        "sizes": [
          0.18,
          0.29,
          0.29
        ],
        "colorStart": [
          255,
          255,
          255,
          199
        ],
        "colorMid": [
          255,
          255,
          255,
          132
        ],
        "colorEnd": [
          255,
          255,
          255,
          0
        ],
        "gravity": 1.44,
        "maxParticles": 48
      }
    ],
    "marine_attack_impact": [
      {
        "kind": "par",
        "texture": "sparks4",
        "additive": true,
        "cols": 2,
        "rows": 2,
        "speedMin": 1.5,
        "speedMax": 3.2,
        "lifeMin": 0.1,
        "lifeMax": 0.15,
        "sizes": [
          0.09,
          0.12,
          0.04
        ],
        "colorStart": [
          255,
          255,
          255,
          220
        ],
        "colorMid": [
          222,
          143,
          18,
          134
        ],
        "colorEnd": [
          222,
          143,
          18,
          0
        ],
        "gravity": 0,
        "maxParticles": 23
      },
      {
        "kind": "par",
        "texture": "smokelit",
        "additive": false,
        "cols": 1,
        "rows": 1,
        "speedMin": 0.05,
        "speedMax": 0.5,
        "lifeMin": 0.5,
        "lifeMax": 0.9,
        "sizes": [
          0.17,
          0.26,
          0.41
        ],
        "colorStart": [
          255,
          255,
          255,
          50
        ],
        "colorMid": [
          22,
          22,
          22,
          0
        ],
        "colorEnd": [
          22,
          22,
          22,
          0
        ],
        "gravity": -0.5,
        "maxParticles": 33
      }
    ],
    "marine_attack_launch": [
      {
        "kind": "par",
        "texture": "glow_yellow1",
        "additive": true,
        "cols": 1,
        "rows": 1,
        "speedMin": 6.78,
        "speedMax": 11.83,
        "lifeMin": 0.12,
        "lifeMax": 0.16,
        "sizes": [
          0.02,
          0.02,
          0.01
        ],
        "colorStart": [
          255,
          255,
          255,
          49
        ],
        "colorMid": [
          255,
          255,
          255,
          0
        ],
        "colorEnd": [
          230,
          22,
          22,
          0
        ],
        "gravity": 0,
        "maxParticles": 22
      }
    ],
    "marine_death_acid": [
      {
        "kind": "par",
        "texture": "ash_r1",
        "additive": false,
        "cols": 2,
        "rows": 2,
        "speedMin": 0.19,
        "speedMax": 0.34,
        "lifeMin": 0.2,
        "lifeMax": 0.3,
        "sizes": [
          0.34,
          0.08,
          0.08
        ],
        "colorStart": [
          142,
          211,
          69,
          18
        ],
        "colorMid": [
          65,
          165,
          57,
          187
        ],
        "colorEnd": [
          65,
          165,
          57,
          0
        ],
        "gravity": -4.8,
        "maxParticles": 25,
        "fireSmoke": true
      },
      {
        "kind": "par",
        "texture": "ash_r1",
        "additive": false,
        "cols": 2,
        "rows": 2,
        "speedMin": 0.19,
        "speedMax": 0.34,
        "lifeMin": 0.2,
        "lifeMax": 0.3,
        "sizes": [
          0.34,
          0.08,
          0.08
        ],
        "colorStart": [
          157,
          206,
          87,
          18
        ],
        "colorMid": [
          52,
          182,
          61,
          187
        ],
        "colorEnd": [
          52,
          182,
          61,
          0
        ],
        "gravity": -4.8,
        "maxParticles": 25,
        "fireSmoke": true
      },
      {
        "kind": "par",
        "texture": "goosplat_3",
        "additive": true,
        "cols": 1,
        "rows": 1,
        "speedMin": 0.65,
        "speedMax": 1.85,
        "lifeMin": 0.3,
        "lifeMax": 1,
        "sizes": [
          0.1,
          0.07,
          0.07
        ],
        "colorStart": [
          255,
          255,
          255,
          255
        ],
        "colorMid": [
          255,
          255,
          255,
          184
        ],
        "colorEnd": [
          255,
          255,
          255,
          0
        ],
        "gravity": 3,
        "maxParticles": 48
      },
      {
        "kind": "par",
        "texture": "ash_r1",
        "additive": false,
        "cols": 2,
        "rows": 2,
        "speedMin": 0.42,
        "speedMax": 0.55,
        "lifeMin": 0.35,
        "lifeMax": 0.5,
        "sizes": [
          0.39,
          0.08,
          0.08
        ],
        "colorStart": [
          131,
          189,
          70,
          140
        ],
        "colorMid": [
          112,
          213,
          72,
          155
        ],
        "colorEnd": [
          112,
          213,
          72,
          0
        ],
        "gravity": -4.8,
        "maxParticles": 27,
        "fireSmoke": true
      },
      {
        "kind": "par",
        "texture": "ash_r1",
        "additive": false,
        "cols": 2,
        "rows": 2,
        "speedMin": 0.4,
        "speedMax": 0.89,
        "lifeMin": 2,
        "lifeMax": 4,
        "sizes": [
          0.1,
          0.05,
          0.05
        ],
        "colorStart": [
          42,
          123,
          46,
          255
        ],
        "colorMid": [
          57,
          57,
          57,
          190
        ],
        "colorEnd": [
          12,
          12,
          12,
          0
        ],
        "gravity": -0.66,
        "maxParticles": 48
      },
      {
        "kind": "par",
        "texture": "smokelit",
        "additive": false,
        "cols": 1,
        "rows": 1,
        "speedMin": 0.13,
        "speedMax": 0.42,
        "lifeMin": 1,
        "lifeMax": 3,
        "sizes": [
          0.4,
          0.88,
          0.88
        ],
        "colorStart": [
          72,
          135,
          67,
          122
        ],
        "colorMid": [
          77,
          77,
          77,
          193
        ],
        "colorEnd": [
          77,
          77,
          77,
          0
        ],
        "gravity": -0.66,
        "maxParticles": 48
      }
    ],
    "marine_death_eviscerate": [
      {
        "kind": "par",
        "texture": "bloodsquirtrandom_r1",
        "additive": false,
        "cols": 2,
        "rows": 2,
        "speedMin": 0.75,
        "speedMax": 1.72,
        "lifeMin": 0.3,
        "lifeMax": 0.8,
        "sizes": [
          0.14,
          0.74,
          0.74
        ],
        "colorStart": [
          255,
          255,
          255,
          255
        ],
        "colorMid": [
          255,
          255,
          255,
          255
        ],
        "colorEnd": [
          255,
          255,
          255,
          0
        ],
        "gravity": 3.33,
        "maxParticles": 48
      },
      {
        "kind": "par",
        "texture": "bloodsquirtrandom_r1",
        "additive": false,
        "cols": 2,
        "rows": 2,
        "speedMin": 1.28,
        "speedMax": 2.05,
        "lifeMin": 0.5,
        "lifeMax": 0.7,
        "sizes": [
          0.13,
          0.48,
          0.48
        ],
        "colorStart": [
          255,
          255,
          255,
          255
        ],
        "colorMid": [
          255,
          255,
          255,
          255
        ],
        "colorEnd": [
          255,
          255,
          255,
          0
        ],
        "gravity": 0.8,
        "maxParticles": 48
      },
      {
        "kind": "par",
        "texture": "bloodsquirt_a2",
        "additive": false,
        "cols": 2,
        "rows": 1,
        "speedMin": 1.88,
        "speedMax": 3.1,
        "lifeMin": 0.4,
        "lifeMax": 0.6,
        "sizes": [
          0.27,
          0.42,
          0.42
        ],
        "colorStart": [
          255,
          255,
          255,
          255
        ],
        "colorMid": [
          255,
          255,
          255,
          255
        ],
        "colorEnd": [
          255,
          255,
          255,
          0
        ],
        "gravity": 0,
        "maxParticles": 26
      },
      {
        "kind": "par",
        "texture": "bloodterrantile",
        "additive": false,
        "cols": 1,
        "rows": 1,
        "speedMin": 0,
        "speedMax": 1,
        "lifeMin": 3.5,
        "lifeMax": 4,
        "sizes": [
          0.88,
          0.88,
          0.88
        ],
        "colorStart": [
          255,
          255,
          255,
          255
        ],
        "colorMid": [
          255,
          255,
          255,
          255
        ],
        "colorEnd": [
          255,
          255,
          255,
          0
        ],
        "gravity": 0,
        "maxParticles": 48
      },
      {
        "kind": "par",
        "texture": "bloodterrantile",
        "additive": false,
        "cols": 1,
        "rows": 1,
        "speedMin": 0,
        "speedMax": 1,
        "lifeMin": 3.5,
        "lifeMax": 4,
        "sizes": [
          0.88,
          0.88,
          0.88
        ],
        "colorStart": [
          255,
          255,
          255,
          255
        ],
        "colorMid": [
          255,
          255,
          255,
          255
        ],
        "colorEnd": [
          255,
          255,
          255,
          0
        ],
        "gravity": 0,
        "maxParticles": 48
      }
    ],
    "marine_death_fire": [
      {
        "kind": "par",
        "texture": "flame3_r1",
        "additive": true,
        "cols": 2,
        "rows": 2,
        "speedMin": 0.19,
        "speedMax": 0.34,
        "lifeMin": 0.2,
        "lifeMax": 0.3,
        "sizes": [
          0.34,
          0.08,
          0.08
        ],
        "colorStart": [
          255,
          255,
          255,
          18
        ],
        "colorMid": [
          255,
          255,
          255,
          187
        ],
        "colorEnd": [
          255,
          255,
          255,
          0
        ],
        "gravity": -4.8,
        "maxParticles": 25
      },
      {
        "kind": "par",
        "texture": "flame3_r1",
        "additive": true,
        "cols": 2,
        "rows": 2,
        "speedMin": 0.19,
        "speedMax": 0.34,
        "lifeMin": 0.2,
        "lifeMax": 0.3,
        "sizes": [
          0.34,
          0.08,
          0.08
        ],
        "colorStart": [
          255,
          255,
          255,
          18
        ],
        "colorMid": [
          255,
          255,
          255,
          187
        ],
        "colorEnd": [
          255,
          255,
          255,
          0
        ],
        "gravity": -4.8,
        "maxParticles": 25
      },
      {
        "kind": "par",
        "texture": "flame3_r1",
        "additive": true,
        "cols": 2,
        "rows": 2,
        "speedMin": 0.42,
        "speedMax": 0.55,
        "lifeMin": 0.35,
        "lifeMax": 0.5,
        "sizes": [
          0.39,
          0.08,
          0.08
        ],
        "colorStart": [
          255,
          255,
          255,
          140
        ],
        "colorMid": [
          255,
          255,
          255,
          155
        ],
        "colorEnd": [
          255,
          255,
          255,
          0
        ],
        "gravity": -4.8,
        "maxParticles": 27
      },
      {
        "kind": "par",
        "texture": "glow_orange1",
        "additive": true,
        "cols": 1,
        "rows": 1,
        "speedMin": 0,
        "speedMax": 0.2,
        "lifeMin": 1,
        "lifeMax": 1.6,
        "sizes": [
          0.09,
          0.03,
          0.03
        ],
        "colorStart": [
          236,
          55,
          42,
          138
        ],
        "colorMid": [
          240,
          102,
          47,
          205
        ],
        "colorEnd": [
          255,
          255,
          255,
          0
        ],
        "gravity": -1.44,
        "maxParticles": 48
      },
      {
        "kind": "par",
        "texture": "dust3",
        "additive": false,
        "cols": 1,
        "rows": 1,
        "speedMin": 0.07,
        "speedMax": 0.36,
        "lifeMin": 1,
        "lifeMax": 1.5,
        "sizes": [
          0.25,
          0.57,
          0.57
        ],
        "colorStart": [
          242,
          82,
          32,
          128
        ],
        "colorMid": [
          37,
          37,
          37,
          166
        ],
        "colorEnd": [
          37,
          37,
          37,
          0
        ],
        "gravity": -1.11,
        "maxParticles": 38
      },
      {
        "kind": "par",
        "texture": "ash_r1",
        "additive": false,
        "cols": 2,
        "rows": 2,
        "speedMin": 0.4,
        "speedMax": 0.89,
        "lifeMin": 2,
        "lifeMax": 4,
        "sizes": [
          0.12,
          0.07,
          0.07
        ],
        "colorStart": [
          135,
          42,
          42,
          255
        ],
        "colorMid": [
          57,
          57,
          57,
          255
        ],
        "colorEnd": [
          12,
          12,
          12,
          0
        ],
        "gravity": -0.66,
        "maxParticles": 48
      },
      {
        "kind": "par",
        "texture": "smokelit",
        "additive": false,
        "cols": 1,
        "rows": 1,
        "speedMin": 0.13,
        "speedMax": 0.42,
        "lifeMin": 1,
        "lifeMax": 3,
        "sizes": [
          0.4,
          0.88,
          0.88
        ],
        "colorStart": [
          67,
          67,
          67,
          122
        ],
        "colorMid": [
          77,
          77,
          77,
          193
        ],
        "colorEnd": [
          77,
          77,
          77,
          0
        ],
        "gravity": -0.66,
        "maxParticles": 48
      }
    ],
    "scv_work": [
      {
        "kind": "par",
        "texture": "glow_haze1",
        "additive": true,
        "cols": 1,
        "rows": 1,
        "speedMin": 0.1,
        "speedMax": 1,
        "lifeMin": 0.22,
        "lifeMax": 4,
        "sizes": [
          0.31,
          0.72,
          0.1
        ],
        "colorStart": [
          255,
          255,
          255,
          55
        ],
        "colorMid": [
          255,
          255,
          255,
          206
        ],
        "colorEnd": [
          255,
          255,
          255,
          15
        ],
        "gravity": 0,
        "maxParticles": 18
      },
      {
        "kind": "par",
        "texture": "glow_orange1",
        "additive": true,
        "cols": 1,
        "rows": 1,
        "speedMin": 4.15,
        "speedMax": 4.73,
        "lifeMin": 0.22,
        "lifeMax": 0.4,
        "sizes": [
          0.15,
          0.02,
          0.01
        ],
        "colorStart": [
          255,
          255,
          255,
          255
        ],
        "colorMid": [
          255,
          255,
          255,
          255
        ],
        "colorEnd": [
          255,
          255,
          255,
          36
        ],
        "gravity": 25,
        "maxParticles": 29
      }
    ]
  },
}
