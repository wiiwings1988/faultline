// Static dependency and ambient-input lint for the shipping code, not a sandbox.
// Parse every module, including code outside the current entry point's bundle.
import {readdirSync, readFileSync, realpathSync, statSync} from 'node:fs'
import {join, posix, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import ts from 'typescript'

const code = /\.[cm]?[jt]sx?$/
const pure = new Set(['domain', 'units', 'application'])
const layers = new Set([...pure, 'presentation', 'platform'])
const ports = 'src/application/contracts.ts'
const shared = 'src/domain/shared.ts'
const stage = 'src/presentation/stage/'
const environment = stage + 'environment/'
const environmentEntry = new Set([environment + 'index.mjs', environment + 'index.ts'])
// Outside the rules, grant named access only to data, queries and types.
const queries = new Map([
  ['src/units/det-math.ts', new Set([
    'DET_PI', 'DET_TWO_PI', 'DET_HALF_PI', 'DET_QUARTER_PI', 'DET_SQRT2',
    'detSin', 'detCos', 'detAtan2', 'detHypot', 'quantizeNetNumber', 'hashMix', 'hashStr',
  ])],
  ['src/units/ghost.ts', new Set(['GHOST','ghostDirection','inGhostSector'])],
  ['src/units/missile-pods.ts', new Set(['MISSILE_PODS'])],
  ['src/units/anvil.ts', new Set(['ANVIL'])],
  ['src/units/firebat.ts', new Set(['FIREBAT', 'fireProfile', 'groupPushYaw', 'inFlame'])],
  ['src/units/wc3-catalog.ts', new Set([
    'WC3_UNIT_SPECS', 'WC3_ROSTERS', 'WC3_DEPENDENCIES', 'WC3_RACES', 'isWc3Kind', 'isWc3Race', 'isWispBuilding',
    'WC3_UPGRADES', 'WC3_ABILITIES', 'WC3_ITEMS',
  ])],
  ['src/units/wc3-footprints.ts', new Set(['WC3_FOOTPRINTS'])],
  ['src/units/wc3-types.ts', new Set()],
  ['src/units/sc-hero-catalog.ts', new Set([
    'SC_HERO_ALL_SPECS', 'SC_HERO_FACILITIES', 'isScHeroKind', 'isScFacilityKind', 'scHeroBuildingsFor', 'scHeroTrainList',
  ])],
  ['src/units/crosscraft-map-types.ts', new Set()],
  ['src/units/wc3-ugc-types.ts', new Set()],
  ['src/units/sc2-terran.ts', new Set([
    'FACTIONS', 'presentationRace',
    'SC2_SCALE', 'SC2_TERRAN_KINDS', 'SC2_TERRAN_STATS', 'SC2_UPGRADES',
    'SC2_ABILITIES', 'isSc2Kind', 'isSc2TerranUnit', 'isSc2TerranBuilding',
    'isSc2ZergKind', 'isSc2ProtossKind', 'isSc2WorkerKind', 'sc2RaceForKind',
    'sc2TrainList', 'sc2BuildList', 'sc2ResearchList', 'sc2UnitAbilities',
    'wcEvolutionCost', 'missingResearch', 'sc2PrereqMet', 'sc2ModelKeyForEntity', 'sc2VoiceKeyForKind',
  ])],
  ['src/units/sc2-gamedata.generated.ts', new Set([
    'SC2_FASTER', 'SC2_GRID_SCALE', 'SC2_GAMEDATA',
    'sc2DataUnitForKind', 'isSc2DataDrivenKind', 'sc2DataActorForKind', 'sc2AttackActorForWeapon',
  ])],
])

function layer(file) {
  if (file === 'src/main.ts' || file === 'src/assets.d.ts') return 'entry'
  const name = file.split('/')[1]
  return layers.has(name) ? name : undefined
}

function namedQueries(node, allowed) {
  const clause = ts.isImportDeclaration(node) ? node.importClause : node
  if (!clause || clause.name) return false
  const names = clause.namedBindings ?? clause.exportClause
  return names && (ts.isNamedImports(names) || ts.isNamedExports(names)) &&
    names.elements.every(item => clause.isTypeOnly || item.isTypeOnly ||
      allowed.has((item.propertyName ?? item.name).text))
}

function typeOnly(node) {
  if (ts.isImportTypeNode(node)) return !node.isTypeOf
  const clause = ts.isImportDeclaration(node) ? node.importClause : node
  if (clause?.isTypeOnly) return true
  const items = clause?.namedBindings?.elements ?? clause?.exportClause?.elements
  return !clause?.name && items?.length && items.every(item => item.isTypeOnly)
}

function permits(source, target, node) {
  const from = layer(source)
  // The stage owns the surface. Even the composition root cannot reach inside it.
  if (source.startsWith(environment)) {
    return (target.startsWith(environment) && code.test(target)) ||
      (target.startsWith('assets/environment/') && !code.test(target)) ||
      target === shared || (target === ports && typeOnly(node))
  }
  if (target.startsWith(environment)) {
    return source.startsWith(stage) && environmentEntry.has(target) && !ts.isExportDeclaration(node)
  }
  if (target.startsWith('assets/')) return from === 'presentation' && !code.test(target)
  if (!target.startsWith('src/') || !code.test(target)) return false
  const to = layer(target)
  if (from === 'entry') return true
  if (source === shared || from === 'application' || from === 'presentation') {
    if (queries.has(target)) return typeOnly(node) || namedQueries(node, queries.get(target))
    if (source === shared) return false // public rule data must not re-export Sim or commands
    return from === to || target === shared || target === ports
  }
  if (from === 'platform') return to === 'platform' || to === 'domain' || target === ports
  return from === to || (from === 'domain' && to === 'units') || target === shared
}

const transport = new Set(['Worker', 'SharedWorker', 'importScripts', 'postMessage', 'WORKER_CODE', 'LOAD_CHUNK'])
const ambient = new Set([
  ...transport, 'window', 'self', 'globalThis', 'global', 'process', 'document', 'navigator',
  'Date', 'performance', 'crypto', 'requestAnimationFrame', 'setInterval', 'setTimeout',
  'setImmediate', 'fetch', 'WebSocket', 'localStorage', 'sessionStorage', 'Image', 'Audio',
  'OffscreenCanvas', 'AudioContext', 'EventTarget', 'Event', 'Document', 'Window', 'Node',
  'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'WheelEvent', 'Element', 'THREE',
])

const nonDetMath = new Set(['random', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'hypot', 'exp', 'log', 'log10', 'log2', 'pow', 'sinh', 'cosh', 'tanh'])

function forbidden(node, group) {
  if (group === 'presentation' && (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))) {
    const field = node.name?.text ?? node.argumentExpression?.text
    return ['window', 'self', 'globalThis'].includes(node.expression.text) && transport.has(field)
  }
  if (!ts.isIdentifier(node)) return false
  const {parent, text} = node
  // A field label such as entity.worker does not read a global.
  if (parent.name === node && !ts.isShorthandPropertyAssignment(parent)) return false
  if (text === 'require' || text === 'eval' || text === 'Function') return true
  if (group === 'presentation') return transport.has(text)
  if (!pure.has(group)) return false
  if (text === 'Math') {
    // Disallow extracting Math to an alias, random sources, or cross-engine non-deterministic transcendentals in domain/units.
    const field = ts.isPropertyAccessExpression(parent) ? parent.name.text :
      ts.isElementAccessExpression(parent) && ts.isStringLiteralLike(parent.argumentExpression)
        ? parent.argumentExpression.text : undefined
    if (!field || field === 'random') return true
    if ((group === 'domain' || group === 'units') && nonDetMath.has(field)) return true
    return false
  }
  return ambient.has(text) || /^(HTML|WebGL|Canvas|GPU|DOM)[A-Z]/.test(text)
}

