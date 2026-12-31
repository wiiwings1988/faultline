import { detHypot } from '../units/det-math.ts'
// Navigation lives in world units; terrain art does not determine collision.
export type Point = {x:number, y:number}
export type Disk = Point & {r:number}
export type TerrainClearance = (point:Point,padding:number)=>boolean
const STEP = 16, BORDER = 16
export const distance = (a: Point, b: Point) => detHypot(b.x - a.x, b.y - a.y)
const clamp = (n:number, lo:number, hi:number) => Math.max(lo,Math.min(hi,n))

/** Disks use centre clearance. A unit touching one may still step away. */
export function clearOf(a:Point,b:Point,disks:readonly Disk[],padding=0):boolean {
  const dx=b.x-a.x, dy=b.y-a.y, len=dx*dx+dy*dy
  for(const p of disks){
    const px=p.x-a.x,py=p.y-a.y
    const dot=px*dx+py*dy
    if(len && dot<=0 && !padding) continue
    const t=clamp(dot/(len||1),0,1)
    if((px-t*dx)**2+(py-t*dy)**2 < (p.r+padding-.1)**2) return false
  }
  return true
}

/** Circle collision at movement resolution, with a grid only for indirect routes.
 * Grid nodes and links are cached until construction changes the footprint. */
export class Navigation {
  width:number; height:number; nx:number; ny:number
  obstacles:Disk[] = []
  version = 0
  free: Uint8Array
  private readonly terrainFree: Uint8Array
  scores:Float64Array
  private readonly stamp:Uint32Array
  private searchId=0
  parent:Int32Array
  private readonly terrain?:TerrainClearance
  private readonly useSmallClearance:boolean
  private readonly smallGrids = new Map<number,Uint8Array>()
  private readonly dynamicCells = new Map<number,boolean>()
  // Pads above 30 belong to walking ancients. Cache terrain clearance by
  // trunk size, independently of the building grid that changes every build.
  private readonly wideTerrain = new Map<number,Uint8Array>()
  private isPointWalkable(p:Point,pad:number):boolean {
    if(this.dynamicCells.size>0){
      const gx=clamp(Math.round(p.x/STEP),1,this.nx-1)
      const gy=clamp(Math.round(p.y/STEP),1,this.ny-1)
      const ov=this.dynamicCells.get(gy*this.nx+gx)
      if(ov!==undefined)return ov
    }
    return !this.terrain || this.terrain(p,pad)
  }
  private wideGrid(pad:number) {
    let cells=this.wideTerrain.get(pad)
    if (!cells) {
      cells=this.terrainFree.slice()
      for (let i=0;i<cells.length;i++) {
        if (!cells[i]) continue
        const p=this.point(i)
        if (p.x<pad || p.y<pad || p.x>this.width-pad || p.y>this.height-pad ||
            !this.isPointWalkable(p,pad)) cells[i]=0
      }
      this.wideTerrain.set(pad,cells)
    }
    const free=cells.slice()
    this.block(free,this.obstacles,pad)
    return free
  }
  constructor(w:number,h:number,terrain?:TerrainClearance,useSmallClearance=false) {
    this.terrain=terrain
    this.useSmallClearance=useSmallClearance
    this.width=w; this.height=h
    this.nx=Math.ceil(w/STEP); this.ny=Math.ceil(h/STEP)
    const n=this.nx*this.ny
    this.free=new Uint8Array(n)
    this.terrainFree=new Uint8Array(n)
    this.terrainFree.fill(1)
    if(this.terrain)for(let i=0;i<n;i++)if(!this.terrain(this.point(i),BORDER))this.terrainFree[i]=0
    for(let x=0;x<this.nx;x++) this.terrainFree[x]=0
    for(let y=0;y<this.ny;y++) this.terrainFree[y*this.nx]=0
    this.scores=new Float64Array(n)
    this.stamp=new Uint32Array(n)
    this.parent=new Int32Array(n)
  }
  reset(blockers:Disk[]) {
    this.version++
    this.obstacles=blockers
    this.smallGrids.clear()
    this.free.set(this.terrainFree)
    this.block(this.free,blockers,BORDER)
  }
  /** Mutate ground walkability at runtime (e.g. WC3 `SetTerrainPathable` / `ChangeElevatorWalls`). */
  setDynamicWalkable(worldX:number,worldY:number,radiusWorld:number,walkable:boolean):void {
    const r=Math.max(STEP*0.6,radiusWorld)
    const val=walkable?1:0
    let changed=false
    for(let y=Math.max(1,Math.floor((worldY-r)/STEP));y<=Math.min(this.ny-1,Math.ceil((worldY+r)/STEP));y++){
      for(let x=Math.max(1,Math.floor((worldX-r)/STEP));x<=Math.min(this.nx-1,Math.ceil((worldX+r)/STEP));x++){
        if((x*STEP-worldX)**2+(y*STEP-worldY)**2<=r*r){
          const idx=y*this.nx+x
          this.dynamicCells.set(idx,walkable)
          if(this.terrainFree[idx]!==val){
            this.terrainFree[idx]=val
            changed=true
          }
        }
      }
    }
    if(changed){
      this.wideTerrain.clear()
      this.reset(this.obstacles)
    }
  }
  private block(grid:Uint8Array,disks:readonly Disk[],padding:number):void {
    for(const b of disks){
      const r=b.r+padding+2
      for(let y=Math.max(1,Math.floor((b.y-r)/STEP));y<=Math.min(this.ny-1,(b.y+r)/STEP);y++)
        for(let x=Math.max(1,Math.floor((b.x-r)/STEP));x<=Math.min(this.nx-1,(b.x+r)/STEP);x++)
          if((x*STEP-b.x)**2+(y*STEP-b.y)**2 < r*r) grid[y*this.nx+x]=0
    }
  }
  constrain(a:Point, pad=BORDER) {
    for(const b of this.obstacles){
      const dx=a.x-b.x, dy=a.y-b.y, r=b.r+pad, dd=dx*dx+dy*dy
      if(dd>=r*r) continue
      const ratio=(r+0.01)/Math.sqrt(dd || 1)
      a.x=b.x+(dd===0?r:dx*ratio); a.y=b.y+dy*ratio
    }
    const edgePad=Math.max(BORDER,pad)
    a.x=clamp(a.x,edgePad,this.width-edgePad)
    a.y=clamp(a.y,edgePad,this.height-edgePad)
    if(!this.isPointWalkable(a,pad>30?pad:BORDER)){
      const node=this.node(a,pad>30 ? this.wideGrid(pad) : this.free)
      if(node>=0)Object.assign(a,this.point(node))
    }
  }
  clear(a:Point,b:Point,occupied:readonly Disk[]=[],pad=BORDER) {
    if(this.terrain || this.dynamicCells.size>0){
      const steps=Math.max(1,Math.ceil(distance(a,b)/8))
      const pCheck=pad>30?pad:BORDER
      for(let i=0;i<=steps;i++){const q=i/steps;if(!this.isPointWalkable({x:a.x+(b.x-a.x)*q,y:a.y+(b.y-a.y)*q},pCheck))return false}
    }
    return clearOf(a,b,this.obstacles,pad) && clearOf(a,b,occupied)
  }
  // Search outward when a control point was issued inside a cliff or a building.
  node(p: Point,free=this.free){
    const x=clamp(Math.round(p.x/STEP),1,this.nx-1)
    const y=clamp(Math.round(p.y/STEP),1,this.ny-1)
    if(free[y*this.nx+x]) return y*this.nx+x
    let best=-1,d=Infinity
    const limit=Math.max(32,Math.ceil(Math.max(this.width,this.height)/96))
    for(let k=1;k<limit;k++){
      for(let j=Math.max(1,y-k);j<=Math.min(y+k,this.ny-1);j++)
        for(let i=Math.max(1,x-k);i<=Math.min(x+k,this.nx-1);i++){
          if(Math.abs(j-y)!==k && Math.abs(i-x)!==k)continue
          if(!free[j*this.nx+i]) continue
          const dist=(i*STEP-p.x)**2+(j*STEP-p.y)**2
          if(dist<d) {best=j*this.nx+i;d=dist}
        }
      if(best>=0)return best
    }
    return -1
  }
  point(i:number){return {x:(i%this.nx)*STEP,y:Math.floor(i/this.nx)*STEP}}
  route(a:Point,target:Point,occupied:readonly Disk[]=[],slack=0,pad=BORDER){
    const b={x:target.x,y:target.y}
    this.constrain(b,pad)
    if(this.clear(a,b,occupied,pad)) return [b]
    // Overlay this mover's clearances without invalidating the building grid.
    const free=pad>30 ? this.wideGrid(pad) : (occupied.length || pad>BORDER) ? this.free.slice() : this.free
    if(pad>BORDER && pad<=30) this.block(free,this.obstacles,pad)
    if(occupied.length) this.block(free,occupied,0)
    const usual=this.search(a,b,occupied,slack,pad,free)
    if(usual.reached || !this.useSmallClearance || pad>=BORDER || pad<0) return usual.path

    // Closely spaced trees can seal a pocket on the common 16-unit grid
    // even though a small mover can walk through its entrance. Retry only
    // failed searches. Terrain retains its full clearance and every disk
    // retains its real radius, including construction and harvested trees.
    const clearance=Math.ceil(pad)
    let small=this.smallGrids.get(clearance)
    if(!small){
      small=this.terrainFree.slice()
      this.block(small,this.obstacles,clearance)
      this.smallGrids.set(clearance,small)
    }
    if(occupied.length){
      small=small.slice()
      this.block(small,occupied,0)
    }
    const retry=this.search(a,b,occupied,slack,pad,small)
    if(!retry.reached) return usual.path
    // Check the connection to a projected starting cell as well as every
    // turn. If a link cannot be walked, preserve the original nearest stop.
    let from=a
    for(const p of retry.path){
      if(!this.clear(from,p,occupied,pad)) return usual.path
      from=p
    }
    return retry.path
  }

