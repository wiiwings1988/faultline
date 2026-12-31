// Explicit visual vocabulary for active abilities. Passive bonuses stay off
// screen until the rules publish an actual proc. No simulation imports here.
export const palette = {
  sun: [0xffaa32,0xfff4bd,0xa84413], ice: [0x4ad9ff,0xe0ffff,0x295cce],
  tide: [0x199cff,0xabffff,0x254fbe], sky: [0x947aff,0xf6efff,0x4839b6],
  storm: [0x51a0ff,0xf4ffff,0x3833cc], ember: [0xff4f1a,0xffde77,0xb41307],
  blood: [0xef1846,0xffac78,0x8a0627], earth:[0xed832e,0xffdda2,0x642819],
  plague: [0x78f635,0xe5ffa4,0x265715], soul: [0x18dfac,0xd2ffed,0x087959],
  decay: [0xca4fff,0xfde0ff,0x5b1691], night: [0x8874ff,0xc5e3ff,0x562ba6],
  grove: [0x60e453,0xe7ff9c,0x206826], moon:[0x3ffff2,0xfcffff,0x376bbd],
  iron:[0xffb352,0xfff6de,0xaa4a19], net:[0xdabc7e,0xfff7d1,0x795022],
  silk:[0xb8d2cc,0xf5fffc,0x4a5e5b], chaos:[0xd938ff,0xffd6ff,0x2a0838],
}

export const ORB_TONES = {
  fire: 'ember',
  frost: 'ice',
  lightning: 'storm',
  venom: 'grove',
  corruption: 'decay',
  darkness: 'night',
}
const plans = new Map()
function group(shape,tone,ids,mode='flash') {
  for (const id of ids.split(' ')) plans.set(id,{shape,tone,mode})
}

