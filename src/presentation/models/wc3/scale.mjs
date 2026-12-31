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

// PLACEHOLDER_WC3. Relative to each stock model's authored size. Judge a
// hero among its own troops, without the ground insignia, at battle pitch.
const heroAndSummonScale = {
  Hamg:1.22, Hpal:1.47, Hmkg:1.50, Hblm:1.50,
  Ofar:1.17, Obla:1.12, Otch:1.04, Oshd:1.14,
  Udea:1.22, Ulic:1.10, Udre:1.32, Ucrl:1.18,
  Ekee:1.20, Edem:1.45, Emoo:1.18, Ewar:1.50,

  // Metamorphosis replaces the body. Avatar keeps the Mountain King rig.
  Edmm:1.30, ninf:1.40, hphx:1.65, hpxe:1.16, espv:1.40, even:1.06,

  // The original elemental, wolf and beetle ranks already grow in size.
  // Compress that spread so a pack still leaves its caster visible.
  hwat:.78, hwt2:.62, hwt3:.53, efon:.73,
  osw1:.90, osw2:.72, osw3:.63,
  osp1:.59, osp2:.65, osp3:.69, osp4:.74,
  nowl:.74, now2:.76, now3:.78,
  ucs1:1.18, ucs2:1.05, ucsB:1.05, ucs3:.96, ucsC:.96,
}

export function battleRigScale(spec, customRig = false, avatar = false) {
  if (customRig || spec.building) return fieldModelScale(spec, customRig)
  const factor = avatar && spec.rawcode === 'Hmkg' ? 2.25 : heroAndSummonScale[spec.rawcode] ?? 1
  return spec.modelScale * factor
}