  private search(a:Point,b:Point,occupied:readonly Disk[],slack:number,pad:number,free:Uint8Array){
    const start=this.node(a,free), end=this.node(b,free)
    if(end<0||start<0) return {path:[],reached:false}
    const goal=this.point(end)
    const width=this.nx, height=this.ny
    const directions=[1,-1,width,-width,width+1,width-1,-width+1,-width-1]
    // Binary min-heap with stable ties. Scores are weighted 10/14 per tile.
    const heap:number[]=[], costs:number[]=[]
    const push=(s:number,f:number)=>{
      let i=heap.length
      while(i>0){
        const parent=(i-1)>>1
        if(costs[parent]<=f) break
        heap[i]=heap[parent];costs[i]=costs[parent];i=parent
      }
      heap[i]=s; costs[i]=f
    }
    const pop=()=>{
      const s=heap[0], last=heap.pop()!, c=costs.pop()!
      if(heap.length){
        let i=0
        while(i*2+1<heap.length){
          let child=i*2+1
          if(child+1<heap.length&&costs[child+1]<costs[child])child++
          if(costs[child]>=c) break
          heap[i]=heap[child];costs[i]=costs[child];i=child
        }
        heap[i]=last;costs[i]=c
      }
      return s
    }
    let gen=++this.searchId
    if(gen>=0xffffffff){this.stamp.fill(0);gen=this.searchId=1}
    this.scores[start]=0
    this.stamp[start]=gen
    push(start,0)
    let nearest=start, minH=Infinity, alternate=-1, best=Infinity
    while(heap.length){
      const i=pop(), g=this.scores[i]
      if(g<0)continue
      if(i===end){nearest=i;break}
      this.scores[i]=-1
      const x=i%width, y=Math.floor(i/width)
      // For crowded destinations, prefer a reachable nearby stop over a long
      // detour around a formation. Exact goals win until the detour exceeds
      // the candidate's path cost plus a penalty for missing the requested spot.
      if (slack) {
        const remaining=distance(this.point(i),b)
        if (remaining<slack && g+remaining*2 < best) { best=g+remaining*2; alternate=i }
        if(g+10*remaining/STEP > best) {nearest=alternate; break}
      }
      for(let j=0;j<8;j++){
        const n=i+directions[j], cost=g+(j<4?10:14)
        if(!free[n])continue
        const prevScore=this.stamp[n]===gen?this.scores[n]:Infinity
        if(cost>=prevScore)continue
        const nx=n%width,ny=Math.floor(n/width)
        if(ny>=height||Math.abs(nx-x)>1) continue
        if(j>=4&&(!free[y*width+nx]||!free[ny*width+x]))continue
        const dx=Math.abs(nx-goal.x/STEP),dy=Math.abs(ny-goal.y/STEP)
        const h=10*Math.max(dx,dy)+4*Math.min(dx,dy)
        if(h<minH){minH=h; nearest=n}
        this.scores[n]=cost; this.stamp[n]=gen; this.parent[n]=i;push(n,cost+h)
      }
    }
    const path:Point[]=[]
    // Collapse corners while keeping full collision clearance.
    if(nearest===end&&this.clear(goal,b,occupied,pad))path.push(b)
    else path.push(this.point(nearest))
    let prev=this.point(nearest)
    for(let n=nearest;n!==start;n=this.parent[n]){
      const p=this.point(n)
      if(!this.clear(p,path[path.length-1],occupied,pad))path.push(prev)
      prev=p
    }
    if(!this.clear(a,path[path.length-1],occupied,pad))path.push(prev)
    return {path:path.reverse(),reached:nearest===end || nearest===alternate}
  }
}
