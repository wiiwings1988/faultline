import assert from 'node:assert/strict'
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join} from 'node:path'
import test from 'node:test'
import {checkArchitecture} from '../scripts/check-architecture.mjs'

// Real on-disk fixtures exercise the same path and AST checks as the CLI.
function inspect(files) {
  const root = mkdtempSync(join(tmpdir(), 'faultline-layers-'))
  try {
    for (const [name, text] of Object.entries(files)) {
      const file = join(root, name)
      mkdirSync(dirname(file), {recursive: true})
      writeFileSync(file, text)
    }
    return checkArchitecture(root)
  } finally {
    rmSync(root, {recursive: true, force: true})
  }
}

test('entry connects worker and render adapters through types, pure queries and real assets', () => {
  const count = inspect({
    'src/main.ts': "import './presentation/scene.mjs'; import './platform/worker.ts'",
    'src/application/contracts.ts': "import type {Frame} from '../domain/shared.ts'",
    'src/platform/worker.ts': "import {Sim} from '../domain/sim.ts'; postMessage(new Sim())",
    'src/domain/shared.ts': "import {FIREBAT, type FirebatState} from '../units/firebat.ts'",
    'src/domain/sim.ts': "import {startPush} from '../units/firebat.ts'; export class Sim {}",
    'src/units/firebat.ts': 'export const fireProfile = x => Math.round(x.heat)',
    'src/presentation/scene.mjs': `
      import * as THREE from 'three'
      import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
      import {fireProfile as profile} from '../units/firebat.ts'
      import bytes from '../../assets/troops/low.glb'
      const later = import('./render.mjs')
    `,
    'src/presentation/render.mjs': 'const canvas = document.createElement("canvas")',
    'assets/troops/low.glb': 'fixture',
  })
  assert.equal(count, 8)
})

test('ambient state rejected in deterministic modules, ignoring comments, fields and strings', () => {
  const src = 'src/domain/rules.ts'
  inspect({[src]: `// Date.now(), import('three')
    const label = "document.body and Math.random()"
    const record = {window: 8}
    const distance = Math.sqrt(record.window * record.window + 4 * 4)
  `})
  for (const input of ['document.body', 'new Worker(url)', 'Math.random()', "Math['random']()",
    'Math.hypot(3, 4)', "Math['hypot'](3, 4)",
    'const {random} = Math', 'performance.now()', 'new Date()', 'setTimeout(tick, 50)',
    'crypto.getRandomValues(bytes)', 'globalThis.location', 'type View = HTMLCanvasElement']) {
    assert.throws(() => inspect({[src]: input}), /rules.ts:1:\d+ forbidden ambient/, input)
  }
  for (const dir of ['units', 'application']) {
    assert.throws(() => inspect({['src/' + dir + '/a.mjs']: 'window.location'}), /ambient/)
  }
})

test('presentation cannot access simulation, worker or mutation APIs through aliases or barrels', () => {
  const view = 'src/presentation/view.ts'
  for (const statement of [
    "import {Sim} from '../domain/sim.ts'",
    "type Sim = import('../domain/sim.ts').Sim",
    "import {stepFirebat as advance} from '../units/firebat.ts'",
    "export {startPush as fireProfile} from '../units/firebat.ts'",
    "export * from '../units/firebat.ts'",
    "import * as actor from '../units/firebat.ts'",
    "import('../units/firebat.ts')",
    "import '../platform/worker.ts'",
    'const link = new Worker(url)',
    'new window.Worker(url)',
    "globalThis['postMessage'](payload)",
  ]) {
    assert.throws(() => inspect({[view]: statement}), /forbidden/, statement)
  }
  assert.throws(() => inspect({'src/domain/shared.ts': "export * from './sim.ts'"}), /forbidden/)
})

test('layers block reversed dependencies, package indirection and runtime imports', () => {
  for (const [file, text] of Object.entries({
    'domain/sim.ts': "import '../application/commands.ts'",
    'domain/actor.ts': "import {Mesh} from 'three'",
    'application/ui.ts': "import '../presentation/hud.ts'",
    'platform/worker.ts': "import '../presentation/render.mjs'",
    'units/hero.ts': "import 'node:fs'",
    'presentation/lazy.mjs': 'import(extension)',
    'presentation/view.mjs': "require('./effect.mjs')",
    'presentation/a.ts': "import X = require('./b.ts')",
  })) {
    assert.throws(() => inspect({['src/' + file]: text}), /forbidden|literal|ESM/, text)
  }
})