// Only check explicit allocations/calls. A camera parameter, a texture canvas or
// a shader string containing "Clock" is not an attempt to own the stage loop.
const stageObjects = new Set(['WebGLRenderer', 'WebGPURenderer', 'Camera', 'OrthographicCamera',
  'PerspectiveCamera', 'Clock', 'Timer', 'Date'])
const timers = new Set(['requestAnimationFrame', 'setInterval', 'setTimeout', 'setImmediate', 'Date'])
function member(expr) {
  if (ts.isIdentifier(expr)) return expr.text
  if (ts.isPropertyAccessExpression(expr)) return expr.name.text
  if (ts.isElementAccessExpression(expr) && ts.isStringLiteralLike(expr.argumentExpression)) {
    return expr.argumentExpression.text
  }
}

function environmentGuard(source) {
  const constructors = new Set(stageObjects)
  for (const stmt of source.statements) {
    if (!ts.isImportDeclaration(stmt) || !stmt.moduleSpecifier.text?.startsWith('three')) continue
    for (const item of stmt.importClause?.namedBindings?.elements ?? []) {
      if (stageObjects.has(item.propertyName?.text)) constructors.add(item.name.text)
    }
  }
  return node => {
    if (!ts.isNewExpression(node) && !ts.isCallExpression(node)) return false
    const callee = ts.skipOuterExpressions(node.expression)
    const name = member(callee)
    if (ts.isNewExpression(node)) return constructors.has(name)
    const owner = callee.expression && member(ts.skipOuterExpressions(callee.expression))
    return name === 'setAnimationLoop' ||
      (name === 'now' && (owner === 'Date' || owner === 'performance')) ||
      (timers.has(name) && (ts.isIdentifier(callee) || ['window','globalThis','self'].includes(owner)))
  }
}

