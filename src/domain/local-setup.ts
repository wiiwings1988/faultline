import { detAtan2, detCos, detSin } from '../units/det-math.ts'
import { D, stormRegion, type Kind, type Pos, type ReliefMapId, type Scenario, type TerrainRegion } from './shared.ts'
import { clearOf, distance, type Disk } from './path.ts'
import type { World } from './world.ts'
import type { Economy } from './economy.ts'

const offset=(p:Pos,a:number,r:number)=>({x:p.x+detCos(a)*r,y:p.y+detSin(a)*r})
const facing=(a:Pos,b:Pos)=>detAtan2(b.y-a.y,b.x-a.x)

// Flood from the unloading ring, after the actual mines, rocks and buildings
// have been registered. A nearby shelf across a cliff is not part of the base.
function apron(world:World,region:TerrainRegion,home:Pos):Pos[] {
  const {nav}=world,h=region.heightAt(home.x,home.y)
  const seen=new Uint8Array(nav.free.length), queue:number[]=[], points:Pos[]=[]
  function visit(i:number,from?:Pos) {
    if(!nav.free[i] || seen[i])return
    const p=nav.point(i)
    if(from && !region.walkable({x:(from.x+p.x)/2,y:(from.y+p.y)/2},16))return
    seen[i]=1
    if(distance(home,p)>960 || Math.abs(region.heightAt(p.x,p.y)-h)>8)return
    queue.push(i)
    points.push(p)
  }
  for(let i=0;i<48;i++){
    const dock=offset(home,i*Math.PI/24,D.hq.r+22)
    if(!nav.clear(dock,dock))continue
    const index=nav.node(dock)
    if(index>=0 && nav.clear(dock,nav.point(index)))visit(index)
  }
  for(let k=0;k<queue.length;k++){
    const i=queue[k],from=points[k]
    visit(i-1,from);visit(i+1,from);visit(i-nav.nx,from);visit(i+nav.nx,from)
  }
  return points
}

/** Only the opening formation is fitted to a surveyed layout. */
export function setupLocal(world:World,economy:Economy,scenario:Scenario,enemyActive=true):void {
  const mapId:ReliefMapId=world.map==='lab'||world.map==='ashes'?world.map:'local'
  const region=stormRegion(mapId),{layout}=region
  const mines=layout.ores.map(p=>world.add('ore',2,p))
  const bases=layout.starts.map((p,i)=>({
    home:world.add('hq',p.team,p), bay:world.add('bay',p.team,layout.bays[i])
  }))
  world.refresh()
  const {nav}=world,center={x:nav.width/2,y:nav.height/2}
  const occupied:Disk[]=[],lanes:Disk[]=[]
  for(const [i,{home,bay}] of bases.entries()){
    const open=apron(world,region,home)
    const nearest=mines.filter(m=>distance(m,home)<960 &&
        Math.abs(region.heightAt(m.x,m.y)-region.heightAt(home.x,home.y))<8 &&
        open.some(p=>distance(m,p)<=D.ore.r+23))
      .sort((a,b)=>distance(home,a)-distance(home,b)).slice(0,5)
    const forward=facing(home,center)

    // Reserve a clear factory exit and rally point before seating the squad.
    for(let k=0;k<36;k++){
      const yaw=facing(bay,center)+Math.ceil(k/2)*(k%2?1:-1)*Math.PI/18
      const exit=offset(bay,yaw,D.bay.r+28),dest=offset(bay,yaw,D.bay.r+114)
      if(!nav.clear(exit,dest,occupied) || !region.walkable(exit,D.firebat.r) ||
        !clearOf(exit,dest,nav.obstacles,D.firebat.r) ||
        !open.some(p=>distance(p,dest)<16))continue
      bay.factory!.rally=dest
      occupied.push({...exit,r:27})
      lanes.push({...offset(bay,yaw,D.bay.r+71),r:27},{...dest,r:27})
      break
    }

    function deploy(kind:Kind,target:Pos){
      const radius=D[kind].r
      let best:Pos|undefined,score=Infinity
      for(const p of open){
        const d=distance(p,target)
        if(d>=score || !clearOf(p,p,occupied,radius+4) || !region.walkable(p,radius+2) ||
          !clearOf(p,p,nav.obstacles,radius+2))continue
        // On tight aprons prefer keeping lanes free, while enforcing actual
        // body, building and terrain clearance even on the fallback slots.
        const besideOre=kind!=='worker' && nearest.some(m=>distance(m,p)<D.ore.r+radius+58)
        const cost=d+(besideOre?230:0)+(clearOf(p,p,lanes,radius+4)?0:420)
        if(cost>=score)continue
        best=p
        score=cost
      }
      if(!best)throw Error('出生点 '+(i+1)+' 周围缺少可用的同层部署空间')
      occupied.push({...best,r:radius})
      const actor=world.add(kind,home.team,best)
      actor.angle=forward
      return actor
    }

    if(nearest.length)home.factory!.rally={x:nearest[0].x,y:nearest[0].y}
    for(let j=0;j<5;j++){
      const mine=nearest.length?nearest[j%nearest.length]:undefined
      const yaw=mine?facing(home,mine):forward+Math.PI+j*.36
      const worker=deploy('worker',offset(home,yaw,mine?Math.min(210,distance(home,mine)*.56):135))
      if(mine && (home.team===0 || enemyActive))economy.harvest(worker,mine)
    }
    const formation=(kind:Kind,depth:number,side:number)=>
      deploy(kind,offset(offset(home,forward,depth),forward+Math.PI/2,side))
    formation('striker',222,-66)
    formation('striker',222,0)
    formation('ranger',162,72)
    if(i===0 && scenario==='training'){
      for(const lateral of [-64,0,64])formation('firebat',308,lateral)
    }
  }
}
