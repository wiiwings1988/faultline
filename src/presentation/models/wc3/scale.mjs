// Field art only. The local WC3 rigs already contain the model-to-world unit
// conversion. Keep native scale for troops, map props and unlisted buildings.
// Group by the painted silhouette at battle pitch, not by collision radius.
const buildingScale = {
  // Hall tiers use the same rig. Larger night elf crowns already grow on
  // upgrade, so taper the correction and leave the Tree of Eternity alone.
  htow:1.16, hkee:1.16, hcas:1.16,
  ogre:1.08, ostr:1.08, ofrt:1.08,
  unpl:1.16, unp1:1.16, unp2:1.16,
  etol:1.20, etoa:1.06,

  // Supply. Keep the ziggurat and its tower upgrades on one footprint.
  hhou:1.30, otrb:1.12, uzig:1.10, uzg1:1.10, uzg2:1.10, emow:1.08,

  // Production, research and altars.
  hbar:1.12, harm:1.10, hars:1.12, hbla:1.10, hlum:1.12, halt:1.16,
  obar:1.18, obea:1.08, osld:1.14, ofor:1.16, otto:1.18, oalt:1.16,
  usep:1.14, ubon:1.10, uslh:1.14, utod:1.12, ugrv:1.14, usap:1.16, uaod:1.16,
  eaom:1.12, eaow:1.08, eaoe:1.10, edob:1.12, edos:1.12, eate:1.14,
}

export function fieldModelScale(spec, customRig = false) {
  if (!spec.building || spec.neutral || customRig) return spec.modelScale
  return spec.modelScale * (buildingScale[spec.rawcode] ?? 1)
}
