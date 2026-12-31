import { detAtan2, detCos, detHypot, detSin } from '../units/det-math.ts'
/** User-supplied cell layers. The rendering lattice has one extra row and
 * column so the last cell ends at exactly the same world edge as navigation. */
export type FieldInput = Readonly<{
  columns?: number
  rows?: number
  walk: Uint8Array
  elevation: Uint8Array
  ramps: Uint8Array
  water: Uint8Array
  build?: Uint8Array
  blocksView?: Uint8Array
  heights?: Float32Array
  /** Optional water surface per survey vertex for stepped pools and falls. */
  waterLevels?: Float32Array
}>
type Point = {x:number, y:number}
const step=16
const levelHeight=72, water=-36
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n))
const cell=(p:number,count:number)=>clamp(Math.floor(p/step),0,count-1)
const smooth=(t:number)=>t*t*(3-2*t)

// The visual fields use absolute position. They never displace a shoreline,
// choose a passage, or change the collision mask.
function grain(x:number,z:number,scale:number,seed:number){
  const a=x/scale,b=z/scale,i=Math.floor(a),j=Math.floor(b)
  const u=smooth(a-i),v=smooth(b-j)
  const at=(dx:number,dz:number)=>{
    let h=Math.imul(i+dx,0x45d9f3b)^Math.imul(j+dz,0x27d4eb2d)^seed
    h=Math.imul(h^(h>>>16),0x7feb352d)
    h=Math.imul(h^(h>>>15),0x846ca68b)
    return ((h^(h>>>16))>>>0)/4294967296-.5
  }
  return ((1-u)*at(0,0)+u*at(1,0))*(1-v)+((1-u)*at(0,1)+u*at(1,1))*v
}

/** Only vertices *inside* ramps can move. Each ramp cell connects its four
 * edges, while contacts with level ground pin the grade at either landing.
 * This works for bends and diagonal ramps without picking a global axis. */
function slope(bed:Float32Array,edges:Uint8Array,free:number[],stride:number){
  for(let pass=0;pass<96;pass++){
    let change=0
    for(const i of free){
      const e=edges[i]
      let total=0,n=0
      if(e&1){total+=bed[i-1];n++}
      if(e&2){total+=bed[i+1];n++}
      if(e&4){total+=bed[i-stride];n++}
      if(e&8){total+=bed[i+stride];n++}
      const next=total/n
      change=Math.max(change,Math.abs(next-bed[i]))
      bed[i]=next
    }
    if(change<.005)break
  }
}

/** Read-only surface queries used by the world, the camera and the stage.
 * A cell owns [i*16,(i+1)*16). Its centre is eight units from the corner. */
export class FieldSurvey {
  readonly columns:number
  readonly rows:number
  readonly size:Readonly<{width:number,height:number}>
  readonly rampPoint?:Point
  readonly riverPoint?:Point
  private readonly walk:Uint8Array
  private readonly flooded:Uint8Array
  private readonly build?:Uint8Array
  private readonly ramps:Uint8Array
  private readonly levels:Uint8Array
  private readonly bed:Float32Array
  private readonly waterLevels?:Float32Array
  private readonly grass:Float32Array
  private readonly rock:Float32Array
  private readonly direction:Float32Array

