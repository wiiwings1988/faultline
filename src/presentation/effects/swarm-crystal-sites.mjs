// The active SC field packs use a skinned mesh at node 1. The topology is
// primitive-local; e.g. the same vent can follow its own joint in all three
// hive tiers. A joint array is reserved for a real light or energy volume.
const face=(primitive,triangle,corner)=>({kind:'triangle',node:1,mesh:0,primitive,triangle,corner})
const protoss=(period,...fixtures)=>({race:'protoss',period,fixtures})
const zerg=(period,...fixtures)=>({race:'zerg',period,fixtures})
const crystal=(anchor,color,width,height,range,power)=>({mode:'crystal',anchor,color,width,height,range,power})
const rune=(anchor,color,width,height)=>({mode:'rune',anchor,color,width,height})
const tissue=(anchor,color,width,height,range,power)=>({mode:'spore',anchor,color,width,height,range,power})
const vent=(anchor,color,width,height,axis,reach)=>({mode:'vent',anchor,color,width,height,axis,reach})

const cyan=0x53caff, ice=0x88e6ff, violet=0x9980ff
const acid=0xa7ed42, ember=0xff883e, lymph=0xf3649c
// The crystal primitive retracts on Stand Superior. Only the powered sphere
// replaces it; the front rim and base inlay remain on the shared gate rig.
const gateRim=vent(face(7,836,1),cyan,7,3,[0,1],29)
const gateInlay=rune(face(1,56,2),ice,4,2.5)
// Bone_Bubbles02/01 sit above the two lower sacs throughout Stand, B and C.
const broodSac=tissue(face(3,3084,1),ember,9,7,94,2.25)
const broodTwin=tissue(face(3,2185,1),0xff8349,7,6)

