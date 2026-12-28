import type {Wc3Kind} from './wc3-ids.generated.ts'

// World units. Authored from the low sections of the local field rigs, not
// from screen bounds. The third value is the mobile trunk when uprooted.
// Every upgrade family reserves its largest base before the first payment.
// The two numbers stay independent of weapon range and target radii.
type Footprint = readonly [placement: number, wall: number, walking?: number]

export const WC3_FOOTPRINTS: Readonly<Partial<Record<Wc3Kind,Footprint>>> = {
  // Alliance
  wc3_htow:[100,78], wc3_hkee:[100,78], wc3_hcas:[100,92],
  wc3_hwtw:[27,22], wc3_hgtw:[27,22], wc3_hctw:[27,22], wc3_hatw:[27,22],
  wc3_hhou:[32,30], wc3_hbar:[72,64], wc3_halt:[56,50],
  wc3_harm:[60,56], wc3_hars:[60,58], wc3_hbla:[62,58],
  wc3_hgra:[56,52], wc3_hlum:[70,64], wc3_hvlt:[56,46],

  // Horde
  wc3_ogre:[96,92], wc3_ostr:[96,92], wc3_ofrt:[96,94],
  wc3_otrb:[38,36], wc3_obar:[68,66], wc3_oalt:[56,52],
  wc3_obea:[70,68], wc3_ofor:[56,48], wc3_osld:[54,52],
  wc3_otto:[50,48], wc3_ovln:[50,42], wc3_owtw:[30,26],

  // Scourge. The airborne hall needs a stable ring below the levitating
  // mass even though a thin central spire is the only low solid section.
  wc3_unpl:[84,74], wc3_unp1:[84,74], wc3_unp2:[84,74],
  wc3_uzig:[42,36], wc3_uzg1:[42,36], wc3_uzg2:[42,36],
  wc3_usep:[64,60], wc3_uaod:[56,50], wc3_ubon:[54,48],
  wc3_ugrv:[56,46], wc3_usap:[60,54], wc3_uslh:[44,36],
  wc3_utod:[64,62], wc3_utom:[54,52],

  // Night elf trees reserve the final rooted base. Never use the spread
  // of an upper canopy as an obstacle while the tree is walking.
  wc3_etol:[96,52,46], wc3_etoa:[96,66,52], wc3_etoe:[96,86,62],
  wc3_eaom:[54,44,32], wc3_eaoe:[54,46,34], wc3_eaow:[50,42,32],
  wc3_eden:[54,50,36], wc3_etrp:[46,42,30],
  wc3_eate:[64,62], wc3_edob:[56,52], wc3_edos:[52,44], wc3_emow:[42,36],

  // Both covers share the mineral host's centre. The outer roots and
  // summoning circle enclose dedicated worker stations, not solid walls.
  wc3_egol:[72,34], wc3_ugol:[64,36],
}
