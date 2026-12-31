import test from 'node:test'
import assert from 'node:assert/strict'
import {D,wcWaveHalfWidth} from '../src/domain/shared.ts'
import {talent} from '../src/domain/crosscraft/abilities.ts'
import {waveTargets} from '../src/domain/crosscraft/hero-targets.ts'
import {ImpaleWaves} from '../src/domain/crosscraft/impale.ts'
import {WC3_ABILITIES,WC3_DEPENDENCIES,WC3_ROSTERS} from '../src/units/wc3-catalog.ts'
import {castPreview,castSkillId} from '../src/presentation/models/wc3/cast-preview.ts'
import {castSurface} from '../src/presentation/stage/wc3-cast-guide.mjs'

const frame={rules:'warcraft',map:'training',viewerTeam:0}
const unit=(kind,team=0)=>({kind,team,id:team+1,x:400,y:300,hp:55,maxHp:80})
const ground={x:500,y:300}
const skill=(id,level=1)=>({...talent(id,level),id:'hero:cast:'+id,level})

test('every rank of all 64 altar spells has a preview policy, including non-targeted actions',()=>{
  const types={point:0,unit:0,self:0,passive:0}
  const areas=new Set(['AHbz','AHfs','AEfn','AOfs','AOeq','AUcb','AUin','AUdd'])
  const centred=new Set(['AHtc','AHre','AEim','AEfk','AEtq','AEsf','AOws','AOww','AOvd','AUls','AUan'])
  const auras=new Set(['AHab','AHad','AEah','AEar','AOae','AUau','AUav'])
  for (const {heroes} of Object.values(WC3_ROSTERS)) for (const kind of heroes) {
    const hero=unit(kind)
    for (const id of WC3_DEPENDENCIES[kind].heroAbilities) {
      const aim=talent(id).aim
      types[['point','self','passive'].includes(aim) ? aim : 'unit']++
      for (const row of WC3_ABILITIES[id].levelStats) {
        const action=skill(id,row.level)
        const preview=castPreview(hero,action,frame,ground)
        assert.ok(preview,id)
        if (aim==='point') {
          assert.equal(preview.reach,id==='AOfs'?0:action.range,id)
          assert.equal(Boolean(preview.wave),['AOsh','AUim','AUcs'].includes(id),id)
          assert.equal(Boolean(preview.circle),areas.has(id),id)
          if (areas.has(id)) {
            assert.equal(preview.circle.center,ground,id)
            assert.equal(preview.circle.radius,action.radius,id)
          }
        } else if (aim==='self' || aim==='passive') {
          const hover=castPreview(hero,{...action,id:'hero:learn:'+id},frame,null,undefined,true)
          assert.equal(hover.reach,0,id)
          assert.equal(Boolean(hover.circle),centred.has(id) || auras.has(id),id)
          if (hover.circle) {
            assert.equal(hover.circle.center,hero,id)
            assert.equal(hover.circle.radius,auras.has(id) ? 337.5 : action.radius,id)
          }
        } else {
          assert.equal(preview.reach,id==='AHmt'?0:action.range,id)
          assert.equal(Boolean(preview.circle),id==='AHmt',id)
        }
      }
    }
  }
  assert.deepEqual(types,{point:13,unit:18,self:21,passive:12})
})

test('directional meshes share projected length and near/far widths with actual hit selection',()=>{
  for (const [kind,id,length,near,far] of [
    ['wc3_Otch','AOsh',300,46.875,46.875],
    ['wc3_Ucrl','AUim',225,46.875,46.875],
    ['wc3_Udre','AUcs',300,37.5,112.5],
  ]) {
    const caster=unit(kind), action=skill(id)
    const {wave,reach}=castPreview(caster,action,frame,ground)
    assert.equal(reach,262.5)
    assert.deepEqual(wave,{dx:1,dy:0,reach:length,near,far})
    assert.equal(castPreview(caster,action,frame,caster).wave,undefined)
    const {geometry,fit}=castSurface('rectangle',[20,20,1004,1004],1024,1024)
    fit(caster,length,wave,()=>13,1)
    const positions=geometry.attributes.position
    for (let i=0;i<positions.count;i++) {
      const along=positions.getX(i)-caster.x
      assert.ok(along>=0 && along<=length)
      assert.ok(Math.abs(positions.getZ(i)-caster.y)<=wcWaveHalfWidth(wave,along)+.0001)
      assert.ok(Math.abs(positions.getY(i)-14.1)<.001)
    }
    assert.equal(positions.getX(0),caster.x+length)
    assert.equal(positions.getZ(0),caster.y-far)
    assert.equal(positions.getZ(positions.count-1),caster.y+near)
    geometry.dispose()
    const edge=wcWaveHalfWidth(wave,length/2)+D.marine.r
    const inside={...unit('marine',1),x:caster.x+length/2,y:caster.y+edge}
    const outside={...inside,id:3,y:inside.y+.01}
    assert.deepEqual(waveTargets(caster,ground,[inside,outside],action,id),[inside])
  }
})

