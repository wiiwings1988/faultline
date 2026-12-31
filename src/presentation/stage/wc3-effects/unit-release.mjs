// PLACEHOLDER_WC3. Keys refer to the local AbilitySkin / buff data.
// Flight, cast and successful application are separate events.
import {Vector3} from 'three'

export const unitTrail={
  ACtb:'rockboltmissile',Aens:'ensnaremissile',ACen:'ensnaremissile',Aweb:'webmissile',
  Afak:'annihilationmissile',Acor:'chimaeraacidmissile',Alit:'chimaeralightningmissile',
  Afra:'zigguratfrostmissile',Afr2:'zigguratfrostmissile',Afrz:'freezingbreathmissile',
  Aroc:'rocketmissile',Abof:'demolisherfiremissile',
}
export const unitContact={
  Aspo:'poisonstingtarget',ACvs:'poisonstingtarget',Aven:'poisonstingtarget',Aliq:'liquidfire',
  Apxf:'phoenix_missile_mini',ANpi:'immolationdamage',Apig:'immolationreddamage',
  ANbh:'thunderclaptarget',ACbh:'thunderclaptarget',Aoar:'anrmtarget',Asta:'thunderclaptarget',ACtb:'thunderclaptarget',Awrs:'thunderclaptarget',
  ACtc:'stasistotemtarget',Aasl:'tornado_target',Atsp:'tornadoelementalsmall',
  Aroa:'roartarget',Ara2:'roartarget',Aspl:'spiritlinktarget',ACrf:'flamestrikedamagetarget',
  Arpl:'healtarget',Arpm:'spirittouchtarget',Advm:'dispelmagictarget',Adtn:'dispelmagictarget',
  Adis:'dispelmagictarget',Adsm:'dispelmagictarget',Adcn:'disenchantspecialart',
  Afrc:'frostdamage',Afra:'frostdamage',Afr2:'frostdamage',Alsh:'lightningshieldbuff',ACls:'lightningshieldbuff',
  Aflk:'flaktarget',Afsh:'flyingmachineimpact',Ahsb:'sunderingblades',Aap1:'plaguecloudtarget',
  Aap2:'plaguecloudtarget',Abof:'flamestrikedamagetarget',
}
const direct={
  Ahea:'healtarget',Anh1:'healtarget',Anh2:'healtarget',Ainf:'innerfiretarget',ACif:'innerfiretarget',
  Afa2:'faeriefiretarget',Afae:'faeriefiretarget',Acrs:'cursetarget',Acri:'crippletarget',ACcr:'crippletarget',
  Aam2:'antimagicshell',Arej:'rejuvenationtarget',Aivs:'invisibilitytarget',Apsh:'faeriedragon_invis',
  Aadm:'dispelmagictarget',ACdm:'dispelmagictarget',ACd2:'dispelmagictarget',Adis:'dispelmagictarget',
  Adsm:'dispelmagictarget',Adcn:'disenchantspecialart',Apg2:'purgebufftarget',ACpu:'purgebufftarget',
  Acmg:'controlmagictarget',Adev:'devoureffectart',Aeat:'eattreesprite',Alsh:'lightningshieldtarget',ACls:'lightningshieldtarget',
  Afbt:'arcanetowerattack',Afbk:'spellbreakerattack',Aspo:'poisonstingtarget',Aven:'poisonstingtarget',
  ACvs:'poisonstingtarget',Aliq:'liquidfire',Afrz:'freezingbreathtargetart',Aawa:'awaken',
}
const caster={
  ANta:'tauntcaster',Atau:'tauntcaster',Aroa:'roarcaster',Ara2:'roarcaster',
  Acpf:'spiritwalkerchange',Adef:'defendcaster',Aast:'ancestralspiritcaster',Adtn:'wispexplode',
}
const hands=new Vector3(),end=new Vector3(),floor=new Vector3()
export function drawUnitSpell(art,s,t,origin) {
  const {id,start,p,life,seed,radius}=s
  const draw=(key,at=p,scale=1,duration=life)=>{
    if(!art.has(key))return false
    const casterOwned=key.endsWith('caster') || key.endsWith('casteroverhead') ||
      key==='spiritwalkerchange'||key==='eattreesprite'||key==='manaflarebase'
    const owner=casterOwned?s.source:s.target??s.track
    art.render(key,art.anchor(id,key,owner,at),null,t,duration,scale,seed)
    return true
  }
  if(direct[id])return draw(direct[id])
  if(caster[id])return draw(caster[id],id==='Adtn'?p:origin)
  const dest=s.center??end.copy(p).setY(p.y+16)
  switch(id){
    case 'Awrs':return draw('warstompcaster',origin,radius/66.8)
    case 'ACtc':return draw('thunderclapcaster',origin,radius/68.3)
    case 'ACrf':return art.shower(s,t,'rainoffiretarget')
    case 'Arai':case 'Avng':return art.has(id==='Arai'?'raiseskeleton':'feralspiritdone')
    case 'Acyc':case 'ACcy':{
      const drawn=art.models.render('wcfx_sAcyc',p,null,t,life)
      art.particles.render('cyclonetarget',p,null,t,life,1,seed)
      return drawn
    }
    case 'Aply': {
      const fall=art.models.render('wcfx_sAply',p,null,t,1.1)
      if(!art.pkb?.render('polymorphfallingsheepart',p,null,t,1.1,1,seed))draw('polymorphtarget',p,1,.9)
      return draw('polymorphdoneground',p,1,1.25)||fall
    }
    case 'ACsw':case 'Aslo':
      draw('slowcaster',origin,1,.9)
      return draw('slowtarget')
    case 'Ablo':case 'ACbb':case 'Afzy':
      draw('bloodlustspecial',dest)
      return draw('bloodlusttarget',dest)
    case 'Absk': {
      const host=art.actors.get(s.target??s.source)
      const angle=host?.e?.angle??0
      const reach=Math.max(6,(host?.body?.bounds?.radius??14)*.68)
      let drawn=false
      for(const sign of [-1,1]){
        hands.copy(dest)
        hands.x-=sign*Math.sin(angle)*reach
        hands.z+=sign*Math.cos(angle)*reach
        drawn=draw(sign<0?'headhunterweaponsleft':'headhunterweaponsright',hands)||drawn
      }
      return drawn
    }
    case 'Amls':{
      const socket=art.anchor(id,'aerialshacklestarget',s.target,dest)
      const model=art.models.render('wcfx_sAmls',socket,null,t,life)
      art.particles.render('aerialshacklestarget',socket,null,t,life,1,seed)
      return art.beams.beam('LEAS',start,dest,t,life,seed)||model
    }
    case 'Aspl':
      draw('spiritlinkzaptarget',start)
      draw('spiritlinkzaptarget',dest)
      return art.beams.beam('SPLK',start,dest,t,Math.min(.52,life),seed)
    case 'Amfl':
      if(s.phase!=='hit')return draw('manaflarebase',p)
      draw('manaflaretarget',dest)
      draw('manaflareboltimpact',dest)
      if(art.has('manaflaremissile'))art.arc('manaflaremissile',start,dest,t,.15,seed,0)
      return art.beams.beam('MFPB',start,dest,t,life,seed)
    case 'Aps2':
      draw('possessioncaster',start)
      if(art.has('possessionmissile'))art.arc('possessionmissile',start,dest,t,Math.min(.6,life),seed,10)
      return draw('possessiontarget',dest)
    case 'Advm':case 'Aabs':case 'Asps':{
      const key=id==='Aabs'?'absorbmanabirthmissile':id==='Asps'?'spellstealmissile':'devourmagicbirthmissile'
      if(id==='Asps')draw('spellstealtarget',p,1,.85)
      if(id==='Advm')return art.has(key)||art.has('dispelmagictarget') // one return per consumed buff carrier
      if(!art.has(key) && !art.particles.has('flight-'+key))return false
      const speed=id==='Asps'?375:562.5
      art.arc(key,dest,start,t,Math.min(life,dest.distanceTo(start)/speed),seed,10)
      return true
    }
    case 'Arpl':case 'Arpm':{
      const key=id==='Arpl'?'replenishhealthcaster':'replenishmanacaster'
      draw(key+'overhead',floor.copy(origin).setY(origin.y+45))
      return draw(key,origin)
    }
    case 'Aclf':return draw('cloudoffog',p,radius/112.5)
    case 'Afla':draw('flarecaster',origin,1,1);return draw('flaretarget')
    case 'Andt':return draw('andt')
    case 'AHta':draw('crystalballcaster',origin,1,1);return draw('andt')
    case 'Aesn':return draw('owl',floor.copy(p).setY(p.y+47))
    default:return false
  }
}
