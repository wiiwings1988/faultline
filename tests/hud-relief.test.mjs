import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {dies, headerLayout, instruments} from '../src/presentation/hud/relief/layout.mjs'
import {makeRelief, reliefPieces} from '../src/presentation/hud/relief/geometry.mjs'

const sizes = [[800,600],[1024,768],[1280,720],[1280,800],[1366,768],[1440,900],
  [1536,864],[1600,900],[1728,942],[1920,1080],[2560,1080],[2560,1440],[3440,1440],[3840,2160]]
function near(a,b) {
  assert.ok(Math.abs(a-b)<.00001,`${a} should equal ${b}`)
}
function coverage(pieces,start,end) {
  let cursor=start
  for (const {columns} of pieces.sort((a,b)=>a.columns[0][1]-b.columns[0][1])) {
    near(columns[0][1],cursor)
    cursor=columns.at(-1)[1]
  }
  near(cursor,end)
}
function pitch(points) {
  const [u,x]=points[0], [v,y]=points.at(-1)
  return (y-x)/Math.abs(v-u)
}

for (const race of ['terran','zerg','protoss','wc_human','wc_orc','wc_undead','wc_nightelf']) {
  test(race+' HUD has equal X/Y pitch and continuous spans in all three layouts',()=>{
    const die=dies[race], fit=instruments(race), isWc=race.startsWith('wc_')
    const combatBoxes=[fit.radar,fit.radio,fit.commands,...(fit.inventory?[fit.inventory]:[]),...Object.values(fit.railSlots)]
    for (const box of [fit.radar,fit.radio,fit.commands,...(fit.inventory?[fit.inventory]:[])]) {
      near(box.width/box.height,(box.r-box.l)/(box.b-box.t))
    }
    assert.ok(fit.cutoff-fit.top>=153)
    assert.ok((die.commandGrid[2]-die.commandGrid[0])*die.pitch>=(isWc ? 200 : 251))
    assert.ok((die.commandGrid[3]-die.commandGrid[1])*die.pitch>=153)
    if (isWc) {
      assert.ok(die.inventory && die.inventoryGrid)
      assert.ok(fit.radio.x>=0,'Warcraft portrait must be left-anchored next to radar')
      assert.ok((die.inventoryGrid[2]-die.inventoryGrid[0])*die.pitch>=98)
      assert.ok((die.inventoryGrid[3]-die.inventoryGrid[1])*die.pitch>=153)
      assert.ok((die.inspector[2]-die.inspector[0])*die.pitch>=450)
    } else {
      assert.equal(die.inventory,undefined)
      assert.ok(fit.radio.x<0,'StarCraft portrait must be right-anchored next to commands')
      assert.ok((die.inspector[2]-die.inspector[0])*die.pitch>=560)
    }
    for (const [screenW,screenH] of sizes) {
      const vp={screenW,screenH,...headerLayout(race,screenW)}
      const scale=Math.min(1.35,screenW/1280,screenH/800)
      for (const mode of ['combat','quick','drawer']) {
        const span=screenW/scale-(mode==='drawer'?424:0)
        const parts=reliefPieces(race,vp,span,scale,mode!=='combat')
        for (const {rows,columns,isDeck} of parts) {
          near(pitch(rows),pitch(columns))
          near(pitch(columns),isDeck?scale*die.pitch:vp.gauge)
          if (isDeck) near(rows.at(-1)[1],screenH)
        }
        const deck=parts.filter(p=>p.isDeck)
        const head=parts.filter(p=>!p.isDeck)
        coverage(deck,0,span*scale)
        coverage(head.filter(p=>p.columns[0][1]<vp.port),0,vp.port)
        coverage(head.filter(p=>p.columns[0][1]>=vp.port),screenW-vp.bank,screenW)
        // Locate the actual source windows on the mesh, independent of the CSS offsets.
        for (const box of mode==='combat'?combatBoxes:[fit.radar,...Object.values(fit.railSlots)]) {
          const strip=deck.find(p=>p.columns[0][0]<=box.l && p.columns.at(-1)[0]>=box.r)
          assert.ok(strip,'window crosses a material seam')
          const [source,start]=strip.columns[0]
          near(start+(box.l-source)*die.pitch*scale,(box.x<0?span+box.x:box.x)*scale)
        }
      }
    }
  })
  test(race+' projected mesh uses real elevation and only brood sacs have pulse weights',()=>{
    const assetName=race.startsWith('wc_') ? race : race+'-radar'
    const field=readFileSync(new URL('../assets/hud/20/'+assetName+'.bin',import.meta.url))
    const vp={screenW:1728,screenH:942,...headerLayout(race,1728)}
    const mesh=makeRelief(race,field,vp,1728,1,false)
    try {
      const {position,tissue}=mesh.attributes
      assert.ok(position.array.every(Number.isFinite))
      assert.ok(position.array.some((p,i)=>i%3===2 && p>5))
      assert.equal(tissue.array.some(t=>t>0),race==='zerg')
    } finally { mesh.dispose() }
  })
}
