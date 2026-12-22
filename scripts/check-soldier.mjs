// node scripts/check-soldier.mjs [src/units/<id>.spec.json ...]
// Gate for the field renderer's rigid, indexed, tightly packed GLBs. The model
// exporter still owns fidelity comparisons with source meshes and animated poses.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync, readdirSync} from 'node:fs'
import {basename, isAbsolute, relative, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import ts from 'typescript'
import {checkVoiceSpec,checkVoiceDelivery,printVoiceReport} from './check-voices.mjs'
import {marauderSlots,podJoints} from '../src/presentation/models/marauder/rig.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const positive = n => Number.isFinite(n) && n > 0
const triple = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
const idPattern = /^[a-z][a-z0-9_-]*$/

function names(items, field) {
  assert(Array.isArray(items) && items.length && items.every(s => typeof s === 'string' && s.trim()), field)
  assert.equal(new Set(items).size, items.length, 'duplicate ' + field)
}

function projectFile(path, suffix) {
  assert(!isAbsolute(path) && !relative(root, resolve(root, path)).startsWith('..') && path.endsWith(suffix),
    'expected project-relative ' + suffix + ' path')
  return resolve(root, path)
}

export function checkSpec(spec) {
  const {id, name, version, simulation, abilities, model: m} = spec
  assert(typeof id === 'string' && idPattern.test(id), 'unit id')
  assert(typeof name === 'string' && /\p{Script=Han}/u.test(name), 'Chinese name')
  assert(Number.isInteger(version) && version > 0, 'version')
  projectFile(simulation.path, '.ts')
  names(simulation.exports, 'simulation exports')
  assert(Array.isArray(abilities), 'abilities')
  const keys = new Set(), actions = new Set()
  for (const a of abilities) {
    assert(typeof a.id === 'string' && idPattern.test(a.id) && !actions.has(a.id), 'ability id')
    assert(typeof a.hotkey === 'string' && /^[A-Z0-9]$/.test(a.hotkey) && !keys.has(a.hotkey), 'ability hotkey')
    keys.add(a.hotkey)
    actions.add(a.id)
  }
  checkVoiceSpec(spec)
  assert.deepEqual([m.unit, m.heightAxis, m.faceAxis], ['metre', '+Y', '+Z'], 'model axes')
  const {High, Low} = m.lods
  // Unmarked manifests retain the legacy two-asset contract. A missing High
  // must never silently convert an existing pair into a field-only model.
  const single = m.lodPolicy === 'low-only'
  assert(single || m.lodPolicy === undefined, 'unknown LOD policy')
  assert.deepEqual(Object.keys(m.lods).sort(), single ? ['Low'] : ['High', 'Low'], 'LOD inventory')
  const levels = single ? [Low] : [High, Low]
  for (const level of levels) projectFile(level.path, '.glb')
  if (!single) assert(High.path !== Low.path && High.maxTriangles > Low.maxTriangles, 'LOD ordering')
  for (const n of [...levels.map(l => l.maxTriangles), m.maxMeshes, m.maxMaterials, m.textureSize]) {
    assert(Number.isInteger(n) && n > 0, 'model budget')
  }
  names(m.teamChannels, 'teamChannels')
  names(m.anchors, 'anchors')
  names(Object.keys(m.clips), 'clips')
  assert(Object.values(m.clips).every(positive), 'clip duration')
  const {min, max, tolerance} = m.bounds
  assert(triple(min) && triple(max) && positive(tolerance) && min[1] === 0 &&
    min.every((n, i) => max[i] - n > tolerance), 'bind bounds')
}

// Only a direct-use lint, not a sandbox or a transitive dependency audit.
const ambient = new Set(['window', 'document', 'Date', 'performance', 'requestAnimationFrame',
  'setTimeout', 'setInterval', 'setImmediate'])

function checkPure(node, parent) {
  if (ts.isTypeNode(node)) return
  if (ts.isIdentifier(node) && ambient.has(node.text) && parent?.name !== node) {
    assert.fail('simulation cannot depend on ' + node.text)
  }
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    const field = node.name?.text ?? node.argumentExpression?.text
    const owner = node.expression.text
    if ((owner === 'Math' && field === 'random') || (owner === 'globalThis' && ambient.has(field))) {
      assert.fail('simulation cannot depend on ' + owner + '.' + field)
    }
  }
  ts.forEachChild(node, child => checkPure(child, node))
}