test('non-source experiments and archives never become runtime dependencies', () => {
  for (const folder of ['archive', 'tmp', 'experiments', 'out']) {
    const path = folder + '/test.mjs'
    assert.throws(() => inspect({'src/main.ts': "import '../" + path + "'", [path]: ''}), /forbidden/)
  }
  assert.throws(() => inspect({'src/old.ts': ''}), /unknown source layer/)
  assert.throws(() => inspect({'src/entry/bootstrap.ts': ''}), /unknown source layer/)
  assert.throws(() => inspect({'src/domain/rules.ts': 'let x = ;'}), /rules.ts:1:/)
  assert.throws(() => inspect({'src/presentation/a.mjs': "import '../../assets/missing.glb'"}),
    /missing or redirected dependency: assets\/missing.glb/)
})

test('cycle diagnostics identify the chain, including type imports and dynamic imports', () => {
  assert.throws(() => inspect({
    'src/presentation/a.ts': "import type {View} from './b.ts'",
    'src/presentation/b.ts': "import('./c.mjs')",
    'src/presentation/c.mjs': "export * from './a.ts'",
  }), /dependency cycle: .*a.ts -> .*b.ts -> .*c.mjs -> .*a.ts/)
})

const stage = 'src/presentation/stage/'
const surface = stage + 'environment/'

test('stage may mount the public surface and own its loop, while the surface may paint textures', () => {
  for (const entry of ['index.mjs', 'index.ts']) {
    inspect({
      [stage + 'index.mjs']: `import './environment/${entry}'; requestAnimationFrame(draw)`,
      [surface + entry]: "export * from './ground.ts'",
      [surface + 'ground.ts']: `
        import * as T from 'three'
        import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
        import {W} from '../../../domain/shared.ts'
        import type {Rect} from '../../../application/contracts.ts'
        import {type HudView} from '../../../application/contracts.ts'
        import pixels from '../../../../assets/environment/basalt/01/ground.png'
        // new T.WebGLRenderer(); requestAnimationFrame(draw)
        const shader = 'performance.now(); setTimeout(draw); new Clock()'
        const canvas = document.createElement('canvas')
        canvas.getContext('2d').fillRect(0, 0, W, 8)
        const map = new T.CanvasTexture(canvas)
        const target = new T.WebGLRenderTarget(128, 128)
        const view = (camera:T.OrthographicCamera) => new T.CameraHelper(camera)
      `,
      'src/domain/shared.ts': 'export const W=2560',
      'src/application/contracts.ts': 'export type Rect={}; export type HudView={}',
      'assets/environment/basalt/01/ground.png': 'fixture',
    })
  }
})

test('only the stage may import the surface entry, and cannot bypass it or re-export it', () => {
  for (const [source, text] of [
    ['src/main.ts', "import './presentation/stage/environment/index.ts'"],
    ['src/presentation/hud/view.ts', "import('../stage/environment/index.mjs')"],
    [stage + 'range.mjs', "import './environment/ground.mjs'"],
    [stage + 'index.mjs', "export * from './environment/index.mjs'"],
  ]) assert.throws(() => inspect({[source]: text}), /forbidden dependency/, text)
})

test('surface modules never reach into stage internals, gameplay, other views or unrelated assets', () => {
  for (const text of [
    "import '../camera.mjs'",
    "import '../../hud/index.ts'",
    "import '../../models/firebat/index.mjs'",
    "import '../../../domain/sim.ts'",
    "import {fireProfile} from '../../../units/firebat.ts'",
    "import {HudView} from '../../../application/contracts.ts'",
    "import('../../../application/contracts.ts')",
    "import '../../../../assets/units/model.glb'",
  ]) assert.throws(() => inspect({[surface + 'index.mjs']: text}), /forbidden dependency/, text)
})

test('surface receives the stage renderer, camera and simulation time', () => {
  for (const text of [
    'new T.WebGLRenderer()',
    "import {WebGLRenderer as Renderer} from 'three'; new Renderer()",
    'new OrthographicCamera()', "new T['PerspectiveCamera']()",
    'new T.Clock()', 'new Timer()', 'performance.now()', 'window.performance.now()',
    'Date.now()', 'new Date()', 'requestAnimationFrame(draw)', 'window.setTimeout(draw, 8)',
    "globalThis['setInterval'](draw, 20)", 'renderer.setAnimationLoop(draw)',
  ]) assert.throws(() => inspect({[surface + 'terrain/flow.mjs']: text}), /must use the stage/, text)
})