// Human
group('shower','ice','AHbz','field')
group('fire','ember','AHfs','field')
group('holy','sun','AHhb Ahea')
group('raise','sun','AHre')
group('shell','sun','AHds AHav Adef Ainf ACif','follow')
group('hammer','storm','AHtb')
group('shock','storm','AHtc ACtc')
group('gate','ice','AHmt')
group('drain','tide','AHdr','tether')
group('veil','soul','AHbn','follow')
group('summon','tide','AHwe')
group('summon','ember','AHpx')
group('hex','ice','Aply Aslo ACsw','follow')
group('veil','sky','Aivs','follow')
group('dispel','sun','Adis Asps Acmg')
group('cloud','ice','Aclf','field')
group('net','sun','Amls','tether')
group('flare','sun','Afla AHta Andt')
group('bomb','ember','Agyb')
group('rockets','iron','Aroc')
group('warcry','sun','Amil Amic')
// Orc
group('wind','storm','AOwk ANwk','follow')
group('echo','storm','AOmi')
group('blades','blood','AOww','aura')
group('flare','storm','AOfs')
group('summon','soul','AOsf')
group('arc','storm','AOcl ANfl')
group('quake','earth','AOeq','field')
group('arc','grove','AOhw')
group('hex','grove','AOhx','follow')
group('ward','ember','AOsw')
group('ward','sun','AOvd','aura')
group('wave','earth','AOsh')
group('shock','earth','AOws Awrs')
group('ward','grove','Ahwd')
group('ward','storm','Asta Aeye')
group('net','net','Aens ACen','follow')
group('rage','blood','Ablo Absk ACbb Afzy','follow')
group('electric','storm','Alsh ACls','follow')
group('dispel','storm','Apg2 ACpu Adcn ACdm ACd2')
group('link','soul','Aspl')
group('raise','soul','Aast AOre AIrc')
group('echo','soul','Acpf')
group('sacrifice','blood','Adev')
group('burst','ember','Auco Asds')
// Undead
group('spikes','earth','AUim')
group('raise','plague','AUcb Arai AUan')
group('swarm','plague','AUls','aura')
group('coil','plague','AUdc')
group('sacrifice','plague','AUdp AUdr Amel Amed')
group('sleep','night','AUsl','follow')
group('bats','decay','AUcs')
group('meteor','plague','AUin')
group('frost','ice','AUfn')
group('shell','ice','AUfu','follow')
group('decay','decay','AUdd Ablp','field')
group('dispel','decay','Advm Adsm')
group('bolt','decay','Afak ANba')
group('drain','decay','Aabs Aps2 ANdr','tether')
group('sacrifice','soul','Auns Asac Alam')
group('shell','plague','Aam2','follow')
group('curse','decay','Acrs Acri ACcr','follow')
group('net','ice','Aweb','follow')
group('echo','decay','Abur Astn Aave Abu2 Abu3')
group('sacrifice','blood','Acan Acn2','aura')
group('rage','blood','Auhf','follow')
group('renew','soul','Arpl')
group('renew','tide','Arpm')
// Night elf
group('arc','night','AEmb')
group('fire','grove','AEim','aura')
group('echo','plague','AEme')
group('roots','grove','AEer','follow')
group('summon','grove','AEfn')
group('renew','grove','AEtq','aura')
group('bolt','ember','AHfa')
group('flare','moon','AEst Aesn')
group('shower','moon','AEsf','aura')
group('gate','night','AEbl ANbl')
group('fan','moon','AEfk')
group('bolt','plague','AEsh')
group('summon','night','AEsv Avng')
group('curse','night','Afae Afa2','follow')
group('warcry','earth','Ara2 Aroa Atau ANta')
group('roots','grove','Aeat Agra')
group('roots','grove','Aro1 Aro2 Aent','follow')
group('echo','grove','Abrf Arav Aco2 Aco3 Adec')
group('dispel','moon','Aadm Adtn')
group('renew','grove','Arej','follow')
group('tornado','ice','Acyc ACcy','follow')
group('veil','moon','Apsh Ashm','follow')
group('electric','night','Amfl','aura')
group('holy','moon','Ambt')
// Tavern and neutral
group('renew','soul','ANhs','field')
group('bolt','plague','ANab')
group('rage','ember','ANcr ANrg','follow')
group('burst','sun','ANtm')
group('curse','night','ANsi ANdh ANht')
group('link','decay','ANch')
group('summon','earth','ANsg ANsq ANsw')
group('stampede','earth','ANst','field')
group('bolt','ember','ANia ANso ANdo')
group('summon','ember','ANlm ANef')
group('volcano','ember','ANvc','field')
group('bolt','ice','ANfa')
group('shell','tide','ANms','follow')
group('tornado','storm','ANto','field')
group('breath','ember','ANbf')
group('shower','ember','ANrf ACrf','field')
group('summon','iron','ANsy')
group('barrage','iron','ANcs')
group('hammer','earth','ACtb')
group('holy','grove','Anh1 Anh2')
// Campaign heroes in Warcraft matches. Only a target-bound status follows
// the actor. Area warnings and attack directions remain at the cast point.
function campaign(shape,tone,id,mode='flash',life=.64,warning=false) {
  plans.set('scx_'+id,{shape,tone,mode,life,warning,sc:true})
}
campaign('penetrator','iron','marshal_q','flash',.36)
campaign('timeRift','tide','marshal_w','field',4)
campaign('radar','iron','marshal_e')
campaign('hyperion','ice','marshal_r','field',2,true)
campaign('frag','iron','bastion_q','field',.45)
campaign('overdrive','ember','bastion_w','aura',5)
campaign('lead','iron','bastion_e','flash',.23)
campaign('odin','iron','bastion_r','flash',1.05)
campaign('salvo','ember','bastion_oq','field',2.4,true)
campaign('snipe','blood','shade_q','flash',.34)
campaign('dominate','sky','shade_w','follow',5)
campaign('cloak','ice','shade_e')
campaign('nuclear','blood','shade_r','field',4,true)
campaign('muster','iron','cinder_q')
campaign('artillery','iron','cinder_w','field',2,true)
campaign('broadcast','iron','cinder_e')
campaign('emitter','blood','cinder_r','follow',18)
campaign('leap','decay','thorn_q','flash',.35)
campaign('grip','chaos','thorn_w','field',1.5)
campaign('fury','blood','thorn_e','flash',.35)
campaign('apocalypse','chaos','thorn_r','field',1.5,true)
campaign('hatch','earth','matron_q')
campaign('transfusion','blood','matron_w')
campaign('tumour','decay','matron_e')
campaign('tunnel','grove','matron_r','field',3,true)
campaign('symbiote','plague','mind_q','follow',8)
campaign('nest','plague','mind_w')
campaign('biomass','grove','mind_e')
campaign('evolve','plague','mind_r','flash',1.1)
campaign('tongue','blood','ram_q','flash',.35)
campaign('restore','soul','ram_w','aura',4)
campaign('cliff','earth','ram_e')
campaign('brood','plague','ram_r')
campaign('dash','sun','vow_q','flash',.35)
campaign('wind','moon','vow_w','flash',.9)
campaign('will','ice','vow_e')
campaign('resurge','sun','vow_r','aura',2)
campaign('blink','night','flicker_q','flash',.42)
campaign('sever','soul','flicker_w','flash',.39)
campaign('cloak','soul','flicker_e')
campaign('prison','night','flicker_r','field',6)
campaign('storm','storm','oracle_q','field',3)
campaign('mirage','sky','oracle_w')
campaign('feedback','decay','oracle_e')
campaign('carrier','sky','oracle_r','field',2.5,true)
campaign('charge','moon','weaver_q','flash',.35)
campaign('whirl','moon','weaver_w','aura',3)
campaign('capacitor','ice','weaver_e')
campaign('dragoon','ice','weaver_r','flash',1)
campaign('phaseGun','moon','weaver_dq','flash',.42)
campaign('scatter','sky','weaver_dw')