export const swarmCrystalSites={
  // Crystal_1 is the floating crystal's joint. A single rotating facet
  // spends part of the cycle on the far side and buries a surface halo.
  sc2_nexus:protoss(5.6,
    {mode:'crown',anchor:[4],color:0x52d1ff,width:11,height:38,range:158,power:6.5},
    rune(face(1,1897,0),ice,6,4),rune(face(1,1991,1),ice,6,4)),
  sc2_pylon:protoss(3.25,
    crystal(face(1,10,0),0x87d1ff,12,21,102,3.1),
    rune(face(0,53,1),cyan,4,7)),
  // Pair of actual Omni nodes on the gas outlets. The upper metal body is
  // sealed, so only a faint blue accent follows the outer energy seam.
  sc2_assimilator:protoss(4.2,
    crystal([34],0x56eddd,6,5,69,1.85),
    rune([35],0x56eddd,6,5),rune(face(3,82,2),cyan,3,3)),
  sc2_gateway:protoss(3.55,
    crystal(face(0,21,0),0x7dcdff,12,16,132.6,3.1),gateRim,gateInlay),
  sc2_warpgate:protoss(3.05,
    crystal([15],0x78bcff,18,18,132.6,3.1),gateRim,gateInlay),
  // Forge's digital sphere, plus the two moving pulse rails.
  sc2_forge:protoss(3.62,
    crystal([11],ice,8,8,76,2.05),
    rune(face(4,9,1),cyan,6,2),rune(face(4,29,1),cyan,6,2)),
  // Follow the luminous head and leave fire flashes to the weapon system.
  sc2_photon_cannon:protoss(2.95,
    crystal(face(0,32,1),0xa2ecff,6,6,60,1.8),
    rune(face(5,642,2),cyan,3,4)),
  sc2_cybernetics_core:protoss(3.7,
    crystal(face(1,1414,2),cyan,6,6,72,2),
    rune(face(1,1174,2),ice,4,5),rune(face(1,1247,2),ice,4,5)),
  sc2_twilight_council:protoss(4.35,
    crystal(face(2,252,1),violet,6,12,78,2.14),
    rune(face(2,410,1),0x78adff,5,3)),
  sc2_templar_archive:protoss(4.5,
    crystal(face(1,242,0),0x85d4ff,7,10,80,2.05),
    rune(face(1,587,2),cyan,5,3),rune(face(1,744,1),cyan,5,3)),
  // The Eye of Adun rotates. Both accents ride its two opposite shields.
  sc2_dark_shrine:protoss(4.7,
    crystal(face(1,50,2),0xb784ff,9,17,76,1.92),
    rune(face(3,895,0),violet,4,6),rune(face(3,548,0),violet,4,6)),
  sc2_robotics_facility:protoss(3.45,
    crystal(face(7,1962,0),ice,7,7,78,2.15),
    rune(face(6,11,2),cyan,6,3),rune(face(6,23,2),cyan,6,3)),
  sc2_robotics_bay:protoss(3.65,
    crystal([37],cyan,9,9,72,2),
    rune(face(0,633,2),ice,6,3)),
  // The stargate has an actual light in its open aperture. The fleet
  // beacon instead surrounds an enclosed globe, lit on the moving skin.
  sc2_stargate:protoss(3.85,
    crystal([50],0x63baff,16,18,102,2.5),
    rune(face(4,2721,0),ice,6,4),rune(face(4,137,1),ice,6,4)),
  sc2_fleet_beacon:protoss(4.15,
    crystal(face(0,10,2),0x689fff,13,13,91,2.36),
    rune(face(3,748,1),cyan,5,3)),

  // Zerg. Pigmented tissue, fluid and bone sockets pulse at different
  // scales; the upgraded hatchery crown does not exist in the first pose.
  sc2_hatchery:zerg(4.85,broodSac,broodTwin),
  sc2_lair:zerg(4.47,broodSac,broodTwin,tissue(face(4,3755,0),lymph,8,5)),
  sc2_hive:zerg(4.09,broodSac,broodTwin,tissue(face(4,3454,2),0xff6a87,9,7)),
  sc2_extractor:zerg(3.65,
    tissue(face(0,493,2),acid,8,6,68,2.05),
    tissue(face(0,1603,0),0xc8ef5c,7,5)),
  // The liquid primitive is exposed between the raised organic rim.
  sc2_spawning_pool:zerg(4.05,
    tissue(face(0,104,1),0x6cff25,13,7,62,1.65),
    tissue(face(0,53,0),acid,6,3)),
  sc2_evolution_chamber:zerg(4.35,
    tissue(face(0,586,1),lymph,8,7,58,1.67),
    tissue(face(0,1252,0),0xde72b6,6,5)),
  sc2_roach_warren:zerg(3.75,
    tissue(face(1,3092,1),0xe88c42,7,6,57,1.8),
    tissue(face(1,3048,2),0xe88c42,7,6)),
  sc2_baneling_nest:zerg(3.1,
    tissue(face(0,36,1),0xbeff35,11,8,66,2.36),
    tissue(face(1,146,0),acid,5,5),tissue(face(2,2581,0),acid,5,3)),
  // Rooted combat structures use Stand Burrow. No emitter is attached
  // to the bone spike, flying spore or hidden death-only primitive.
  sc2_spine_crawler:zerg(3.32,
    tissue(face(4,182,0),0xee6049,4,6,39,1.35)),
  sc2_spore_crawler:zerg(3.43,
    tissue(face(0,297,0),acid,6,5,46,1.52)),
  sc2_hydralisk_den:zerg(4.1,
    tissue(face(0,1140,0),0xd86bac,6,5,59,1.76),
    tissue(face(0,1093,0),lymph,5,5)),
  sc2_lurker_den:zerg(4.65,
    {...vent(face(0,3004,1),0xe86574,6,3,[0,1],19),range:55,power:1.68},
    tissue(face(0,3166,0),0xe98758,5,3)),
  sc2_spire:zerg(4.8,
    tissue(face(0,818,0),0xf274a1,7,8,60,1.72),
    tissue(face(0,485,0),0xb96ddd,5,6)),
  sc2_greater_spire:zerg(4.35,
    tissue(face(0,477,0),0xd586ff,8,7,74,2.05),
    tissue(face(0,770,2),0xd586ff,8,7)),
  sc2_infestation_pit:zerg(3.85,
    tissue(face(0,1846,0),0xfa6944,9,5,59,1.94),
    tissue(face(0,3309,0),0xe75151,6,4)),
  sc2_nydus_network:zerg(4.18,
    tissue(face(0,4353,1),0xde558e,8,6,67,2.02),
    tissue(face(0,4807,0),0xff9361,5,4)),
  sc2_ultralisk_cavern:zerg(4.62,
    tissue(face(1,858,1),0xe9b244,7,5,65,1.96),
    tissue(face(1,1243,2),0xe9b244,7,5),tissue(face(1,3023,1),ember,6,3)),
  // No outward spill or point-light request from a concealed creep source.
  sc2_creep_tumor:zerg(5.2,tissue(face(3,19,0),0xe96391,3.6,2.8)),
}