// Parse the TypeScript surface without executing the file named in the manifest.
export function checkSimulation({path, exports}, source) {
  const unit = ts.createSourceFile(path, source, ts.ScriptTarget.Latest)
  assert(!unit.parseDiagnostics.length, 'invalid TypeScript in ' + path)
  checkPure(unit)
  const exposed = new Set()
  for (const stmt of unit.statements) {
    if (ts.isExportDeclaration(stmt) && !stmt.isTypeOnly && stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
      for (const item of stmt.exportClause.elements) if (!item.isTypeOnly) exposed.add(item.name.text)
    }
    if (!stmt.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) continue
    if (stmt.modifiers.some(m => m.kind === ts.SyntaxKind.DefaultKeyword)) continue
    if (ts.isFunctionDeclaration(stmt) && stmt.body && stmt.name) exposed.add(stmt.name.text)
    if (ts.isVariableStatement(stmt)) {
      for (const d of stmt.declarationList.declarations) if (ts.isIdentifier(d.name)) exposed.add(d.name.text)
    }
  }
  for (const key of exports) assert(exposed.has(key), path + ' missing export ' + key)
}

function unpack(bytes) {
  assert(bytes.length >= 28 && bytes.toString('ascii', 0, 4) === 'glTF' && bytes.readUInt32LE(4) === 2 &&
    bytes.readUInt32LE(8) === bytes.length, 'GLB 2 header')
  const end = 20 + bytes.readUInt32LE(12)
  assert(end + 8 <= bytes.length && bytes.readUInt32LE(16) === 0x4e4f534a &&
    bytes.readUInt32LE(end + 4) === 0x004e4942 && end + 8 + bytes.readUInt32LE(end) === bytes.length, 'GLB chunks')
  const g = JSON.parse(bytes.toString('utf8', 20, end))
  const bin = bytes.subarray(end + 8)
  const size = g.buffers[0].byteLength
  assert(g.buffers.length === 1 && !g.buffers[0].uri && size <= bin.length && bin.length - size < 4, 'embedded buffer')
  function view(index) {
    const {buffer, byteOffset: start = 0, byteLength: length} = g.bufferViews[index]
    assert(buffer === 0 && start >= 0 && length > 0 && start + length <= size, 'buffer view bounds')
    return bin.subarray(start, start + length)
  }
  function values(index, type, indices = false) {
    const a = g.accessors[index]
    const ArrayType = indices ? {5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array}[a?.componentType] : Float32Array
    assert(a && ArrayType && (indices || a.componentType === 5126) && type === a.type &&
      Number.isInteger(a.count) && a.count > 0 && !a.sparse, 'invalid ' + type + ' accessor ' + index)
    const data = view(a.bufferView), offset = a.byteOffset ?? 0
    const width = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4}[type]
    const step = width * ArrayType.BYTES_PER_ELEMENT
    assert((g.bufferViews[a.bufferView].byteStride ?? step) === step &&
      offset >= 0 && offset + a.count * step <= data.length, 'packed accessor bounds')
    const result = new ArrayType(data.buffer, data.byteOffset + offset, width * a.count)
    if (!indices) assert(result.every(Number.isFinite), 'nonfinite values')
    return result
  }
  return {g, view, values}
}

// Column-major glTF TRS. Compute the bind AABB from real positions in scene
// space, not accessor min/max (which are mesh-local and may be stale).
function worldMatrix(parent, node) {
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1]
  const [a, b, c] = node.scale ?? [1, 1, 1]
  const local = node.matrix ?? [
    a*(1-2*y*y-2*z*z), a*2*(x*y+z*w), a*2*(x*z-y*w), 0,
    b*2*(x*y-z*w), b*(1-2*x*x-2*z*z), b*2*(y*z+x*w), 0,
    c*2*(x*z+y*w), c*2*(y*z-x*w), c*(1-2*x*x-2*y*y), 0,
    ...(node.translation ?? [0, 0, 0]), 1
  ]
  assert(local.length === 16 && local.every(Number.isFinite), 'node transform')
  if (!parent) return local
  return local.map((_, i) => {
    const row = i % 4, col = i - row
    return parent[row]*local[col] + parent[row+4]*local[col+1] +
      parent[row+8]*local[col+2] + parent[row+12]*local[col+3]
  })
}

