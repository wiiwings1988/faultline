// PLACEHOLDER_WC3. AbilitySkin effects for successful uses and pickups.
// IDs are the item abilities, never the unit type of the carrier.
export const eventArt={
  AIh1:'aihetarget',AIh2:'aihetarget',AIha:'aihetarget',
  AIm1:'aimatarget',AIm2:'aimatarget',AImr:'aimatarget',
  AIam:'aiamtarget',AIgm:'aiamtarget',AIem:'aiemtarget',AIe2:'aiemtarget',
  AIim:'aiimtarget',AItm:'aiimtarget',AIlm:'ailmtarget',AIxm:'ailmtarget',
  AIsm:'aismtarget',AInm:'aismtarget',AIgo:'resourceeffecttarget',AIlu:'resourceeffecttarget',
  AIrl:'healingsalvetarget',AIpl:'aimatarget',AIsl:'healtarget',AIg2:'ritualdaggertarget',
  AIsa:'speedtarget',AIda:'aidacaster',AItb:'aitbtarget',AIv1:'aivitarget',
  AIvl:'divineshieldtarget',AIvg:'divineshieldtarget',AIvu:'divineshieldtarget',
  AIdv:'divineshieldtarget',AIxs:'antimagicshell',Aret:'tomeofretrainingcaster',
  AImt:'massteleporttarget',AItp:'massteleporttarget',ANpr:'massteleporttarget',
  ANsa:'staff_sanctuary_target',AIrc:'reincarnationtarget',Ambt:'healtarget',
}
export const revivals={wc_orc:'reviveorc',wc_human:'revivehuman',wc_nightelf:'revivenightelf',wc_undead:'reviveundead'}
export const orbArt={
  fire:['fireballmissile','aifbspecialart'],frost:['lichmissile','aiobspecialart'],
  lightning:['farseermissile','ailbspecialart'],corruption:['orbcorruptionmissile','orbcorruptionspecialart'],
  venom:['orbvenommissile','orbvenomspecialart'],
}
const construction=['ubirth','necropolisbirth','hallsofthedeadbirth','blackcitadelbirth']
export function extraArt(keys,id){
  if(eventArt[id])keys.add(eventArt[id])
  if(id==='Arev')for(const key of Object.values(revivals))keys.add(key)
  if(id==='@orbs')for(const pair of Object.values(orbArt))for(const key of pair)keys.add(key)
  if(id==='Aply')keys.add('polymorphfallingsheepart')
  if(id==='wc3_emow'){
    keys.add('moonwelltarget')
    keys.add('moonwellcasterart')
    keys.add('healtarget')
  }
  if(id==='wc3_egol'||id==='wc3_ewsp')keys.add('entanglewisp')
  if(id==='wc3_ewsp'||id==='wc3_etol')keys.add('nebirth')
  if(id==='wc3_uaco'||id==='wc3_unpl')for(const key of construction)keys.add(key)
}
