import * as T from 'three'
import { box, mesh as part } from './workshop.mjs'

const { PI, sin, cos } = Math
const TAU = 2 * PI
const TOP = 1.03

function node(parent, x = 0, y = 0, z = 0, yaw = 0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  g.rotation.y = yaw
  return g
}

// Local +Z points away from the centre of the table.
function radial(parent, angle, radius, y = 0) {
  return node(parent, sin(angle) * radius, y, cos(angle) * radius, angle)
}

function block(parent, mat, x, y, z, w, h, d, bevel = 0) {
  return box(parent, mat, x, y, z, w, h, d, bevel, bevel > .045 ? 2 : 1)
}

function turned(parent, mat, profile, steps = 80, start = 0, span = TAU) {
  return part(parent, new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), steps, start, span), mat)
}

function disc(parent, mat, radius, y, h, segments = 80) {
  return part(parent, new T.CylinderGeometry(radius, radius, h, segments), mat, 0, y, 0)
}

function stud(parent, mat, x, y, z, size) {
  const head = part(parent, studGeometry, mat, x, y, z)
  head.scale.set(size, size, size * .56)
}
const studGeometry = new T.SphereGeometry(1, 8, 5)

function band(parent, mat, r, bottom, top, b = .014) {
  turned(parent, mat, [
    [r - b * 2, bottom], [r - b, bottom], [r, bottom + b], [r, top - b],
    [r - b, top], [r - b * 2, top]
  ])
}

function slab(shape, h, b) {
  const geo = new T.ExtrudeGeometry(shape, {
    depth: h - 2 * b, bevelSize: b, bevelThickness: b, bevelSegments: 1, curveSegments: 3
  })
  geo.rotateX(-PI / 2).translate(0, b, 0)
  return geo
}

// Keep the grain parallel across separate boards, including the two short ends.
function deck(parent, palette, r) {
  const radius = r - .011
  const count = 2 * Math.ceil(radius / .31) + 1
  const half = x => Math.sqrt(Math.max(0, radius * radius - x * x))
  for (let i = 0; i < count; i++) {
    const y0 = radius * (2 * i / count - 1) + .013
    const y1 = radius * (2 * (i + 1) / count - 1) - .013
    const edge = new T.Shape()
    edge.moveTo(-half(y0), y0)
    edge.lineTo(half(y0), y0)
    for (let k = 1; k <= 10; k++) {
      const y = T.MathUtils.lerp(y0, y1, k / 10)
      edge.lineTo(half(y), y)
    }
    for (let k = 10; k >= 0; k--) {
      const y = T.MathUtils.lerp(y0, y1, k / 10)
      edge.lineTo(-half(y), y)
    }
    const geo = slab(edge, .061, .007)
    const { position, uv } = geo.attributes
    for (let j = 0; j < uv.count; j++) {
      uv.setXY(j, .5 + position.getX(j) / (2 * r), .5 + (position.getZ(j) + (y0 + y1) / 2) * 2.2)
    }
    part(parent, geo, palette[i % palette.length], 0, TOP - .061)
  }
}

// Separately forged sectors with a bevel along both radial cuts, so the joins
// catch light when viewed across the table as well as from above.
function hoop(parent, p, radius, width, bottom, height, count) {
  const b = .012
  const step = TAU / count
  const start = -PI / 2 - step / 2, end = -PI / 2 + step / 2
  const shape = new T.Shape()
  const inner = radius - width + b, outer = radius - b
  shape.absarc(0, 0, outer, start + .019 / outer, end - .019 / outer, false)
  shape.absarc(0, 0, inner, end - .019 / inner, start + .019 / inner, true)
  shape.closePath()
  const geo = slab(shape, height, b)
  const { position, uv } = geo.attributes
  for (let j = 0; j < uv.count; j++) {
    uv.setXY(j, .5 + position.getX(j) / (radius * step), (radius - position.getZ(j) + position.getY(j)) / (width + height))
  }
  for (let i = 0; i < count; i++) {
    const g = radial(parent, step * i, 0, bottom)
    part(g, geo, p.bronze[i % p.bronze.length])
    stud(g, p.brass, 0, .5 * height, radius - .002, .021)
    if (i % 3 === 0) {
      const bolt = part(g, new T.CylinderGeometry(.032, .034, .014, 6), p.brass, 0, height + .003, radius - width / 2)
      bolt.rotation.y = i
    }
  }
}