function checkGeometry({g, values}, sceneRoot, model, level) {
  const min = [Infinity, Infinity, Infinity], max = min.map(n => -n)
  const seen = new Set(), materials = new Set()
  let triangles = 0, meshes = 0
  function visit(index, parent) {
    assert(g.nodes[index] && !seen.has(index), 'invalid scene tree')
    seen.add(index)
    const node = g.nodes[index], matrix = worldMatrix(parent, node)
    for (const child of node.children ?? []) visit(child, matrix)
    if (node.mesh === undefined) return
    for (const p of g.meshes[node.mesh].primitives) {
      assert((p.mode ?? 4) === 4 && g.materials[p.material], 'expected triangles with material')
      materials.add(g.materials[p.material])
      meshes++
      const attr = p.attributes, xyz = values(attr.POSITION, 'VEC3'), count = xyz.length / 3
      assert(values(attr.NORMAL, 'VEC3').length === xyz.length &&
        values(attr.COLOR_0, 'VEC3').length === xyz.length &&
        values(attr.TEXCOORD_0, 'VEC2').length === 2*count, 'vertex attribute count')
      const ix = values(p.indices, 'SCALAR', true)
      assert(ix.length % 3 === 0 && ix.every(n => n < count), 'triangle indices')
      triangles += ix.length / 3
      for (let i = 0; i < xyz.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          const v = matrix[k]*xyz[i] + matrix[k+4]*xyz[i+1] + matrix[k+8]*xyz[i+2] + matrix[k+12]
          min[k] = Math.min(v, min[k])
          max[k] = Math.max(v, max[k])
        }
      }
    }
  }
  visit(sceneRoot)
  assert.equal(seen.size, g.nodes.length, 'unreachable nodes')
  assert(meshes && meshes <= model.maxMeshes, 'mesh budget ' + meshes)
  assert(triangles <= model.lods[level].maxTriangles, 'triangle budget ' + triangles)
  const bounds = [...min, ...max], expected = [...model.bounds.min, ...model.bounds.max]
  assert(bounds.every((v, i) => Math.abs(v - expected[i]) <= model.bounds.tolerance), 'bind bounds ' + bounds)
  return {bounds, materials: [...materials], meshes, triangles}
}

function checkPalette({g, view}, materials, model, hash) {
  assert(g.materials.length <= model.maxMaterials, 'material budget')
  for (const name of model.teamChannels) assert(materials.some(m => m.name === name), 'unused team channel ' + name)
  const atlas = materials.find(m => m.pbrMetallicRoughness?.baseColorTexture)
  const pbr = atlas?.pbrMetallicRoughness
  const maps = [pbr?.baseColorTexture, pbr?.metallicRoughnessTexture, atlas?.normalTexture]
  const sources = maps.map(map => g.textures?.[map?.index]?.source)
  assert(sources.every(i => g.images?.[i]) && new Set(sources).size === 3 && g.images.length === 3, 'PBR atlas')
  for (const i of sources) {
    const image = g.images[i]
    assert(image.mimeType === 'image/png' && !image.uri, 'embedded PNG')
    const png = view(image.bufferView)
    assert(png.length > 24 && png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
      png.readUInt32BE(16) === model.textureSize && png.readUInt32BE(20) === model.textureSize, 'PNG dimensions')
    hash.update(png)
  }
  hash.update(JSON.stringify(g.materials))
}

function checkAnchors({g}, model) {
  for (const name of model.anchors) {
    const matches = g.nodes.filter(n => n.name === name)
    const dir = matches[0]?.extras?.fxDirection
    assert(matches.length === 1 && triple(dir) && Math.hypot(...dir) > 0, 'missing or invalid anchor ' + name)
  }
}

