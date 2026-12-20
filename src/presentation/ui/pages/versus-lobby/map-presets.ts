import type {MapId} from '../../../../domain/shared.ts'

export type MapPreset = {
  readonly id: Exclude<MapId, 'local'>
  readonly name: string
  readonly tag: string
  readonly players: string
  readonly brief: string
}

export const MAP_PRESETS: readonly MapPreset[] = [
  {
    id: 'ashes',
    name: '训练场 · 灰烬之地',
    tag: '64×64 双人白盒训练场',
    players: '2 出生点（东南 vs 西北）',
    brief: '源自经典 64×64 双人小地图地形，保持三维坐标白盒；双主矿连接中央高地台地、对称坡口与可越崖岩壁。',
  },
  {
    id: 'coastal',
    name: '断潮矿湾',
    tag: '双基地海岸演练',
    players: '4 出生点（两队各合控双基地）',
    brief: '中央潟湖阻断直线推进，围绕北侧陆廊、中路跨海桥与南侧海堤展开海陆空攻防。',
  },
  {
    id: 'storm',
    name: '风暴矿脊',
    tag: '四高台立体战场',
    players: '4 高台起点（高地单向视野遮挡）',
    brief: '8192 × 8192 立体河谷高地，四座主矿高台经窄坡口连接低地矿带，具备完整高地视野遮挡。',
  },
]
