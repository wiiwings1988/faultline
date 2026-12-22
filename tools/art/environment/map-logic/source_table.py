"""Compile the local CV5 group addresses to original Faultline art variants.

Only numeric brush, footprint, validity, overlay and subcell identifiers are
read from CV5/VX4. No mesh, sprite, bitmap or palette data is needed.
For the group numbers and our interpretation see the adjacent README.
"""
from collections import Counter, defaultdict
from itertools import groupby
import json

from build import ROOT, TERRAIN, rows
from prop_corrections import apply as apply_prop_corrections

OUTPUT = ROOT / 'src/presentation/stage/environment/source-table.mjs'
CATALOG = ROOT / 'docs/maps/terrain-art/production/catalog.json'

# Decimal notation for local variant numbers: 101 = G01-01 or D01-01.
# Height is already carried by the independent VF4 lattice. Terrain brushes
# with the same finish at two altitudes deliberately share one art variant.
SURFACES = (
    {2:101, 3:101, 4:201, 5:302, 6:401, 7:401, 14:701, 15:501, 18:601},
    {2:801, 3:901, 4:1101, 5:901, 6:1101, 7:1201, 8:901, 9:1001, 10:1301, 11:901},
    # Installation 2 is the walkable, light lower floor. Only 7 is a pit.
    {2:1701, 3:602, 4:1101, 5:1101, 6:602, 7:1401, 8:1102},
    {2:101, 3:1601, 4:101, 5:1601, 6:1701, 7:1701, 8:1501, 9:502},
    {2:101, 3:101, 4:201, 5:301, 8:1801, 9:1801, 10:1801, 11:1901, 12:1901, 13:1801, 15:501, 16:2001, 17:2001},
    {2:101, 3:101, 4:2101, 5:2401, 8:2201, 9:2202, 10:2201, 11:2301, 12:2301, 13:2202, 15:502, 16:601, 17:601},
    {2:2601, 3:2601, 4:2602, 5:2501, 8:101, 9:301, 10:101, 11:401, 12:401, 13:301, 15:501, 16:601, 17:601},
    {2:101, 3:101, 4:201, 5:301, 8:502, 9:2801, 10:502, 11:1902, 12:1902, 13:2801, 15:2701, 16:2002, 17:2002},
)

# Keep both sides of each transition. At an ocean, abyss or magma boundary
# the primary is the bank rather than extending the liquid over walkable land.
WILD = {22:(4,2), 23:(8,2), 24:(10,3), 25:(11,8), 26:(12,10), 28:(15,2),
        29:(9,8), 30:(13,10), 32:(16,8), 33:(17,10), 34:(2,3), 35:(2,5)}
EDGES = (
    {20:(6,2), 21:(7,3), 22:(4,2), 27:(14,2), 28:(15,2), 31:(18,14), 34:(2,3), 35:(2,5)},
    {13:(11,3), 14:(4,3), 15:(6,5), 16:(7,3), 17:(8,3), 18:(9,3), 19:(10,3), 20:(3,2), 21:(3,5)},
    {10:(4,2), 11:(5,3), 12:(3,2), 13:(6,3), 14:(8,2), 15:(2,7)},
    {11:(3,2), 12:(5,4), 13:(6,2), 14:(7,4), 15:(9,2), 16:(2,4), 17:(2,8)},
    WILD, WILD, {**WILD, 29:(8,9), 30:(10,13)}, WILD,
)