class ModuleGraph {
  edges = new Map()
  errors = []
  constructor(root) {
    this.root = realpathSync(root)
  }

  inspect(file) {
    const origin = layer(file)
    if (!origin) this.errors.push(file + ': unknown source layer')
    const source = ts.createSourceFile(file, readFileSync(join(this.root, file), 'utf8'),
      ts.ScriptTarget.Latest, true)
    const location = pos => {
      const {line, character} = source.getLineAndCharacterOfPosition(pos)
      return file + ':' + (line + 1) + ':' + (character + 1)
    }
    for (const d of source.parseDiagnostics) {
      this.errors.push(location(d.start) + ' ' + ts.flattenDiagnosticMessageText(d.messageText, ' '))
    }
    this.edges.set(file, new Set())
    const ownsStage = file.startsWith(environment) ? environmentGuard(source) : undefined
    const visit = node => {
      const fail = message => this.errors.push(location(node.getStart(source)) + ' ' + message)
      if (forbidden(node, origin)) fail('forbidden ambient dependency: ' + node.getText(source))
      if (ownsStage?.(node)) fail('environment must use the stage renderer, camera and clock')
      if (ts.isImportEqualsDeclaration(node)) fail('use explicit ESM imports')
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
        this.link(file, node, node.moduleSpecifier, fail)
      } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        this.link(file, node, node.arguments[0], fail)
      } else if (ts.isImportTypeNode(node)) {
        this.link(file, node, node.argument.literal, fail)
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }

  link(file, node, spec, fail) {
    if (!spec || !ts.isStringLiteralLike(spec)) return fail('import path must be a literal')
    const name = spec.text
    if (!/^\.{1,2}\//.test(name) || name.includes('\\')) {
      if (layer(file) === 'presentation' && (
          name === 'three' || name === 'three/webgpu' || name === 'three/tsl' ||
          name === '@pmndrs/upscaler' ||
          (/^@pmndrs\/upscaler\//.test(name) && posix.normalize(name) === name) ||
          (/^three\/(addons|examples\/jsm)\//.test(name) && posix.normalize(name) === name))) return
      return fail('forbidden package or absolute import: ' + name)
    }
    const target = posix.join(posix.dirname(file), name)
    if (!permits(file, target, node)) return fail('forbidden dependency: ' + node.getText())
    const path = join(this.root, target)
    if (!statSync(path, {throwIfNoEntry: false})?.isFile() || realpathSync(path) !== path) {
      return fail('missing or redirected dependency: ' + target)
    }
    if (code.test(target)) this.edges.get(file).add(target)
  }

  checkCycles() {
    const done = new Set(), stack = []
    const visit = file => {
      if (done.has(file)) return
      const at = stack.indexOf(file)
      if (at !== -1) {
        this.errors.push('dependency cycle: ' + [...stack.slice(at), file].join(' -> '))
        return
      }
      stack.push(file)
      for (const next of this.edges.get(file) ?? []) visit(next)
      stack.pop()
      done.add(file)
    }
    for (const file of this.edges.keys()) visit(file)
  }
}

export function checkArchitecture(root = fileURLToPath(new URL('../', import.meta.url))) {
  const graph = new ModuleGraph(root)
  const walk = dir => {
    for (const entry of readdirSync(join(root, dir), {withFileTypes: true})) {
      const path = dir + '/' + entry.name
      if (entry.isSymbolicLink()) graph.errors.push(path + ': source link is not portable')
      else if (entry.isDirectory()) walk(path)
      else if (code.test(path)) graph.inspect(path)
    }
  }
  walk('src')
  graph.checkCycles()
  if (graph.errors.length) throw new Error(graph.errors.join('\n'))
  return graph.edges.size
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log('Architecture OK ·', checkArchitecture(), 'source modules')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
