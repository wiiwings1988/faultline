// Compare public layout facts present in BOTH packed and unpacked maps.
// Avoid the archive name: translated filenames and lobby renames are common.
export function sceneryKey(source,columns,rows){
  if(source?.source!=='warcraft'||!source.ground)return
  let a=0x811c9dc5,b=0x5bd1e995
  const mix=v=>{a=Math.imul(a^v,16777619);b=Math.imul(b+v,0x45d9f3b)^(b>>>15)}
  for(const v of source.ground.cells)mix(v)
  for(const v of source.trees){mix(v.x);mix(v.y)}
  for(const v of source.goldMines){mix(v.x);mix(v.y)}
  return [columns,rows,source.ground.era,source.trees.length,(a>>>0).toString(16),(b>>>0).toString(16)].join('-')
}