# DD2 codes are local to ERA. The rows are art-direction correspondences,
# NOT modulo mappings. Reused motifs at a different elevation use the same
# explicit variant sequence. Unnamed holes are not filled by extrapolation.
def props_by_era():
    props = [dict() for _ in TERRAIN]
    def put(start, *models):
        for i, model in enumerate(models):
            if model:
                props[era][start+i] = model
    def repeat(starts, *models):
        for start in starts:
            put(start, *models)

    rocks = [801, 802, 803, 804]
    ledges = [2101,2101,2102,2102,2501,2501,2002,2002,2103,2103,2102,2102,2402,2402]
    shore = [2102,2102,2201,2201,2103,2103]
    reef = [1201,1201,1202,1202]
    small = [901,902,903,901,902,903]
    scatter = [1701,1701,1702,1702,1701,1702,1701,701,703,701,702,
               1404,1404,1401,1402,1403,1404,1401,1402,1403,1404,1402,1404,1403]
    fragments = [3503,3503,3502,3502,3501]
    era = 0  # Badlands
    put(0,3701,3702,1902,1902,1903,1901,1903,1902,3702,1902,1901,1903,1901,1902)
    put(29,4901,4902,3001,4301,4902,4902,3002,3003,3001,3002,3001,4301,3003,3002,3001,3002,2401,2401)
    put(65,*ledges)
    put(88,1702,3501,3701,3502,3503,3502,3501,3503,3503)
    put(97,*scatter)
    put(121,3501,*rocks)
    repeat([140,170],103,101,102,701,702,703,601,603,602,603,601,601,603,801,803,802,803,802,804,801,804)
    put(200,3503,3502,3501,901,902,1401,1402,3504,3502,3501,3504,3701,
        3501,3504,3504,1702,1501,1502,1503,1501,1501,1501,1501)
    put(223,*scatter)
    put(247,*fragments,101,103,102,103,*rocks)
    put(271,*small)
    put(285,1901,3503,3502,3501,3101,3103,3102,3103,3101,3102,3102,3101,3101,3103,3103,3102)
    put(309,*reef)
    put(323,*shore,2301,2301)

    era = 1  # Platform
    frames = [4001,4002,4001,3801,3801,3802,4201,4102,4101,3901,3903]
    put(0,*frames,4202,4203)
    repeat([24,63],*frames,1902,1902,1901,1903,1902,1901,1903,1902,
           3601,3601,3602,3602,1903,3503,3502,3501,3403,4202)
    put(104,*frames,4202,1901,1902,1903,1902,3503,3502,3501,3601,3601,3602,3602,3601)
    put(128,3101,3102,3101,3103,3102,3103,3101,3102,4202,4203,4201,4202,4203)
    put(152,4902,4902,4301,4301,4903,4903,2401,2401)
    put(170,4201,4202,4203,5101,5102,5103,5101,5102,5103,5101,5102,5103,1901,1902,1903,1902)
    repeat([196,208],2401,2401)
    put(223,*frames[:7])
    put(241,4203,4201)
    put(256,2301,2301,2301,2301,2301,2301,2401,2401)

    era = 2  # Installation. Neutral doors are scenery, never live units.
    put(0,5001,4303)
    put(13,4902,4902,4901,4901,4903,4903,4301,4301,4301,4301,
        4401,4401,4402,4402,4901,4901,4402,4402,4301,4301)
    put(41,4601,4602,3601,3601,3602,3602,1902,1903,4501,4501,4502,4502,
        3601,3602,3603,3603,1902,1903,1901,1902,4301,4301)
    put(71,2401,2401,4401,4401,4402,4402,4301,4301,4302,4302,4901,4902,4903,4903,3703,3703)
    put(97,3701,3702,1901,1903)

    era = 3  # Ashworld
    repeat([0,61],801,903,902,802,803,901,902,903,901,902,903,901,902,903,
           1101,1101,1101,1101,1701,1702,1701,902,903,1801,1801,1801,1702,
           802,803,804,803,902,903,901,902,903,901,801,802,803,804,801,1102,1103,1103)
    put(45,2402,2402)
    put(122,1101,1101,1101,1102,1102,903)
    put(139,2103,2103,2102,2102)

    era = 4  # Jungle
    put(0,*ledges)
    put(23,1702,3501,3503,3502,5201,5202,5201,2601,2603)
    put(32,*scatter[:23])
    put(55,3501,3503,*rocks)
    put(75,5201,5201,5202,2603,2601,2603,2601,3504,3502,3501,3504,3501,3501,
        2701,3504,1702,2703,1502,1503,1501)
    put(95,1501,1501,1501,*scatter,*fragments,101,103,102,103,*rocks)
    put(146,*small)
    put(160,*reef)
    put(174,*shore)
    repeat([180,248],201,202,203,201,603,601,602,603,701,702,703)
    repeat([200,226],2602,2602,2601,2601,2603,2703,2702,2702,2603,2701,2801,2801)
    put(222,2402,2402,2402,2402)
    put(268,2302,2302,2302,2302)

    era = 5  # Desert
    repeat([0,124],501,502,503,501,503,501,502,3001,3201,3202,3101,3501,3401,
           3301,3503,3502,3502,3501,3503,3502,3501,3504,4701,
           1404,1402,1404,1401,1404,1701,1702,1701,1401,1402,1404,1403,1403,1401,1402,3202,3203,1702)
    put(47,501,502,503,503,501,502,3201,3202,3901,3002,3501,3403,3302,3503,
        3601,3602,3601,3503,3502,4702,3501)
    put(83,2301,2301)
    put(85,503,501,503,501,502,3003,3001,3103,3103,3002,3201,3301,3601,3602,
        3601,3503,4702,3501,1401,1404,1402,1401,1403,1404,1402,1403,1404,1401,1403,1402)
    put(171,3401,1703,3504,3503,3502,1501,1502)
    put(178,2001,2001,2002,2002,2101,2101,2102,2102,2103,2103,2101,2101)
    repeat([190,197],2401,2401,2501,2501,1902,3403,3702)
    repeat([204,213],2402,2402,1502,1703,1701,1702,1501,1503,1501)
    put(224,901,902,903,901,902)
    put(230,2402,2402,2001,2001,2002,2002,2103,2103,2102,2102,2101,2101,2103,2103)

    era = 6  # Ice
    put(0,2402,2402,2001,2001,2002,2002,2101,2101,2102,2102,2103,2103)
    put(12,1303,1303,1803,1803,1803,801,804,803,802,803,801,804,803,802,
        801,802,901,903,5101,5102,3801,3802,3901,3903,3202,3203,3201,3202)
    put(54,1803,701,702,703,401,402,301,302,303,301,1803,1303,1301,1803,1803,1803,
        1803,801,802,804,803,802,801,801,802,901,902,3504,3502,5102,4202,3801,3802,3801,
        3901,3801,3501,3202,3203,3201,3202,3203)
    put(116,1301,1302,1303,1302,2402,2402,1301,1301,1302,1302,1303,1303,1301,1302)
    put(130,2101,2101,2102,2102,2103,2103,2001,2001)
    repeat([140,190],3902,3902,801,804,703,701,601,602,603,601,903,901,902,903)
    repeat([154,179],701,702,703,701,702,301,302,303,302)
    repeat([163,171],2401,2401,2501,2501,1901,3701,1902,1903)
    put(188,2301,2301)

    era = 7  # Twilight
    put(0,2402,2402,2103,2103,2101,2101,2102,2102,2001,2001,2002,2002,2101,2101,2102,2102,2103,2103)
    put(18,1802,1802,901,902,801,802,803,804,1802,1802,1802,1802,1603,1602,1601,
        1602,1603,1601,1603,1602,1501,1502,1501,1503,1502,1501,1502,1501,1502,1503,1502,1501,
        1001,1002,1003,1001,1002,1003,1001,1002)
    put(60,1601,1602,1603,1601,1602,1501,1503,1603,1501,1502,1802,1802,
        2902,2902,2903,2902,2903,2902,2901,2901,2901,2902,2903,2902,2902,
        1701,1702,1703,1701,1702,1703,1701,1001,1002,1003,1001,1002,1003,1001,1002,1003,1002,1001)
    put(115,1802,1802,1802,1802,1501,1503,1603,1602)
    put(123,1201,1201,1202,1502,1501,1703)
    put(129,2101,2101,2102,2102,2103,2103,2002,2002,2001,2001,2102,2102)
    repeat([141,168],1001,1002,1003,1001,1002,2402,2402)
    repeat([148,177],2603,2602,2802,2802,2601,2602)
    repeat([154,161],2402,2402,2501,2501,1902,2701,2702)
    put(175,2302,2302)
    apply_prop_corrections(props)
    return props


