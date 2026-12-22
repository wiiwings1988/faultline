import {ashesArt} from './ashes-source.mjs'
import {BIOMES} from './atlas-biomes.mjs'
import {surfaceIds} from './atlas-materials.mjs'
import {transitionMask,projectSurface,secondarySurface,brushSurface,sourceProp,tileProp,spriteProp,overlaySprite} from './source-table.mjs'

const styles=['badlands','orbital','facility','volcanic','jungle','desert','glacier','twilight']
const builtins={training:'矿区地表',storm:'风暴矿脊',coastal:'断潮矿湾',lab:'双区地貌',ashes:'熔岩·灰烬之地',local:'导入布局'}
const labels=[
  [/magma|岩浆|流动熔岩/,'G15-01'],[/lava|ash|cinder|灰烬|熔岩/,'G16-01'],[/tar|焦油/,'G24-01'],
  [/water|river|sea|lake|水域|湖泊|河流/,'G03-01'],[/snow|雪/,'G26-01'],[/ice|冰/,'G25-01'],
  [/sand|dune|沙漠|沙丘/,'G22-01'],[/desert|干泥/,'G21-01'],[/jungle|forest|丛林|密叶/,'G18-01'],
  [/grass|草/,'G04-01'],[/mud|泥/,'G02-01'],[/temple|神庙/,'G20-01'],[/ruins|遗迹/,'G19-01'],
  [/rock|stone|gravel|碎石|岩地/,'G05-01'],[/dirt|soil|裸土/,'G01-01'],
  [/space|太空/,'G08-01'],[/pit|深井/,'G14-01'],[/twilight|暮光|裂隙/,'G27-01'],
]
function labelId(label){
  if(typeof label!=='string'||!label)return
  const key=label.toUpperCase()
  if(surfaceIds.includes(key))return key
  return labels.find(([pattern])=>pattern.test(label.toLowerCase()))?.[1]
}
function styleFor(art){
  if(!art)return
  if(styles[art.era])return styles[art.era]
  // Some JSON exports only carry a legend. Prefer characteristic entries
  // that occur on this map, never the file name or a previous selection.
  const votes=new Map()
  const byGroup={G08:'orbital',G14:'facility',G15:'volcanic',G16:'volcanic',G18:'jungle',
    G19:'jungle',G20:'jungle',G21:'desert',G22:'desert',G24:'desert',
    G25:'glacier',G26:'glacier',G27:'twilight',G28:'twilight'}
  const kinds=art.labels?.map(labelId)
  let available=art.doodads.some(entry=>entry.id)
  for(const cell of art.cells??[]){
    const id=kinds?.[cell]
    if(!id)continue
    available=true
    const style=byGroup[id.slice(0,3)]
    if(style)votes.set(style,(votes.get(style)??0)+1)
  }
  return [...votes].sort((a,b)=>b[1]-a[1])[0]?.[0]??(available?'badlands':undefined)
}
export function originalInfo(map,region){
  const art=map==='ashes'?ashesArt:region?.art
  const style=styleFor(art)
  return {art,style,name:style?BIOMES[style].name:builtins[map]}
}

// Keep the footprint of each industrial zone but use an unpaved local
// substrate. The producer reserves road surfaces for the two-zone lab.
const unpaved={G06:'G01-01',G07:'G05-01',G09:'G17-01',G10:'G05-02',
  G11:'G05-02',G13:'G23-01'}
const slot=id=>id?surfaceIds.indexOf(unpaved[id.slice(0,3)]??id):255
const key=(id,x,z)=>id+'/'+x+'/'+z

function hasWater(water,i,width){
  const first=(Math.floor(i/width)*width*4+i%width)*4
  for(let row=first;row<first+width*16;row+=width*4){
    if(water[row]||water[row+1]||water[row+2]||water[row+3])return true
  }
  return false
}

// DD2 specifies the object. Its occupied MTXM cells disambiguate the centre.
// A complete footprint can also stand alone on an editor-stripped map.
function sourceAnchors(art,footprints){
  const anchors=[],seen=new Set(),overlays=new Set()
  const {era,width,height}=art
  let unknown=0,restricted=0,realigned=0,fragments=0,duplicates=0
  function add(entry,definition){
    const {x,z,code,sprite}=entry
    if(!definition){unknown++;return}
    if(x<0||z<0||x>=width*64||z>=height*64)return
    const {id}=definition
    const token=key(id,x,z)
    if(!sprite&&code>=0&&era!==undefined){
      const overlay=overlaySprite(era,code)
      if(overlay!==undefined)overlays.add(key(overlay,x,z))
    }
    if(seen.has(token)){duplicates++;return}
    seen.add(token)
    // Keep the producer's industrial paving exclusion. Stonework can
    // follow a surveyed crossing without adding a metal road in the wild.
    if(id.startsWith('D19-')||['D23-01','D23-03','D24-01'].includes(id)){restricted++;return}
    anchors.push({id,code,x,z,w:definition.width??1,h:definition.height??1})
  }
  for(const entry of art.doodads){
    if(entry.sprite)continue
    const {code,x,z}=entry
    const definition=entry.id?{id:entry.id}:era!==undefined&&sourceProp(era,code)
    let footprint=footprints.get(key(code,x,z))
    // Some editors truncate half a tile when saving DD2 for odd-height
    // objects (Destination, Andromeda). Correct only a same-code complete
    // footprint in that exact grid cell, never an arbitrary nearby prop.
    if(!footprint&&definition?.height%2===1&&z%64===0){
      const candidate=footprints.get(key(code,x,z+32))
      if(candidate&&candidate.present===candidate.cells){
        footprint=candidate
        realigned++
        const overlay=overlaySprite(era,code)
        if(overlay!==undefined)overlays.add(key(overlay,x,z))
      }
    }
    if(footprint)footprint.claimed=true
    add(footprint??entry,definition)
  }
  for(const entry of footprints.values()){
    if(entry.claimed){duplicates++;continue}
    // Custom terrain often uses a single row of a stair, mural or bridge
    // to shape a cliff. Keep the surface, never inflate that patch into
    // the entire structure. Independent THG2 scenery is handled below.
    if(entry.present!==entry.cells){fragments++;continue}
    add(entry,sourceProp(era,entry.code))
  }
  for(const entry of art.doodads){
    if(!entry.sprite||era===undefined)continue
    if(overlays.has(key(entry.code,entry.x,entry.z))){duplicates++;continue}
    const definition=spriteProp(era,entry.code)
    // Unit overlays, resource sprites and effects are not scenery.
    if(definition)add(entry,definition)
  }
  return {anchors,unknown,restricted,realigned,fragments,duplicates}
}

