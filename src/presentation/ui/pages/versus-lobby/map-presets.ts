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
    tag: '64×64 双人雨林遗址战场',
    players: '2 出生点（东南 vs 西北）',
    brief: '默认装配丛林·雨林遗址风貌（石拱神庙祭坛、苔岩陡崖与密林湿地），双主矿连接中央高台、对称坡口与可越崖岩壁。可在 GM 中切换其他风貌、原图熔岩或坐标白盒。',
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
