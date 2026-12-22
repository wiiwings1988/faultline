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

// 04A adds rigid transforms in the wearer's neutral torso coordinates.
// Unlike donor tracks these are new, independently driven joints.
export const podJoints=['Guide','SightHelmet',...['R','L'].flatMap(id=>[
  'AimArm'+id,'AimForeArm'+id,'Glove'+id,'Link'+id,'Rod'+id,'Pod'+id,'Lid'+id,
  ...[0,1,2,3].map(i=>'Nose'+id+i),
])]

// The unit kind is shared. Decide from the detached loadout marker, not
// from the currently selected visual skin or whether a target is locked.
export const suitVersion=entity=>entity?.podOpen!=null?'04A':entity?.anvil?'03':'02D'