# CV5 doodad category labels which unambiguously identify a substrate.
# Cliff and bridge labels have no single floor; leave them to the caller.
SUBSTRATE = {
    1146:18, 1149:3, 1150:6, 1151:7, 1152:2, 1153:15, 1154:14, 1155:5,
    1157:8, 1158:10, 1159:11, 1160:12,
    1163:11, 1164:6, 1165:4, 1166:3, 1168:8, 1171:9, 1172:7,
    1173:2, 1174:4, 1175:6, 1177:3, 1179:2, 1181:5,
    1186:5, 1188:2, 1190:8, 1193:9, 1194:16, 1195:3, 1196:10, 1198:13, 1199:17,
    1200:9, 1201:2, 1203:8, 1205:11, 1206:5, 1207:16, 1208:3, 1209:10, 1210:12, 1212:17,
    1213:5, 1214:2, 1216:8, 1217:15, 1218:11, 1219:9, 1220:16,
    1221:3, 1222:10, 1223:12, 1224:13, 1225:17,
}

# Only static scenery ids from the local environment sprite definitions.
# Unit sprites, resource markers and effect ids never enter this table.
SPRITE_EXTRAS = {
    186:(4802,2,1), 187:(4802,4,3), 223:(4802,2,1), 224:(4802,4,3),
    273:(4801,2,1), 274:(4801,4,3), 303:(5001,2,1), 308:(5001,2,1),
    381:(4301,4,3), 382:(4301,4,3), 383:(4301,4,3), 384:(4301,4,3),
    385:(4302,2,2), 393:(4701,2,2),
    406:(3801,2,2), 410:(301,2,2), 411:(302,2,2), 412:(303,2,2), 413:(301,2,2),
    416:(3901,2,2), 435:(801,2,2), 436:(802,2,2), 439:(3802,2,2),
    452:(503,2,1), 471:(3601,2,1), 475:(3601,2,1), 477:(4701,2,2),
}