function checkMotion({g, values}, model, hash) {
  assert.deepEqual((g.animations ?? []).map(a => a.name).sort(), Object.keys(model.clips).sort(), 'clip names')
  for (const clip of g.animations) {
    let duration = 0
    hash.update(clip.name)
    for (const {sampler, target} of clip.channels) {
      const s = clip.samplers[sampler]
      const type = {translation: 'VEC3', rotation: 'VEC4', scale: 'VEC3'}[target.path]
      assert(g.nodes[target.node] && type && (s.interpolation ?? 'LINEAR') === 'LINEAR', 'animation target')
      const time = values(s.input, 'SCALAR'), output = values(s.output, type)
      assert(time[0] >= 0 && time.every((v, i) => !i || v > time[i-1]) &&
        time.length === g.accessors[s.output].count, 'animation keyframes')
      duration = Math.max(duration, time.at(-1))
      hash.update(JSON.stringify(target)).update(time).update(output)
    }
    assert(Math.abs(duration - model.clips[clip.name]) < 1e-5, clip.name + ' duration ' + duration)
  }
}

// On 02D the upgraded suit keeps the shoulder shells. Only the receivers
// (including their two liquid windows) are in the removable index suffix.
function checkMirrorPlates(values, p, meta, bind, panel) {
  const a = p.attributes, ix = values(p.indices, 'SCALAR', true)
  const {platedCount} = meta
  assert(meta.unarmouredIndices === undefined && Number.isInteger(platedCount) &&
    platedCount > 0 && platedCount < ix.length && platedCount % 3 === 0, '02D plated index range')
  assert.equal(meta.triangleCount, ix.length / 3, '02D triangle count')
  assert.equal(meta.vertexCount, bind.length / 3, '02D vertex count')
  assert(Number.isInteger(a._MIRROR), '02D missing _MIRROR')
  const mirror = values(a._MIRROR, 'VEC4'), pos = values(a.POSITION, 'VEC3')
  assert.equal(mirror.length, 4 * meta.vertexCount, '02D _MIRROR vertex count')
  const shoulders = new Set(), windows = new Set()
  let fixed = false, armour = false
  for (let i = 0; i < ix.length; i++) {
    const v = ix[i], j = 4*v, kind = mirror[j], side = mirror[j+1]
    const base = 4*ix[i - i%3]
    assert(kind === mirror[base] && side === mirror[base+1], '02D mixed mirror triangle')
    assert(kind === 0 || kind === 1 || kind === 2, '02D mirror material')
    if (!side) {
      assert(kind !== 2 && mirror[j+2] === 0 && mirror[j+3] === 0, '02D unassigned ripple')
      if (i < platedCount && kind === 0) fixed = true
      if (i < platedCount && kind === 1) armour = true
    } else {
      assert(kind !== 0 && side === Math.sign(pos[3*v]) &&
        meta.bindings[bind[3*v]] === 'BoneBack02', '02D shoulder side or joint')
      if (kind === 1) shoulders.add(side)
      else windows.add(side)
    }
    if (kind === 1) assert(i < platedCount, '02D mirror plate in receiver range')
    if (kind === 2) assert(i >= platedCount, '02D liquid window in plated range')
    if (kind !== 0) assert(panel[j+2] === 0, '02D mirror overlaps team paint, lamps or glass')
  }
  assert(shoulders.size === 2 && windows.size === 2, '02D needs both mirror shoulders and receivers')
  assert(fixed && armour, '02D needs ordinary and mirror armour regions')
}

function checkThorWalk(walk, hash) {
  assert(walk?.path === 'assets/placeholder-sc2/terran/models/thor.glb' &&
    walk.clip === 'Walk' && positive(walk.duration), '02D Thor Walk source')
  const file = unpack(readFileSync(projectFile(walk.path, '.glb')))
  // The donor also includes spells, firing and morphs. Only the selected
  // walk belongs to 02D. Reuse all the target, sample and duration checks.
  const animations = file.g.animations.filter(clip => clip.name === walk.clip)
  checkMotion({g: {...file.g, animations}, values: file.values}, {clips: {Walk: walk.duration}}, hash)
}