// Original Crosscraft skill ids remain valid for previously recorded events.
group('bolt','iron','burst shockRound')
group('rail','sun','railShot')
group('warcry','iron','rally')
group('renew','soul','fieldKit','follow')
group('barrage','iron','barrage','field')
group('shell','iron','bunkerShield','aura')
group('shock','iron','seismic')
group('veil','tide','shroud','follow')
group('flare','tide','recon')
group('shock','tide','blackout')
group('fire','ember','fireline flashover','field')
group('dispel','ember','cleanBurn')
group('wave','blood','charge')
group('shell','blood','carapace','follow')
group('quake','earth','stampede')
group('bolt','plague','acid pin')
group('shower','plague','quills','field')
group('holy','plague','mend')
group('summon','plague','nest')
group('raise','blood','hatchWave')
group('cloud','plague','spores')
group('drain','blood','leech')
group('flare','plague','scoutSpore')
group('link','plague','hiveMind')
group('wave','sun','lunge')
group('shell','sun','oath','aura')
group('blades','sun','sunblade','aura')
group('gate','moon','phaseStep recall')
group('arc','moon','phaseLance arc')
group('shell','moon','overcharge prism','follow')
group('decay','night','collapse')
group('dispel','moon','nullWave')
group('shower','night','tempest','field')
group('echo','moon','mirrorHost')

const heavyMelee = new Set([
  'ogru','otau','uabo','Otch','orai','hkni','Hmkg','Hpal','Ucrl','emtg',
  'Nplh','Nbst','Nrob','Ntin','ngir','nogm','nogr','ngst','nggr','ngrk','ninf','npn3','ntrg',
])
const clawMelee = new Set([
  'ugho','Udre','edcm','edoc','etol','etoa','etoe','eaoe','eaom','eaow','eden','etrp',
  'ucs1','ucs2','ucs3','osw1','osw2','osw3','ugar','ehip','efon','ngz1','ngz2','ngz3',
])
// Seven four-faction melee heroes (+2 tavern melee heroes) whose conditional
// slot 2 anti-air orb weapon has missileSpeed === 0 (instant settlement).
const zeroSpeedOrbHeroes = new Set(['Hmkg','Hpal','Obla','Otch','Ucrl','Udea','Udre','Nbst','Nplh'])
const movingOrbMeleeHeroes = new Set(['Edem','Ewar','Npbm','Ntin','Nrob'])
const rangedHeroes = new Set(['Hamg','Hblm','Ofar','Oshd','Ulic','Ekee','Emoo','Edmm','Nbrn','Nfir','Nngs'])
const heroDefaultTone = {
  Hamg:'ember', Hblm:'sun', Hmkg:'storm', Hpal:'sun',
  Obla:'blood', Ofar:'storm', Oshd:'sun', Otch:'earth',
  Ucrl:'earth', Udea:'soul', Udre:'blood', Ulic:'ice',
  Edem:'moon', Edmm:'chaos', Ekee:'grove', Emoo:'moon', Ewar:'night',
  Nalc:'plague', Nbrn:'night', Nbst:'earth', Nfir:'ember', Nngs:'tide',
  Npbm:'earth', Nplh:'ember', Nrob:'iron', Ntin:'iron',
}
const spearUnits = new Set(['ohun','otbk','otrb','owyv','edry','nqb1','nqb2','nqb3'])
const axeUnits = new Set(['okod','nftr','nftb','nftt','nftk'])
const waterUnits = new Set(['hwat','hwt2','hwt3'])
const boltTones = {
  hmpr:'sun', hsor:'sky', hatw:'sky', hdhw:'sun',
  odoc:'decay', osp1:'ember', osp2:'ember', osp3:'ember', osp4:'ember', ospw:'soul',
  unec:'blood', ubsp:'decay', uskm:'ember', ugar:'earth', uzg1:'soul',
  Ekee:'grove', edot:'storm', edtm:'storm', efdr:'moon',
}