export function resolveSource(art,region){
  const {width,height,tiles,era,cells,labels,water}=art
  const slots=new Uint8Array(width*height).fill(255)
  const secondary=new Uint8Array(slots.length).fill(255)
  const waterBeds=new Uint8Array(slots.length).fill(255)
  const masks=tiles?new Uint32Array(slots.length):null
  const footprints=new Map(),legend=labels?.map(labelId)
  let mapped=0
  for(let i=0;i<slots.length;i++){
    const tile=tiles?.[i],group=(tile&0x7fff)>>>4,variant=tile&15
    let id
    if(tile!==undefined&&era!==undefined){
      id=projectSurface(era,group)
      secondary[i]=slot(secondarySurface(era,group))
      if(secondary[i]!==255)masks[i]=transitionMask(era,tile)
      const piece=tileProp(era,group,variant)
      if(piece){
        // The bridge brush replaces water in the source. Preserve the
        // channel on its closed flanks, never under a walkable deck cell.
        if(sourceProp(era,piece.code)?.id==='D23-02'){
          waterBeds[i]=slot(era===5?'G24-01':'G03-01')
        }
        const x=(i%width-piece.dx+piece.width*.5)*64
        const z=(Math.floor(i/width)-piece.dz+piece.height*.5)*64
        const token=key(piece.code,x,z)
        const footprint=footprints.get(token)
        if(footprint)footprint.present++
        else footprints.set(token,{code:piece.code,x,z,cells:piece.cells,present:1})
      }
    }
    if(!id&&cells){
      const code=cells[i]
      const name=labels?.[code]
      if(name&&!/transition|过渡|doodad/i.test(name))id=legend[code]
      if(!id&&era!==undefined)id=brushSurface(era,code)
    }
    // A bridge or shore decoration can carry a water-family label but
    // replace the entire floor with dry cells. Borrow neighbouring ground
    // in that case instead of painting a void in the middle of a path.
    if(group>=1024&&water&&id&&/^G(03|24)-/.test(id)){
      waterBeds[i]=slot(id)
      if(!hasWater(water,i,width))id=undefined
    }
    slots[i]=slot(id)
    if(slots[i]!==255)mapped++
  }
  // Borrow the nearest known dry brush for an overlay without a floor.
  // Distance labels can cross water to reach an isolated rock, but only
  // unassigned cells receive a replacement. Existing channels stay intact.
  if(slots.includes(255)){
    const dry=surfaceIds.map(id=>!/^G(03|08|14|15|24)-/.test(id))
    const nearest=Uint8Array.from(slots,id=>dry[id]?id:255)
    const queue=new Uint32Array(slots.length)
    let count=0
    for(let i=0;i<slots.length;i++)if(nearest[i]!==255)queue[count++]=i
    function extend(from,to){
      if(nearest[to]!==255)return
      nearest[to]=nearest[from]
      if(slots[to]===255)slots[to]=nearest[from]
      queue[count++]=to
    }
    for(let j=0;j<count;j++){
      const i=queue[j]
      if(i%width!==0)extend(i,i-1)
      if(i%width!==width-1)extend(i,i+1)
      if(i>=width)extend(i,i-width)
      if(i<slots.length-width)extend(i,i+width)
    }
  }
  // The built-in Ashes map already owns a survey. Borrow its exact
  // simulation footprints without adding an extra navigation layer.
  const walk=art.walk??new Uint8Array(slots.length*16)
  if(!art.walk)for(let i=0;i<walk.length;i++){
    walk[i]=Number(region.fieldAt((i%(width*4)+.5)*16,(Math.floor(i/(width*4))+.5)*16).walk)
  }
  const {anchors,...counts}=sourceAnchors(art,footprints)
  return {era,width,height,slots,secondary,masks,walk,water,waterBeds,anchors,elevation:art.elevation,
    stats:{mapped,tiles:slots.length,props:anchors.length,...counts}}
}