  constructor(data:FieldInput){
    const {columns=512,rows=512}=data
    for(const n of [columns,rows]){
      if(!Number.isInteger(n)||n<96||n>1536||n%4!==0)throw Error('地图宽高需要各为 24 至 384 格')
    }
    const layers=[data.walk,data.ramps,data.water,data.elevation]
    if(data.build!==undefined)layers.push(data.build)
    if(data.blocksView!==undefined)layers.push(data.blocksView)
    for(const layer of layers){
      if(!(layer instanceof Uint8Array)||layer.length!==columns*rows)
        throw Error('地形数据需要 '+columns+' × '+rows+' 个采样格')
    }
    this.columns=columns
    this.rows=rows
    this.size=Object.freeze({width:columns*step,height:rows*step})
    const stride=columns+1,vertices=stride*(rows+1)
    if(data.waterLevels){
      if(!(data.waterLevels instanceof Float32Array)||data.waterLevels.length!==vertices)
        throw Error('地图水位与地形顶点数量不一致')
      this.waterLevels=data.waterLevels.slice()
    }
    this.bed=new Float32Array(vertices)
    this.grass=new Float32Array(vertices)
    this.rock=new Float32Array(vertices)
    this.direction=new Float32Array(vertices)
    this.walk=data.walk.slice()
    this.flooded=data.water.slice()
    this.build=data.build?.slice()
    this.ramps=data.ramps.slice()
    this.levels=data.elevation.slice()
    const edges=new Uint8Array(this.bed.length),free:number[]=[]
    for(let i=0;i<this.walk.length;i++){
      if(this.levels[i]>7)throw Error('地形层级超出范围')
      if(data.water[i])this.walk[i]=0
      if(!this.walk[i])this.ramps[i]=0
      if(!this.ramps[i])continue
      const k=i+Math.floor(i/columns)
      edges[k]|=2|8;edges[k+1]|=1|8
      edges[k+stride]|=2|4;edges[k+stride+1]|=1|4
    }
    let bestBank=Infinity
    for(let z=0;z<=rows;z++)for(let x=0;x<=columns;x++){
      const k=z*stride+x,X=x*step,Z=z*step
      let wet=0,dry=0,fixed=0,floor=0,rockHeight=0,rockCount=0
      for(let j=Math.max(0,z-1);j<=Math.min(rows-1,z);j++){
        for(let i=Math.max(0,x-1);i<=Math.min(columns-1,x);i++){
          const c=j*columns+i,h=this.levels[c]*levelHeight
          if(this.walk[c]){
            dry++
            if(!this.ramps[c]){fixed++;floor+=h}
          }else if(data.water[c])wet++
          else {rockHeight+=h;rockCount++}
        }
      }
      const broad=grain(X,Z,310,1167),shelf=grain(X,Z,90,389),chips=grain(X,Z,25,477)
      const broken=.50*broad+.30*shelf+.20*chips
      // A walkable cell owns all four corners, even when a blocked cell
      // across the edge is a tall pinnacle or a deep channel.
      if(fixed)this.bed[k]=floor/fixed
      else if(edges[k]){
        this.bed[k]=this.levels[cell(Z,rows)*columns+cell(X,columns)]*levelHeight
        free.push(k)
      }else if(wet){
        this.bed[k]=rockCount?water+broken*22:water-29+broken*19
      }else {
        const ridge=31+57*broad+44*shelf+34*chips
        this.bed[k]=Math.min(200,rockHeight/rockCount+Math.max(5,ridge))
      }
      const boundary=(wet+rockCount)/(dry+wet+rockCount)
      this.rock[k]=edges[k]?0:Math.min(1,boundary*1.45)
      this.grass[k]=smooth(clamp((broken+.06)*6,0,1))*(1-this.rock[k])*(edges[k]?.08:1)
      if(wet&&wet<dry+wet+rockCount){
        const score=(x-columns*.5)**2+(z-rows*.5)**2
        if(score<bestBank){bestBank=score;this.riverPoint={x:X,y:Z}}
      }
    }
    slope(this.bed,edges,free,stride)
    if(data.heights&&data.heights.length===vertices){
      for(let i=0;i<vertices;i++)this.bed[i]=data.heights[i]
    }
    let bestRamp=Infinity
    for(let z=0;z<rows;z++)for(let x=0;x<columns;x++){
      if(!this.ramps[z*columns+x])continue
      const X=(x+.5)*step,Z=(z+.5)*step
      const middle=Math.abs((this.heightAt(X,Z)/levelHeight)%1-.5)
      const score=middle+detHypot(x/columns-.5,z/rows-.5)*.1
      if(score<bestRamp){bestRamp=score;this.rampPoint={x:X,y:Z}}
    }
    // Bend the surface current parallel to the banks. A common downstream
    // vector keeps opposite banks flowing in the same general direction.
    const depth=(i:number,j:number)=>{
      const k=clamp(j,0,rows)*stride+clamp(i,0,columns)
      return Math.max(0,(this.waterLevels?.[k]??water)-this.bed[k])
    }
    for(let z=0;z<=rows;z++)for(let x=0;x<=columns;x++){
      const i=z*stride+x
      const dx=depth(x+3,z)-depth(x-3,z),dz=depth(x,z+3)-depth(x,z-3)
      const flow=.55+.38*detSin(z*.049+x*.017)
      const projection=(flow*dx+dz)/(dx*dx+dz*dz+54)
      this.direction[i]=detAtan2(1-projection*dz,flow-projection*dx)
    }
  }

  // Match the two triangles [00,01,10] and [10,01,11] of the stage mesh.
  private sample(layer:Float32Array,x:number,z:number){
    const stride=this.columns+1,i=cell(x,this.columns),j=cell(z,this.rows),k=j*stride+i
    const a=clamp(x/step-i,0,1),b=clamp(z/step-j,0,1)
    if(a+b<=1)return layer[k]*(1-a-b)+layer[k+1]*a+layer[k+stride]*b
    return layer[k+stride+1]*(a+b-1)+layer[k+1]*(1-b)+layer[k+stride]*(1-a)
  }

  private waterAt(x:number,z:number){return this.waterLevels?this.sample(this.waterLevels,x,z):water}
  heightAt(x:number,z:number){return Math.max(this.waterAt(x,z),this.sample(this.bed,x,z))}

  fieldAt(x:number,z:number){
    const i=cell(z,this.rows)*this.columns+cell(x,this.columns),a=this.sample(this.direction,x,z)
    return {bed:this.sample(this.bed,x,z),water:this.waterAt(x,z),flooded:!!this.flooded[i],flowX:detCos(a),flowZ:detSin(a),
      rock:this.sample(this.rock,x,z),grass:this.sample(this.grass,x,z),
      walk:!!this.walk[i],ramp:!!this.ramps[i]}
  }

  // Exact disk versus blocked squares. A mover that only touches a bank may
  // proceed. A building additionally needs a single, level terrace throughout.
  private fits(p:Point,r:number,building:boolean){
    const {x,y}=p,{columns,rows,size:{width,height}}=this
    if(!(r>=0&&x>=r&&x<width&&x<=width-r&&y>=r&&y<height&&y<=height-r))return false
    const i=cell(y,rows)*columns+cell(x,columns),level=this.levels[i]
    if(!this.walk[i]||building&&(this.ramps[i]||this.build?.[i]===0))return false
    if(!r)return true
    const right=cell(x+r,columns),bottom=cell(y+r,rows)
    for(let j=cell(y-r,rows);j<=bottom;j++){
      const dz=Math.max(j*step-y,y-(j+1)*step,0)
      for(let a=cell(x-r,columns);a<=right;a++){
        const c=j*columns+a
        if(this.walk[c]&&(!building||!this.ramps[c]&&this.build?.[c]!==0&&this.levels[c]===level))continue
        const dx=Math.max(a*step-x,x-(a+1)*step,0)
        if(dx*dx+dz*dz<r*r)return false
      }
    }
    return true
  }

  walkable(p:Point,padding=0){return this.fits(p,padding,false)}
  buildable(p:Point,r:number){return this.fits(p,r,true)}
}