function meleeTone(k, st, slot, orbTone) {
  if (orbTone) return orbTone
  if (k === 'Edem' || k === 'ehip') return 'moon'
  if (k === 'emtg') return slot === 2 ? 'grove' : 'earth'
  if (k === 'Hpal') return 'sun'
  if (k === 'Hmkg') return 'storm'
  if (k === 'Obla' || k === 'Udre') return 'blood'
  if (k === 'Ewar' || k === 'ugar' || k === 'osw3') return 'night'
  if (k === 'uabo') return 'plague'
  if (k === 'uaco') return 'decay'
  if (k === 'ninf' || k === 'npn1') return 'ember'
  if (k === 'Otch' || k === 'otau' || k === 'Ucrl' || k === 'Npbm' ||
      k === 'ngst' || k === 'nggr' || k === 'ngrk' || k === 'npn3') return 'earth'
  if (k === 'Udea' || k === 'ugho' || k === 'uske' || k?.startsWith('ucs') ||
      k?.startsWith('ndr') || st === 'wc_slash_soul') return 'soul'
  if (clawMelee.has(k) && (k?.startsWith('e') || k?.startsWith('ngz'))) return 'grove'
  return 'iron'
}

export const spellStyle = id => plans.get(id)
export function weaponStyle(f) {
  const k = f.sourceKind?.slice(4), st = f.style, slot = f.weaponSlot
  const orbTone = f.orb ? ORB_TONES[f.orb] : undefined

  if (st === 'wc_bounce') return {shape:'bounce',tone:orbTone ?? 'moon'}
  if (st === 'wc_pierce') return {shape:'pierce',tone:orbTone ?? 'storm'}
  if (st === 'wc_acid' || (k === 'echm' && (slot === 1 || st === 'wc_lob'))) return {shape:'acid',tone:'plague'}
  if (st === 'wc_bomb' || (k === 'hgyr' && (slot === 2 || (!f.targetAir && f.travelSeconds > 0)))) {
    return {shape:'bomb',tone:'ember'}
  }
  if (st === 'wc_locust' || k === 'uloc') return {shape:'locust',tone:'plague'}

  const ancientMelee = (k === 'etrp' || k === 'ngst' || k === 'nggr') && slot === 1
  // A tree club is a normal weapon even though its 93.75 reach and siege
  // damage class qualify for the generic siege event's wc_lob style.
  if (k === 'emtg' || ancientMelee || st === 'melee' || st === 'wc_slash' || st === 'wc_slash_soul') {
    const tone = meleeTone(k, st, slot, orbTone)
    if (k === 'Edem') return {shape:'twin',tone}
    if (heavyMelee.has(k)) return {shape:'cleave',tone}
    if (clawMelee.has(k)) return {shape:'claw',tone}
    return {shape:'slash',tone}
  }

  // Hero conditional anti-air / orb slots. Zero-speed hero slots render at t=0
  // without inventing visual travel time after simulation damage has settled.
  if (st === 'wc_orb_ray' || zeroSpeedOrbHeroes.has(k)) {
    return {shape:'orb_ray',tone:orbTone ?? heroDefaultTone[k] ?? 'storm'}
  }
  if (st === 'wc_orb' || movingOrbMeleeHeroes.has(k) ||
      (k === 'Nalc' && orbTone) || (rangedHeroes.has(k) && slot === 2 && orbTone)) {
    return {shape:'orb',tone:orbTone ?? heroDefaultTone[k] ?? 'sky'}
  }

  if (st === 'wc_rocket' || ((k === 'hrtt' || k === 'hmtt') && (slot === 2 || f.targetAir))) {
    return {shape:'flame',tone:'iron'}
  }
  if (st === 'wc_cannon' || ((k === 'hrtt' || k === 'hmtt') && !f.travelSeconds)) {
    return {shape:'cannon',tone:'ember'}
  }
  if (st === 'gauss' || st === 'wc_bullet' || k === 'hrif' || k === 'hgyr') return {shape:'bullet',tone:'iron'}

  if (st === 'wc_flask' || k === 'otbr' || k === 'Nalc') {
    return {shape:'flask',tone:k === 'Nalc' ? (orbTone ?? 'plague') : 'ember'}
  }
  if (st === 'wc_axe' || axeUnits.has(k)) return {shape:'axe',tone:'iron'}
  if (st === 'wc_spear' || spearUnits.has(k)) {
    return {shape:'spear',tone:(k === 'owyv' || k === 'edry') ? 'grove' : 'earth'}
  }
  if (st === 'wc_web' || k === 'ucry') return {shape:'web',tone:'silk'}
  if (st === 'wc_water' || waterUnits.has(k)) return {shape:'water',tone:'tide'}
  if (st === 'wc_shriek' || k === 'uban') return {shape:'shriek',tone:'soul'}
  if (st === 'wc_chaos' || k === 'Edmm' || k === 'nba2') return {shape:'chaos',tone:orbTone ?? 'chaos'}

  if (st === 'wc_glaive' || st === 'wc_glaive_lob' ||
      k === 'esen' || k === 'ebal' || k === 'hspt' || k === 'Oshd' || k === 'even' || k === 'espv') {
    const tone = (k === 'hspt' || k === 'Oshd') ? (orbTone ?? 'sun')
      : (k === 'even' || k === 'espv') ? 'night' : 'moon'
    return {shape:'glaive',tone}
  }
  if (st === 'wc_frost' || k === 'ufro' || k === 'uzg2' || k === 'unp1' || k === 'unp2' || k === 'Ulic') {
    return {shape:'frost',tone:orbTone ?? 'ice'}
  }
  if (st === 'wc_arc' || k === 'echm' || k === 'Ofar' || k === 'oshm' || k === 'hgry' ||
      k === 'npn2' || k === 'nwzg' || k === 'ngnw' || k === 'uobs' || k === 'nwe2' || k === 'nwe3') {
    return {shape:'arc',tone:orbTone ?? 'storm'}
  }
  if (st === 'wc_plague_lob' || st === 'wc_plague_stone' || k === 'umtw') return {shape:'stone',tone:'plague'}
  if (st === 'wc_grove_stone' || k === 'etrp' || k === 'ngst' || k === 'nggr') {
    return {shape:'stone',tone:(k === 'ngst' || k === 'nggr') ? 'earth' : 'grove'}
  }
  if (st === 'wc_lob' || st === 'wc_artillery' || k === 'hmtm' || k === 'hctw' || k === 'ocat') {
    return {shape:'stone',tone:'ember'}
  }
  if (st === 'wc_flame' || k === 'hphx' || k === 'Hamg' || k === 'Hblm' ||
      k === 'Nfir' || k === 'nrdk' || k === 'nkog' || k === 'nfsh' || k === 'nfsp' || k?.startsWith('nlv')) {
    return {shape:'flame',tone:orbTone ?? (k === 'Hblm' ? 'sun' : 'ember')}
  }
  if (st === 'wc_arrow_grove') return {shape:'arrow',tone:'grove'}
  if (st === 'wc_arrow_moon' || k === 'earc' || k === 'ehpr') return {shape:'arrow',tone:'moon'}
  if (k === 'Emoo') return {shape:'arrow',tone:orbTone ?? 'moon'}
  if (k === 'Nbrn') return {shape:'arrow',tone:orbTone ?? 'night'}
  if (k === 'Nngs') return {shape:'arrow',tone:orbTone ?? 'tide'}
  if (k === 'owtw') return {shape:'arrow',tone:'earth'}
  if (k === 'hgtw' || k === 'ngna') return {shape:'arrow',tone:'iron'}

  if (k && Object.hasOwn(boltTones, k)) return {shape:'bolt',tone:orbTone ?? boltTones[k]}
  if (st === 'wc_blight') return {shape:'blight',tone:'plague'}
  if (st === 'wc_arrow') return {shape:'arrow',tone:'iron'}
  if (st === 'wc_bolt_decay') return {shape:'bolt',tone:'decay'}
  if (st === 'wc_bolt_ember') return {shape:'bolt',tone:'ember'}
  return {shape:'bolt',tone:orbTone ?? 'sky'}
}