function pedestal(parent, p, r) {
  const foot = r * .68
  disc(parent, p.iron, foot - .014, .109, .168)
  disc(parent, p.iron, foot - .095, .47, .62)
  disc(parent, p.iron, foot + .055, .764, .115)
  disc(parent, p.iron, r - .022, .907, .133)
  disc(parent, p.darkOak, r - .045, .83, .047)
  band(parent, p.brass, foot - .032, .004, .052)
  hoop(parent, p, foot, .11, .042, .152, 18)
  band(parent, p.brass, foot - .038, .19, .22, .006)
  band(parent, p.bronze[0], foot + .066, .72, .802)
  band(parent, p.brass, r - .04, .808, .851, .01)

  const step = TAU / 24
  const radius = foot - .06
  for (let i = 0; i < 24; i++) {
    const g = radial(parent, step * i, 0)
    if (i % 3 === 0) {
      block(g, p.iron, 0, .47, radius - .02, .21, .5, .094, .018)
      block(g, p.bronze[1], 0, .37, radius + .031, .156, .2, .028, .01)
      for (let j = 0; j < 3; j++) {
        block(g, p.amber, 0, .324 + .045 * j, radius + .049, .098, .019, .009)
      }
      stud(g, p.brass, 0, .632, radius + .027, .023)
    } else {
      turned(g, p.oak[i % 2], [[radius - .045, .208], [radius, .232], [radius, .689], [radius - .045, .718]], 4, -step / 2 + .007, step - .014)
      stud(g, p.bronze[2], 0, .264, radius, .021)
    }
  }
}

function projector(parent, p, r, color) {
  const radius = .78 * r
  const signal = new T.MeshBasicMaterial({ color })
  // Only the outer lens and inset light rise above the playing surface.
  turned(parent, p.iron, [[radius + .033, TOP - .018], [radius + .033, TOP + .005], [radius + .02, TOP + .016], [radius, TOP + .016], [radius, TOP]])
  turned(parent, signal, [[radius + .016, TOP + .017], [radius + .002, TOP + .017]])
  for (let k = 0; k < 8; k++) {
    const g = radial(parent, (k + .5) * TAU / 8, radius + .028, TOP)
    block(g, p.bronze[0], 0, .014, 0, .12, .044, .054, .009)
    block(g, signal, 0, .037, 0, .064, .005, .018)
  }
}

// Retain subdivisions across the broad centre of each padded face, then
// bend the rounded box, including its normals, around the occupant.
function backrest(w, h, d, fillet) {
  const geo = new T.BoxGeometry(w, h, d, 12, 8, 4)
  const {position, normal} = geo.attributes
  const point = new T.Vector3(), centre = new T.Vector3(), n = new T.Vector3()
  const high = new T.Vector3(w/2 - fillet, h/2 - fillet, d/2 - fillet)
  const low = high.clone().negate()
  function distance(u, half, divisions) {
    const span = divisions / 2 - 2
    const index = Math.abs(u) / half * divisions / 2
    return Math.sign(u) * (index < span ? index / span * (half - fillet) : half - fillet + (index - span) * fillet / 2)
  }
  for (let i = 0; i < position.count; i++) {
    point.set(distance(position.getX(i), w/2, 12), distance(position.getY(i), h/2, 8), distance(position.getZ(i), d/2, 4))
    centre.copy(point).clamp(low, high)
    n.subVectors(point, centre).normalize()
    const {x, y, z} = point.copy(centre).addScaledVector(n, fillet)
    position.setXYZ(i, x * (1 + y * .19), y - x*x * .18, z - x*x * .32)
    n.x = (n.x + x * (.36 * n.y + .64 * n.z)) / (1 + .19 * y + .19 * .36 * x*x)
    n.y -= .19 * x * n.x
    n.normalize()
    normal.setXYZ(i, n.x, n.y, n.z)
  }
  return geo
}

