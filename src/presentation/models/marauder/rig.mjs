// PLACEHOLDER_SC2: only the existing animation rigs feed these named mounts.
// Evisceration separates the right cannon and combines the two feeders.
export function marauderSlots(bones,names,split){
  const fallback={
    BoneToeR:'BoneFootR',BoneToeL:'BoneFootL',DickProtector:'Object05',
    BoneBackPack01:'tanks',BoneBackPack02:'tanks',Object02:'Mesh02',
  }
  const cut={BoneForeArmR:'Mesh02',BoneArmR:'BoneShoulderR'}
  return names.map(name=>{
    const active=(split && cut[name])||name
    const index=bones.findIndex(b=>b.name===active)
    if(index>=0)return index
    const alt=bones.findIndex(b=>b.name===fallback[active])
    if(alt<0)throw Error('Marauder missing armour joint '+active)
    return alt
  })
}
