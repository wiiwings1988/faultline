// Exact numeric decoder shared by the in-game loader and the local converter.
/** @returns {import('../../../../domain/field-layout.ts').LocalData & {heights:Float32Array,waterLevels:Float32Array}} */
export function readLayout({columns,rows,starts,minerals,vents},raw,biome){
  const cells=columns*rows,vertices=(columns+1)*(rows+1)
  if(raw.length!==5*cells+8*vertices)throw Error('SC2 地图地形数据不完整')
  const layer=i=>raw.subarray(i*cells,(i+1)*cells)
  return {
    columns,rows,starts,minerals,vents,biome,
    walk:layer(0),elevation:layer(1),ramps:layer(2),water:layer(3),build:layer(4),
    heights:new Float32Array(raw.buffer,raw.byteOffset+cells*5,vertices),
    waterLevels:new Float32Array(raw.buffer,raw.byteOffset+cells*5+vertices*4,vertices),
  }
}