def variant(prefix, value):
    name = f'{prefix}{value//100:02}-{value%100:02}'
    if name not in VALID:
        raise ValueError(f'Unknown art variant {name}')
    return name


# Ignore VX4's mirror bit when testing subcell identity. A brush shared
# by both sides gives no directional evidence. Only emit membership bits.
def transition_masks(era, cv5):
    vx4 = rows(TERRAIN[era], 'vx4', '<16H')
    minis = defaultdict(set)
    for row in cv5[:1024]:
        if row[0] in SURFACES[era]:
            for tile in row[10:]:
                if tile:
                    minis[row[0]].update(x >> 1 for x in vx4[tile] if x >> 1)
    exclusive = {
        code: (minis[a] - minis[b], minis[b] - minis[a])
        for code, (a, b) in EDGES[era].items()
        if SURFACES[era][a] != SURFACES[era][b]
    }
    masks = []
    for group, row in enumerate(cv5[:1024]):
        if row[0] not in exclusive:
            continue
        left, right = exclusive[row[0]]
        for variation, tile in enumerate(row[10:]):
            if not tile:
                continue
            mask = 0
            for k, value in enumerate(vx4[tile]):
                index = value >> 1
                if index in left:
                    mask |= 1 << k
                elif index in right:
                    mask |= 1 << (k + 16)
            if mask:
                masks.extend([group * 16 + variation, mask])
    return masks


def compile_era(era, assigned, sprites):
    data = rows(TERRAIN[era], 'cv5', '<26H')
    floors = SURFACES[era]
    pairs = {code:[variant('G', v)] for code,v in floors.items()}
    for code,(a,b) in EDGES[era].items():
        pairs[code] = [variant('G', floors[a]), variant('G', floors[b])]
    runs = []
    for idx,row in enumerate(data[:1024]):
        brush = row[0]
        if brush and brush not in pairs:
            raise ValueError(f'Unsupported brush {TERRAIN[era]} {brush}')
        if not runs or runs[-1][1] != brush:
            runs.append([idx, brush])

    scenery = []
    group = 1024
    unnamed = 0
    for code,it in groupby(data[1024:], lambda row:row[6]):
        records = list(it)
        row = records[0]
        pos, group = group, group+len(records)
        width, height = row[7:9]
        if not row[4]:
            unnamed += 1
            continue
        if row[0] != 1 or height != len(records) or not 0 < width <= 16:
            raise ValueError(f'Malformed footprint {TERRAIN[era]} {code}')
        # A zero cell means that the original brush remains exposed. No
        # visible tile is synthesized for such an address.
        masks = [sum(int(tile!=0)<<x for x,tile in enumerate(r[10:10+width])) for r in records]
        if not any(masks) and not row[1]&0x1000:
            continue
        if code not in assigned:
            raise ValueError(f'Unassigned named object {TERRAIN[era]} {code}')
        model = variant('D', assigned[code])
        # 0x2000 identifies a unit overlay. Only the explicit sprite flag
        # permits associating THG2 with a map doodad (sprite 0 is valid).
        sprite = row[2] if row[1]&0x1000 and not row[1]&0x2000 else -1
        if sprite >= 0:
            sprites[sprite][(model,width,height)] += 1
        if all(mask==(1<<width)-1 for mask in masks):
            masks = None
        scenery.append([code,model,width,height,pos,sprite,SUBSTRATE.get(row[4],0),masks])
    print(f'{TERRAIN[era]}: {len(floors)} brushes, {len(EDGES[era])} edges, '
          f'{len(scenery)} prop definitions, {unnamed} unnamed/reserved')
    return [pairs,runs,scenery,transition_masks(era,data)]