function chair(g, p, shade, feet) {
  shade(g, 0, .009, 0, 1.25, 1.19, .56)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = node(g, sx * .37, .006, sz * .333)
      leg.rotation.z = sx * .119
      leg.rotation.x = -sz * .134
      block(leg, p.darkOak, 0, .272, 0, .091, .519, .091, .011)
      block(leg, p.bronze[0], 0, .044, 0, .104, .083, .104, .008)
      block(leg, p.brass, 0, .091, 0, .102, .015, .102)
      block(leg, p.bronze[0], 0, .441, 0, .108, .056, .104, .009)
      feet.push(new T.Vector3(sx * .37, .012, sz * .333).applyMatrix4(g.matrix))
    }
    block(g, p.darkOak, sx * .345, .222, 0, .048, .064, .609, .008)
  }

  block(g, p.darkOak, 0, .513, 0, .777, .112, .716, .029)
  block(g, p.brass, 0, .56, 0, .771, .024, .718, .009)
  block(g, p.hide, 0, .624, -.021, .78, .151, .697, .068)
  block(g, p.welt, 0, .611, -.021, .788, .021, .702, .01)
  for (const sign of [-1, 1]) {
    for (const x of [-.316, 0, .316]) stud(g, p.brass, x, .511, sign * .358, .019)
  }

  const back = node(g, 0, .536, .304)
  back.rotation.x = .183
  function bowed(mat, y, z, w, h, d, b) {
    const key = [w, h, d, b].join('/')
    if (!p.backs.has(key)) p.backs.set(key, backrest(w, h, d, b))
    part(back, p.backs.get(key), mat, 0, y, z)
  }
  bowed(p.darkOak, .435, .02, .791, .863, .117, .054)
  bowed(p.hide, .466, -.04, .79, .837, .183, .088)
  bowed(p.welt, .462, -.01, .803, .853, .031, .015)
  bowed(p.hide, .45, .066, .691, .746, .06, .029)
  for (const side of [-1, 1]) {
    block(back, p.bronze[1], .318 * side, .079, .046, .066, .172, .046, .012)
    for (let i = 0; i <= 4; i++) {
      const h = .106 + i * .17
      const x = (.317 + .069 * (h - .45)) * side
      stud(back, p.brass, x, h, .066, .015)
      stud(back, p.brass, x, h, -.149, .015)
    }
  }
}

function tankard(g, p) {
  disc(g, p.darkOak, .129, .008, .016, 24)
  turned(g, p.pewter, [
    [.09, .016], [.105, .025], [.104, .047], [.083, .066], [.087, .223],
    [.096, .247], [.096, .258], [.079, .258], [.078, .196]
  ], 20)
  turned(g, p.brass, [[.099, .032], [.11, .037], [.108, .052], [.094, .056]], 20)
  turned(g, p.brass, [[.088, .222], [.095, .231], [.095, .237], [.089, .24]], 20)
  disc(g, p.brew, .079, .225, .013, 20)
  const handle = part(g, new T.TorusGeometry(.069, .014, 6, 16, PI), p.brass, .073, .146, 0)
  handle.rotation.z = -PI / 2
}

function flask(g, p) {
  turned(g, p.crockery, [
    [.09, 0], [.105, .018], [.122, .093], [.119, .17], [.093, .222],
    [.052, .262], [.046, .311], [.056, .326], [.056, .345], [.033, .345], [.033, .31]
  ], 20)
  disc(g, p.oak[2], .035, .343, .047, 12)
  turned(g, p.brass, [[.12, .116], [.125, .12], [.124, .136], [.12, .14]], 20)
  turned(g, p.brass, [[.043, .294], [.053, .3], [.053, .312], [.042, .318]], 20)
  const handle = part(g, new T.TorusGeometry(.071, .016, 6, 16, PI * 1.13), p.crockery, .081, .204, 0)
  handle.rotation.z = -PI / 2
  handle.scale.y = 1.23
}