// All versions keep their own named shell and the full three external rigs.
function checkMarauderRig({g, values}, meta, model, hash) {
  const version = /^Marauder-(01B2|01B3|02D|03|04A)-Low\.glb$/.exec(basename(model.lods.Low.path))?.[1]
  assert(version && meta.variant === 'Marauder-' + version && model.lodPolicy === 'low-only' &&
    !g.animations?.length, 'external rig requires the matching Marauder field shell')
  assert.equal(g.nodes[g.scenes[g.scene ?? 0].nodes[0]].name, 'Marauder' + version, 'Marauder field node')
  const {bindings, unarmouredIndices, ports} = meta
  names(bindings, version + ' joint names')
  assert.deepEqual(ports.map(p => p.name), model.anchors, version + ' socket names')
  assert.deepEqual(ports.map(p => p.side), ['right', 'left'], version + ' firing sides')
  for (const port of ports) {
    const anchor = g.nodes.find(node => node.name === port.name)
    assert(bindings.includes(port.joint) && anchor.extras.joint === port.joint, version + ' socket joint')
    assert.deepEqual(anchor.translation, port.tip, version + ' socket position')
  }
  const p = g.meshes[0].primitives[0], a = p.attributes
  const bind = values(a._BIND, 'VEC3'), panel = values(a._PANEL, 'VEC4')
  const count = g.accessors[a.POSITION].count
  assert(bind.length === 3*count && panel.length === 4*count, version + ' surface attributes')
  assert(bind.every((v, i) => i%3 === 2 ? v >= 0 && v <= 1 :
    Number.isInteger(v) && v >= 0 && v < bindings.length), version + ' vertex bindings')
  assert(panel.some((v, i) => i%4 === 2 && v === 1), version + ' team mask')
  if (version === '02D' || version === '03' || version === '04A') {
    checkMirrorPlates(values, p, meta, bind, panel)
    if (version === '02D') checkThorWalk(model.externalRig.walk, hash)
    else if (version === '04A') {
      const {joints,tracks,guide,pod}=meta.mechanism
      assert.deepEqual(joints,podJoints,'04A extension joints')
      assert(joints.every(id=>bindings.includes(id)),'04A unbound mechanism')
      assert.deepEqual(ports.map(p=>p.joint),['PodR','PodL'],'04A dual cases')
      assert(pod.cells.length===4 && pod.cells.every(triple) &&
        new Set(pod.cells.map(p=>p.join(','))).size===4,'04A four distinct cells per case')
      assert([guide.laser,guide.grip,guide.aim,guide.elbow,guide.shoulder,guide.wrist,
        pod.hinge,pod.tip,pod.base,pod.open,pod.stowed].every(triple),'04A mounts')
      for (const k of ['pitch','raise','lower','lidOpen','lidClose']) {
        const curve=tracks[k]
        assert(curve.length>2 && curve[0]===0 && curve.at(-1)===1 &&
          curve.every(n=>Number.isFinite(n)&&n>=0&&n<=1),'04A missing or invalid '+k)
      }
      assert(tracks.breathe.length>2 && tracks.breathe.every(triple),'04A steady aim')
      hash.update(JSON.stringify(meta.mechanism))
    } else {
      assert.deepEqual(ports.map(p => p.joint), ['BoneForeArmR','BoneForeArmL'], '03 fist joints')
      assert(ports.every(p => p.tip[1] < .25 && Math.abs(p.tip[0]) > .4), '03 strike faces')
      assert(positive(model.clips.Walk), '03 base walk')
    }
  } else {
    assert(meta.platedCount === undefined && unarmouredIndices > 0 && unarmouredIndices % 3 === 0 &&
      unarmouredIndices < g.accessors[p.indices].count, version + ' detachable shoulders')
  }
  const {live, death, cut} = model.externalRig
  for (const source of [{path:live, clips:model.clips}, death, cut]) {
    const file = unpack(readFileSync(projectFile(source.path, '.glb')))
    const rig = file.g.skins[0]
    const bones = rig.joints.map(i => file.g.nodes[i])
    assert(file.g.accessors[rig.inverseBindMatrices].count === bones.length, version + ' inverse binds')
    assert.equal(bones.some(b => b.name === 'tanks'), source === cut, version + ' split rig')
    if (version === '04A') {
      const required=['BoneBack02',...(source===cut?['Mesh02','BoneShoulderR','BoneArmL','BoneForeArmL']:[])]
      assert(required.every(name=>bones.some(b=>b.name===name)),'04A missing host joint')
      marauderSlots([...bones,...podJoints.map(name=>({name}))],bindings,source===cut)
    } else marauderSlots(bones, bindings, source === cut)
    names(Object.keys(source.clips), version + ' tracks')
    assert(Object.values(source.clips).every(positive), version + ' track duration')
    checkMotion(file, source, hash)
  }
}

