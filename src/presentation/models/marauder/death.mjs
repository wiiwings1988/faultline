// PLACEHOLDER_SC2. The standard rig mixes three falls, a blast and a
// silent kill. The severed rig has its own single sequence. Both the body
// and the effect clock must select the same track without editing the clip.
const dedicated = {
  blast: 'Death Blast',
  silentkill: 'Death Silentkill',
  eviscerate: 'Death Eviscerate',
}

export function selectMarauderDeath(candidates, deathType, id = 0) {
  const name = dedicated[deathType]
  if (name) {
    const match = candidates.find(clip => clip.name === name)
    if (match) return match
    console.warn('劫掠者缺少专属阵亡动作，尝试普通倒地', name)
  }
  const falls = candidates.filter(clip => /^Death(?: 0[12])?$/.test(clip.name))
  return falls.length ? falls[Math.abs(id | 0) % falls.length] : null
}