test('Impale uses a single arrow, a fixed travel distance and half the Area column at every rank',()=>{
  const caster=unit('wc3_Ucrl')
  for(const level of [1,2,3]){
    const action=skill('AUim',level)
    const aim=castPreview(caster,action,frame,ground)
    const far=castPreview(caster,action,frame,{x:caster.x+300,y:caster.y})
    assert.equal(aim.lineOnly,true)
    assert.equal(aim.reach,700*.375)
    assert.equal(aim.wave.reach,600*.375)
    assert.equal(aim.wave.near+aim.wave.far,250*.375)
    assert.equal(action.radius,aim.wave.near)
    assert.deepEqual(far.wave,aim.wave)
    assert.equal(far.approach,true)
    const r=D.marine.r
    const corner={...unit('marine',1),x:caster.x+225+.8*r,y:caster.y+46.875+.8*r}
    assert.deepEqual(waveTargets(caster,ground,[corner],action,'AUim'),[])
  }
})

test('Impale advances for six ticks on the release bearing, hitting each body at most once',()=>{
  const caster=unit('wc3_Ucrl'),aim={...ground},wave=new ImpaleWaves()
  const front={...unit('marine',1),id:11,x:425}
  const back={...unit('marine',1),id:12,x:625}
  const dodged={...unit('marine',1),id:13,x:610}
  const victims=()=>[back,dodged,front]
  const hits=[]
  const impact=(_,u)=>hits.push(u.id)
  wave.launch(caster,aim,skill('AUim'),20)
  caster.y+=200
  aim.y-=200
  wave.step(21,victims,impact)
  assert.deepEqual(hits,[11])
  dodged.y+=95
  front.x=500
  wave.step(25,victims,impact)
  assert.deepEqual(hits,[11])
  wave.step(26,victims,impact)
  assert.deepEqual(hits,[11,12])
  assert.equal(wave.active,false)
})

test('lock, chain search, teleport, channel, tree snapping and toggle use the appropriate centre',()=>{
  const foe={...unit('marine',1),x:600},friend={...unit('marine'),id:7,x:490}
  for (const [kind,id,target,radius,texture] of [
    ['wc3_Ulic','AUfn',foe,75,'area'],['wc3_Ofar','AOcl',foe,187.5,'hover'],['wc3_Oshd','AOhw',friend,187.5,'hover'],
  ]) {
    const action=skill(id), preview=castPreview(unit(kind),action,frame,ground,target)
    assert.equal(preview.reach,action.range+D.marine.r)
    assert.deepEqual(preview.circle,{center:target,radius,texture})
  }
  const mage=unit('wc3_Hamg')
  assert.deepEqual(castPreview(mage,skill('AHmt'),frame,ground,friend).circle,{center:mage,radius:300,texture:'area'})
  const siphon=unit('wc3_Hblm')
  assert.equal(castPreview(siphon,skill('AHdr'),frame,null,undefined,true).reach,225)
  siphon.spell='Channel:AHdr'
  assert.equal(castPreview(siphon,skill('AHdr'),frame,null,undefined,true).reach,300)
  const tree={...friend,team:2,resource:{appearance:'tree'}}
  assert.equal(castPreview(unit('wc3_Ekee'),skill('AEfn',3),frame,ground,tree).circle.center,tree)
  assert.equal(castPreview(unit('wc3_espv'),skill('Avng'),frame,ground).circle.radius,154)
  const demon=unit('wc3_Edmm')
  assert.equal(castPreview(demon,skill('AEim'),frame,null).circle.radius,60)
  demon.heroView={immolation:true}
  assert.equal(castPreview(demon,skill('AEim'),frame,null).circle,undefined)
  assert.equal(castSkillId('hero:auto:AEim'),undefined)
  assert.equal(castPreview({...mage,team:1},skill('AHbz'),frame,ground),undefined)
  assert.equal(castPreview(mage,skill('AHbz'),{...frame,rules:'starcraft'},ground),undefined)
})