export function checkModel(bytes, model, level) {
  const file = unpack(bytes), {g} = file
  const roots = g.scenes[g.scene ?? 0].nodes
  assert.equal(roots.length, 1, 'single soldier root')
  const meta = g.nodes[roots[0]].extras
  assert.equal(meta?.level, level, 'LOD label')
  for (const field of ['unit', 'heightAxis', 'faceAxis', 'teamChannels']) {
    assert.deepEqual(meta[field], model[field], 'root ' + field)
  }
  const {materials, ...stats} = checkGeometry(file, roots[0], model, level)
  const hash = createHash('sha256')
  hash.update(JSON.stringify(g.nodes.map(({name, children, translation, rotation, scale, matrix, extras}) =>
    [name, children, translation, rotation, scale, matrix, extras?.fxDirection])))
  checkAnchors(file, model)
  if (model.externalRig) checkMarauderRig(file, meta, model, hash)
  else checkMotion(file, model, hash)
  checkPalette(file, materials, model, hash)
  return {...stats, signature: hash.digest('hex')}
}

export function checkPair(high, low, model) {
  assert(low.triangles < high.triangles, 'Low must reduce triangles')
  assert.equal(low.signature, high.signature, 'LOD rig, clips, palette or textures differ')
  assert(high.bounds.every((v, i) => Math.abs(v - low.bounds[i]) <= model.bounds.tolerance), 'LOD bounds mismatch')
}

function run(paths) {
  if (!paths.length) printVoiceReport(checkVoiceDelivery())
  const dir = resolve(root, 'src/units')
  if (!paths.length) paths = readdirSync(dir).filter(f => f.endsWith('.spec.json')).sort().map(f => resolve(dir, f))
  assert(paths.length, 'no soldier manifests')
  const ids = new Set()
  for (const path of paths) {
    const spec = JSON.parse(readFileSync(path, 'utf8')), m = spec.model
    checkSpec(spec)
    assert(!ids.has(spec.id) && basename(path) === spec.id + '.spec.json', 'unit id conflict ' + path)
    ids.add(spec.id)
    checkSimulation(spec.simulation, readFileSync(projectFile(spec.simulation.path, '.ts'), 'utf8'))
    function inspect(level) {
      const glb = projectFile(m.lods[level].path, '.glb')
      try { return checkModel(readFileSync(glb), m, level) }
      catch (err) { throw new Error(basename(glb) + ' — ' + err.message) }
    }
    const low = inspect('Low')
    if (m.lodPolicy === 'low-only') {
      assert.equal(spec.runtime?.geometry, m.lods.Low.path, 'runtime must use the declared Low')
      console.log(spec.id, spec.name, 'v' + spec.version, 'Low', low.triangles,
        'triangles,', low.meshes, 'meshes,', Object.keys(m.clips).join(', '))
      continue
    }
    const high = inspect('High')
    checkPair(high, low, m)
    console.log(spec.id, spec.name, 'v' + (m.version ?? spec.version),
      m.role === 'legacy-lod-pair' ? 'archived High/Low' : 'High/Low', high.triangles + '/' + low.triangles,
      'triangles,', high.meshes + '/' + low.meshes, 'meshes,', Object.keys(m.clips).join(', '))
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { run(process.argv.slice(2)) }
  catch (err) { console.error('Soldier check failed — ' + err.message); process.exitCode = 1 }
}
