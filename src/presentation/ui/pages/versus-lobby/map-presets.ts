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
    id: 'training',
    name: '原训练矿区',
    tag: '1v1 标准对抗',
    players: '2 出生点（西南 vs 东北）',
    brief: '对称双矿盆地，主矿与高能瓦斯泉紧贴指挥中心，中路与侧翼分布分矿与环形岩障。',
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
