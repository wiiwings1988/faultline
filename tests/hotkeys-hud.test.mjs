import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {controls} from '../src/application/actions.ts'
import {SC2_TERRAN_KINDS, SC2_UPGRADES, isSc2WorkerKind} from '../src/units/sc2-terran.ts'

// Render only the actual command-card markup into a detached text sink. Icon
// pixels are not used in these assertions. No battle page or canvas is opened.
const {outputFiles}=await build({
  entryPoints:['src/presentation/hud/controls.ts'],platform:'node',format:'esm',bundle:true,write:false,
  loader:{'.png':'empty','.webp':'empty','.svg':'empty'}
})
const {CommandDeck}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))

for(const preset of ['grid','standard']){
  test(preset+' HUD renders the actual binding on every three-race command card',()=>{
    const root={innerHTML:'',querySelector(){return null}}
    const deck=new CommandDeck(root)
    for(const rosterMode of ['custom','sc2']){
      for(const kind of [...SC2_TERRAN_KINDS,'firebat','medic']){
        const e={id:1,kind,team:0,hp:100,x:100,y:100,angle:0,energy:200,cargoCount:1,cargo:8,
          ...(kind==='firebat'?{firebat:{mode:'idle',heat:0}}:{})}
        const other={...e,id:2,burrowed:true,generatingCreep:true,
          ...(kind==='sc2_ghost'?{ghost:{phase:'prone'}}:{}),
          ...(kind.endsWith('_crawler')?{uprooted:true}:{})}
        const selection=[e,other]
        const modes=isSc2WorkerKind(kind)?['','menu:basic','menu:advanced']:['']
        for(const mode of modes)for(const upgrades of [[],Object.keys(SC2_UPGRADES)]){
          const actions=controls(selection,'sc2',rosterMode,mode,selection,upgrades,preset)
          const frame={entities:selection,upgrades,rosterMode,money:5000,gas:5000,cap:200,pop:3}
          deck.render({scenario:'sc2',frame,actions,selection,mode,hotkeyPreset:preset,skinMode:'custom'},'')
          const displayed=new Map([...root.innerHTML.matchAll(/<button data-action="([^"]+)"[^>]*>.*?<kbd>([^<]+)<\/kbd>.*?<\/button>/gs)]
            .map(([,id,key])=>[id,key]))
          for(const a of actions){
            assert.equal(displayed.get(a.id),a.key.replace('Shift+','⇧'),rosterMode+' '+kind+' '+a.id)
          }
        }
      }
    }
  })
}