// A cloth tab turns over the rail and drops to a point. Gold selvages follow
// the folds instead of hovering on a separate flat plane.
function pennant(g, p) {
  const path = [[-.126, .021], [-.05, .023], [-.004, .022], [.022, -.014], [.034, -.092], [.036, -.224], [.038, -.318], [.042, -.39]]
  const nx = 18, ny = path.length - 1
  const positions = [], uv = [], indices = []
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = i / nx - .5
      const [z, y] = path[j]
      const fold = (.021 * sin(17 * x) + .011 * sin(34 * x + j * .23)) * j / ny
      const tail = .147 * Math.max(0, j - ny + 1) * (1 - 2 * Math.abs(x))
      positions.push(.446*x, y - tail, z + fold)
      uv.push(x + .5, 1 - j / ny)
      if (j < ny && i < nx) {
        const a = j * (nx + 1) + i, b = a + nx + 1
        indices.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  part(g, geo, p.cloth)
  for (const i of [1, nx - 1]) {
    const points = path.map((_, j) => new T.Vector3().fromBufferAttribute(geo.attributes.position, j * (nx + 1) + i))
    part(g, new T.TubeGeometry(new T.CatmullRomCurve3(points), 16, .009, 5), p.brass)
  }
  block(g, p.bronze[1], 0, .031, -.094, .471, .031, .056, .01)
  for (const x of [-.182, .182]) stud(g, p.brass, x, .034, -.065, .019)
}

// Both the chair and the occupant use this frame. Local +Z points to the backrest.
export function seatFrame(table,i,occupied=false){
  const seats=table.kind==='duel'?2:4
  const angle=table.turn+i*TAU/seats
  const d=table.r+(occupied ? .73 : i===0 ? .666 : .47)
  const yaw=angle+(occupied ? .043*sin(2.7*i+table.turn) : i===0 ? .18 : .046*sin(2.7*i+table.turn))
  return {x:d*sin(angle),z:d*cos(angle),yaw}
}
export async function buildTables(kit, tables, yieldIfBusy = async () => {}) {
  const { stage, wood, metal, leather, shade, batch } = kit
  const root = node(stage)
  root.name = 'Tavern tables and chairs'
  const p = {
    backs: new Map(),
    oak: [wood(0x925234), wood(0xa15e36), wood(0xbe7645), wood(0xa8653e), wood(0xb17149)],
    darkOak: wood(0x603528),
    bronze: [metal(0x996044), metal(0x704940), metal(0xb47752), metal(0x95664e)],
    brass: metal(0xe7ac5c), iron: metal(0x322b34), pewter: metal(0xdbcec1),
    hide: leather(0x9e2f2b), welt: leather(0xd17c49),
    amber: new T.MeshBasicMaterial({color: 0xffae3b}),
    brew: new T.MeshStandardMaterial({color: 0x9c4c0d, roughness: .14}),
    crockery: new T.MeshStandardMaterial({color: 0x275466, roughness: .22}),
    cloth: new T.MeshStandardMaterial({color: 0xb81d26, side: T.DoubleSide, roughness: .91})
  }
  const colors = { siege: 0x4dfbff, duel: 0xffa533, colony: 0xa0d678 }
  const feet = []
  for (const table of tables) {
    const {x, z, r, kind, turn}=table
    const g = node(root, x, 0, z)
    const empty = kind === 'empty'
    const rimWidth = empty ? .205 : .164
    const rimInner = r - rimWidth
    shade(g, 0, .007, 0, r * 2.45, r * 2.45, .89)
    pedestal(g, p, r)
    deck(node(g, 0, 0, 0, empty ? .15 : turn), p.oak, rimInner)
    hoop(g, p, r, rimWidth, .837, .198, r > 1.8 ? 30 : 24)
    turned(g, p.brass, [[rimInner + .023, TOP + .006], [rimInner + .011, TOP + .006]])
    turned(g, p.iron, [[r - .034, TOP + .006], [r - .044, TOP + .006]])
    if (!empty) projector(g, p, r, colors[kind])
    const seats = kind === 'duel' ? 2 : 4
    for (let i = 0; i < seats; i++) {
      const seated=kit.occupied?.get(table)?.has(i)
      const at=seatFrame(table,i,seated)
      const seat=node(g,at.x,0,at.z,at.yaw)
      if(seated){
        // The original sitting clip rests the boots high on a tavern stool.
        for(const side of [-1,1])block(seat,p.bronze[0],side*.322,.436,-.481,.056,.062,.47,.01)
        block(seat,p.darkOak,0,.463,-.60,.96,.053,.35,.012)
        block(seat,p.brass,0,.464,-.434,.971,.056,.022,.008)
      }
      seat.updateMatrix()
      const contacts = []
      chair(seat, p, shade, contacts)
      for (const pos of contacts) feet.push(pos.add(g.position))
    }
    if (!empty) {
      const drinks = kind === 'siege' ? [-1.36, 2.63, 1.35] : kind === 'duel' ? [-1.25, 1.85] : [2.57, .24]
      for (const [i, angle] of drinks.entries()) {
        const cup = radial(g, angle, r * .901, TOP + .006)
        cup.rotation.y += i % 2 ? PI + .09 : -.11
        shade(cup, 0, .002, 0, .4, .39, .75)
        tankard(cup, p)
      }
      if (kind === 'colony') flask(radial(g, 2.33, r * .9, TOP + .006), p)
      if (kind === 'siege') {
        // Use the gap between the two nearest chairs.
        const angle = turn + (Math.round(-turn / (PI / 2) - .5) + .5) * PI / 2
        pennant(radial(g, angle, r, TOP), p)
      }
    }
    await yieldIfBusy()
  }
  // Transparent contact patches are excluded from the opaque geometry batch.
  if (feet.length) {
    const spot = shade(root, 0, 0, 0, .26, .26, .78)
    const contacts = new T.InstancedMesh(spot.geometry, spot.material, feet.length)
    contacts.renderOrder = spot.renderOrder
    const local = new T.Matrix4().makeRotationX(-PI / 2)
    feet.forEach((pos, index) => contacts.setMatrixAt(index, local.setPosition(pos)))
    spot.removeFromParent()
    root.add(contacts)
  }
  batch(root)
  return root
}
