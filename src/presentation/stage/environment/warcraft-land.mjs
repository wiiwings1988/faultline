// PLACEHOLDER_WC3. The themed SC atlas stays intact when styles change.
// Use spare cells in a private copy to keep the same GPU sampler budget.
import * as T from 'three'
import {BIOMES} from './atlas-biomes.mjs'
import {landscapeAssets} from './wc3-scenery-index.mjs'

// The shared renderer treats specific atlas rows as liquids, voids or ice.
// Never rely on numeric ordering: index 17 is G14-01, a *shaft* on SC maps.
export function drySlots(style,ids){
  const reserved=new Set([...BIOMES[style].land,BIOMES[style].water,BIOMES[style].deposits])
  return ids.map((_,i)=>i).filter(i=>!reserved.has(ids[i])&&!/^G(03|08|14|15|24|25|26)-/.test(ids[i]))
}

const snowy=code=>/^(Isnw|Wsnw|Wsng|Nsnw|Nsnr|c[IWN]c1)$/.test(code)
const grasses=code=>/gr[sdr]|lgr|gras|gdr|moss|vin|grst/i.test(code)&&code!=='Ggrs'
const channels=['color','normal','mask']
export function paintLattice(scene,slots,submerged=[]){
  const {columns,rows,tiles,palette}=scene
  const width=columns/3+1
  const cover=new Uint8Array(columns*rows),ids=new Uint8Array(cover.length)
  const cliffs=new Uint8Array(cover.length),snow=new Uint8Array(cover.length)
  const powder=palette.map(snowy)
  const categories=palette.map(id=>grasses(id)?1:/rok|rck|roc|stn|rks/i.test(id)?2:0)
  for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
    const i=y*columns+x
    const k=(rows/3-Math.round(y/3))*width+Math.round(x/3)
    const v=tiles[k]
    // clifftypes.slk reverses the usual Cliff0/Cliff1 names on Icecrown.
    const face=scene.cliffs?.[k]
    cliffs[i]=face===(scene.tileset==='I'?1:0)?255:0
    // A snow brush can continue under a ford. Retain its bed pigment but
    // don't pile permanent snow on the water or accept dry footprints there.
    const wet=scene.depth?.[k]>0
    snow[i]=Number(!wet&&powder[v]===true)
    ids[i]=(wet?submerged[v]:undefined)??slots[v]??slots[0]
    cover[i]=categories[v]??0
  }
  return {ids,cover,cliffs,snow,snowIds:slots.filter((_,i)=>powder[i]),lavaId:slots[palette.indexOf('Glav')]??-1}
}

export async function warcraftLand(scene,style,ids,base,loader){
  const {palette}=scene
  const spare=drySlots(style,ids)
  if(!palette.length||palette.length>spare.length||palette.some(k=>!landscapeAssets.brushes?.[k]))return
  const brushes=await Promise.all(palette.map(async code=>(await loader.loadModule(landscapeAssets.brushes[code])).default))
  const pair=landscapeAssets.cliffs?.[scene.tileset]
  const cliffSlots=pair&&palette.length<spare.length?[spare.at(-1),ids.indexOf(BIOMES[style].land[2])]:null
  const dest=spare.slice(0,palette.length)
  if(cliffSlots){
    brushes.push(...await Promise.all(pair.map(async file=>(await loader.loadModule(file)).default)))
    dest.push(...cliffSlots)
  }
  const submerged=[]
  // Each wet alias points at an identical patch, outside the powder lookup.
  let free=palette.length
  palette.forEach((code,i)=>{
    if(!snowy(code)||free>=spare.length-(cliffSlots?1:0))return
    submerged[i]=spare[free++]
  })
  const surfaces={}
  const images=new T.TextureLoader()
  // Decode an entire channel before touching the atlas. All temporary
  // images are CPU-side; the final canvas has the same gutter as bedGradient.
  try{
    for(const name of channels){
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=3072
      const ctx=canvas.getContext('2d',{alpha:false})
      ctx.drawImage(base[name].image,0,0)
      await Promise.all(brushes.map(async (brush,i)=>{
        const tile=await images.loadAsync(brush[name])
        const slot=dest[i]
        ctx.drawImage(tile.image,slot%6*512,Math.floor(slot/6)*512)
        const wet=submerged[i]
        if(wet!==undefined)ctx.drawImage(tile.image,wet%6*512,Math.floor(wet/6)*512)
        tile.dispose()
      }))
      const texture=new T.CanvasTexture(canvas)
      texture.name='warcraft.'+name
      texture.flipY=false
      texture.colorSpace=T.NoColorSpace
      texture.anisotropy=8
      surfaces[name]=texture
    }
  } catch(error){
    for(const tex of Object.values(surfaces))tex.dispose()
    throw error
  }
  return {...paintLattice(scene,spare,submerged),cliffSlots,textures:surfaces,dispose(){
    for(const tex of Object.values(surfaces))tex.dispose()
  }}
}