LOOKUP = """
const validEra=era=>Number.isInteger(era)&&era>=0&&era<families.length
const maps=families.map(([pairs,runs,records,sides])=>{
  const mask=new Uint32Array(1024*16)
  for(let i=0;i<sides.length;i+=2)mask[sides[i]]=sides[i+1]
  const groups=new Uint8Array(2048)
  for(let i=0;i<runs.length;i++)groups.fill(runs[i][1],runs[i][0],runs[i+1]?.[0]??1024)
  const props=[],rows=[]
  for(const [code,id,width,height,start,sprite,floor,masks] of records){
    const prop={id,width,height}
    props[code]={prop,sprite}
    // Count only authored cells. Holes in arches or cut corners are
    // intentional and do not make a complete editor footprint a fragment.
    let cells=width*height
    if(masks){
      cells=0
      for(let mask of masks)while(mask){cells++;mask&=mask-1}
    }
    for(let dz=0;dz<height;dz++){
      groups[start+dz]=floor
      rows[start+dz]={code,dz,width,height,cells,mask:masks?.[dz]??65535}
    }
  }
  return {groups,pairs,props,rows,mask}
})

// Low and high 16-bit masks encode positive evidence for the two
// source brushes. Neither side has priority when its bit is absent.
export function transitionMask(era,tile){
  return validEra(era)&&Number.isInteger(tile)?(maps[era].mask[tile&0x7fff]??0):0
}
export function brushSurface(era,type){
  if(validEra(era)&&Number.isInteger(type))return maps[era].pairs[type]?.[0]
}
export function projectSurface(era,group){
  if(validEra(era)&&Number.isInteger(group))return maps[era].pairs[maps[era].groups[group]]?.[0]
}
export function secondarySurface(era,group){
  if(validEra(era)&&Number.isInteger(group))return maps[era].pairs[maps[era].groups[group]]?.[1]
}
export function sourceProp(era,code){
  if(validEra(era)&&Number.isInteger(code))return maps[era].props[code]?.prop
}
export function overlaySprite(era,code){
  if(!validEra(era)||!Number.isInteger(code))return
  const value=maps[era].props[code]?.sprite
  if(value>=0)return value
}
export function tileProp(era,group,variant){
  if(!validEra(era)||!Number.isInteger(group)||!Number.isInteger(variant))return
  const row=maps[era].rows[group]
  if(!row||variant<0||variant>=row.width||!(row.mask&(1<<variant)))return
  return {code:row.code,dx:variant,dz:row.dz,width:row.width,height:row.height,cells:row.cells}
}
export function spriteProp(era,code){
  // THG2 sprite numbers are global, including on cross-family custom maps.
  if(!validEra(era)||!Number.isInteger(code))return
  const entry=scenerySprites[code]
  if(entry)return {id:entry[0],width:entry[1],height:entry[2]}
}
"""


def dump(value):
    return json.dumps(value, separators=(',', ':'))


def build_table():
    sprites = defaultdict(Counter)
    families = [compile_era(i,assignments,sprites) for i,assignments in enumerate(props_by_era())]
    # A globally placed sprite has no DD2 footprint. Use its most common
    # named installation and allowlist individual scenery-only supplements.
    lookup = {k:v.most_common(1)[0][0] for k,v in sprites.items()}
    for k,(asset,w,h) in SPRITE_EXTRAS.items():
        lookup.setdefault(k, (variant('D',asset),w,h))
    lines = ['// Generated by tools/art/environment/map-logic/source_table.py',
             '// PLACEHOLDER_SC1: numeric addresses only. Models and surfaces are original atlas variants.',
             '// [brush pairs, terrain group runs, [code, model, width, height, first row, sprite, floor, masks][], transition masks]',
             'const families=[']
    for era,(pairs,runs,records,sides) in enumerate(families):
        lines.append(f'  [ // {TERRAIN[era]}')
        lines += ['    '+dump(pairs)+',','    '+dump(runs)+',','    [']
        lines.extend('      '+dump(rec)+',' for rec in records)
        lines.append('    ],'+dump(sides)+'],')
    lines.extend([']','const scenerySprites='+dump(dict(sorted(lookup.items()))),LOOKUP])
    OUTPUT.write_text('\n'.join(lines),encoding='utf-8')
    print(f'{sum(len(r[2]) for r in families)} props, {len(lookup)} scenery sprites, '
          f'{sum(len(r[3])//2 for r in families)} transition masks → {OUTPUT.relative_to(ROOT)}')


if __name__ == '__main__':
    VALID = {v for row in json.loads(CATALOG.read_text()) for v in row['variants']}
    build_table()
