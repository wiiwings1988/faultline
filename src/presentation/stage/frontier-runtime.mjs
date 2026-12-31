import * as T from 'three'
import {Stage} from './index.mjs'
import {FrontierPlaceholderFactory} from '../models/frontier-placeholder.mjs'
import {frontierGuide} from '../ui/frontier-guide.mjs'
import {isUiHover} from '../ui/shared/audio.ts'

const SAVE_KEY = 'sc3.frontier.save.v1'
const TABS = [
  {id: 'industry', label: '工业·军工', keys: ['mine', 'factory', 'metalmine', 'smelter', 'biomed', 'armory', 'barracks']},
  {id: 'civic', label: '民生·能源', keys: ['habitat', 'circulation', 'water', 'clinic', 'powerplant', 'wind', 'battery']},
  {id: 'defense', label: '城防工事', keys: ['wall', 'gate', 'turret']},
]
const STATES = {construction: '施工', running: '运转', waiting: '等候', idle: '待工', ruined: '损毁'}
const SHIPS = {away: '航班在途', approach: '接近基地', landed: '接驳卸载', depart: '航班离港'}
const WAVE_LABELS = {
  prepare: '安全筹备期',
  warning: '虫潮来袭预警',
  assault: '虫潮出击中',
  combat: '防线激战中',
  cleanup: '清剿残敌',
  recovery: '战后恢复期',
  defeat: '防线失守',
}
const ROLE_NAMES = {hero: '远征队长(英雄)', marine: '机枪兵', firebat: '火蝠', medic: '医疗兵'}
const ENEMY_NAMES = {runner: '轻型突进群', breacher: '重型破障虫', spitter: '远程酸液虫'}
const fmt = value => Number.isFinite(value) ? Number(value.toFixed(1)).toLocaleString('zh-CN') : '—'
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const SHARED_FX_RING_GEO = new T.RingGeometry(12, 18, 32).rotateX(-Math.PI / 2)
SHARED_FX_RING_GEO.userData.shared = true
const SHARED_FX_PUFF_GEO = new T.IcosahedronGeometry(6, 0)
SHARED_FX_PUFF_GEO.userData.shared = true

function emptyStageFrame(tick, map) {
  return {tick, entities: [], fx: [], money: 0, pop: 0, cap: 0, kills: 0, winner: null, map}
}

function terrainRing(center, radius, color, heightAt) {
  const base = heightAt(center.x, center.y)
  const points = Array.from({length: 65}, (_, i) => {
    const a = (i % 64) / 64 * Math.PI * 2, x = Math.cos(a) * radius, z = Math.sin(a) * radius
    return new T.Vector3(x, heightAt(center.x + x, center.y + z) - base + 1.4, z)
  })
  return new T.Line(
    new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({color, transparent: true, opacity: .78, depthWrite: false}),
  )
}

function footprintContact(building, heightAt) {
  const base = heightAt(building.x, building.y), w = building.width / 2, d = building.height / 2
  const xyz = [], rgba = [], indices = []
  for (const [margin, alpha] of [[-2, .44], [0, .32], [6, 0]]) {
    const a = w + margin, b = d + margin, cut = Math.min(5, a * .2, b * .2)
    const outline = [
      [-a + cut, -b], [a - cut, -b], [a, -b + cut], [a, b - cut],
      [a - cut, b], [-a + cut, b], [-a, b - cut], [-a, -b + cut],
    ]
    for (const [x, z] of outline) {
      xyz.push(x, heightAt(building.x + x, building.y + z) - base + .16, z)
      rgba.push(1, 1, 1, alpha)
    }
  }
  for (let ring = 0; ring < 2; ring++) {
    for (let i = 0; i < 8; i++) {
      const a = ring * 8 + i, b = ring * 8 + (i + 1) % 8
      indices.push(a, b, b + 8, a, b + 8, a + 8)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(rgba, 4))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({
    color: 0x261f18, vertexColors: true, transparent: true, depthWrite: false,
    side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }))
  mesh.name = 'frontier.foundation-contact'
  return mesh
}

function makeGhost(group) {
  const geometry = new T.PlaneGeometry(1, 1, 3, 3).rotateX(-Math.PI / 2)
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({
    color: 0x9ce5bc, opacity: .30, transparent: true, depthWrite: false, side: T.DoubleSide,
  }))
  mesh.visible = false
  group.add(mesh)
  const border = new T.Line(new T.BufferGeometry().setFromPoints([
    new T.Vector3(-.5, 0, -.5), new T.Vector3(.5, 0, -.5),
    new T.Vector3(.5, 0, .5), new T.Vector3(-.5, 0, .5),
    new T.Vector3(-.5, 0, -.5),
  ]), new T.LineBasicMaterial({color: 0xa9ffca}))
  border.position.y = .85
  border.visible = false
  group.add(border)
  return {
    mesh, border,
    dispose() {
      mesh.geometry.dispose(); mesh.material.dispose(); mesh.removeFromParent()
      border.geometry.dispose(); border.material.dispose(); border.removeFromParent()
    },
  }
}

function costText(def) {
  const parts = []
  if (def.cost) parts.push(`${def.cost}建材`)
  if (def.alloyCost) parts.push(`${def.alloyCost}合金`)
  if (def.heavyCost) parts.push(`${def.heavyCost}重件`)
  if (def.workers) parts.push(`${def.workers}人`)
  if (def.power) parts.push(`${def.power}电`)
  if (def.powerOutput) parts.push(`+${def.powerOutput}电`)
  return parts.join(' · ')
}

function createPanel(host) {
  const root = document.createElement('div')
  root.className = 'fd-a0'
  root.innerHTML = `
    <section class="fd-top" aria-label="殖民地遥测">
      <div class="fd-brand"><strong>边境防线</strong><small data-read="mode-tag">剧情 · 第1章</small></div>
      <div class="fd-stats">
        ${[
          ['material', '建材'], ['alloy', '合金'], ['water', '净水'], ['gear', '装具'],
          ['heavy', '重件'], ['meds', '医疗'], ['population', '居民/床位'],
          ['service', '环控'], ['jobs', '在岗/待业/守军'], ['power', '电力·储能'],
          ['weather', '天气窗口'], ['arrival', '下班接驳'],
        ].map(([id, name]) => `<div class="fd-stat"><span>${name}</span><b data-stat="${id}">—</b></div>`).join('')}
      </div>
      <div class="fd-top-actions">
        <button data-action="mode-toggle" type="button" title="切换剧情或无尽模式">切无尽</button>
        <button data-action="save" type="button">存档</button>
        <button data-action="load" type="button">读档</button>
        <button data-action="pause" type="button">暂停</button>
        <button data-action="reset" type="button">重开</button>
        <button data-action="home" type="button">主菜单</button>
      </div>
    </section>

    <aside class="fd-guide" aria-label="战役与引导">
      <div class="fd-wave-card" data-read="wave-card">
        <div class="fd-wave-title" data-read="stage-title">第 1 章 · 建立前线</div>
        <p data-read="wave-status">安全筹备期</p>
        <small data-read="wave-detail">点击下方按钮启动虫潮预警，或先外出探索强化防线。</small>
        <div class="fd-wave-actions" data-read="wave-actions"></div>
      </div>
      <div class="fd-guide-head">
        <strong>开拓指引</strong>
        <small data-read="guide-progress">1 / 7</small>
        <button data-action="guide-toggle" type="button">收起</button>
      </div>
      <div class="fd-guide-body">
        <h3 class="fd-guide-title" data-read="guide-title">启动基础岩矿采掘</h3>
        <p data-read="guide-description"></p>
        <div class="fd-guide-actions">
          <button type="button" class="fd-btn-primary" data-action="guide-build">建议位置建造</button>
          <button type="button" data-action="guide-place">手动放置</button>
        </div>
        <ul class="fd-guide-steps" data-read="guide-steps"></ul>
        <div class="fd-guide-milestones" data-read="guide-milestones"></div>
      </div>
    </aside>

    <aside class="fd-panel" aria-label="指令与详览">
      <div data-read="right-body"></div>
    </aside>

    <div class="fd-event" aria-live="polite">建立产线、布防东北峡谷，或按 F1 指挥英雄小队探索。</div>

    <section class="fd-bottom" aria-label="建设与小地图">
      <div class="fd-map-wrap">
        <canvas class="fd-map-canvas" width="240" height="180" aria-label="战场小地图"></canvas>
        <div class="fd-map-btns">
          <button type="button" data-action="focus-hq">定位基地</button>
          <button type="button" class="fd-btn-squad" data-action="select-squad">小队(F1)</button>
        </div>
      </div>
      <div class="fd-bottom-head">
        <div class="fd-tabs">
          ${TABS.map((t, i) => `<button type="button" data-tab="${t.id}" data-active="${i === 0}">${t.label}</button>`).join('')}
        </div>
        <small data-read="build-hint">左键放置（墙段可拖拽连建）· 右键指挥小队移动/攻击 · F1选小队 · Q号令 · R回防</small>
      </div>
      <div class="fd-builds" data-read="build-cards"></div>
    </section>

    <div class="fd-modal" data-read="modal" hidden>
      <div class="fd-modal-box">
        <h2 data-read="modal-title"></h2>
        <p data-read="modal-text"></p>
        <p data-read="modal-sub"></p>
        <div class="fd-modal-actions" data-read="modal-actions"></div>
      </div>
    </div>`
  host.replaceChildren(root)
  return root
}

/**
 * Unified Frontier Defense 3D runtime (F0–F7): shares the real Stage, Storm Ridge
 * terrain, live weather sync, authored unit models, drag-built walls, squad RTS
 * controls, combat FX, and Campaign/Endless HUD.
 */
export async function startFrontier({
  arena, labels, host, loading, chunkLoader, defs,
  music, uiAudio, muted = false,
  previewPlacement, snapBuildPoint, wallLinePoints,
  map, origin, mapWidth = 2400, mapHeight = 1800, createMatch,
}) {
  const world = p => ({x: p.x + origin.x, y: p.y + origin.y})
  const local = p => ({x: p.x - origin.x, y: p.y - origin.y})
  document.title = '断层前线 · Frontier Defense'
  document.documentElement.style.setProperty('--top', '64px')
  document.documentElement.style.setProperty('--bottom', '152px')
  await chunkLoader.loadStyle('presentation/ui/frontier-a0.css')

  const panel = createPanel(host)
  const stateEls = new Map([...panel.querySelectorAll('[data-stat]')].map(el => [el.dataset.stat, el]))
  const statPrev = new Map()
  const read = key => panel.querySelector('[data-read="' + key + '"]')
  const buildHintEl = read('build-hint')
  const buildCardsEl = read('build-cards')
  const modeTagEl = read('mode-tag')
  const modeToggleBtn = panel.querySelector('[data-action=mode-toggle]')
  const pauseBtn = panel.querySelector('[data-action=pause]')
  const tabButtons = [...panel.querySelectorAll('[data-tab]')]
  const eventText = panel.querySelector('.fd-event')
  const tags = document.createElement('div')
  tags.className = 'fd-tags'
  document.body.append(tags)

  const stage = await Stage.create(arena, labels, chunkLoader)
  stage.ensureEnvironment()
  if (stage.environmentReady) await stage.environmentReady
  stage.configureEnvironment({scene: 'terrain', daytime: 'day', weather: 'clear', creep: false, fogVisible: false, weatherVisible: true})
  stage.accept(emptyStageFrame(0, map), performance.now())

  const root = new T.Group()
  root.name = 'frontier.world'
  root.position.set(origin.x, 0, origin.y)
  stage.scene.add(root)
  const fxGroup = new T.Group()
  fxGroup.name = 'frontier.fx'
  root.add(fxGroup)

  const localHeight = (x, y) => stage.surfaceHeightAt(x + origin.x, y + origin.y)
  const ghosts = Array.from({length: 14}, () => makeGhost(root))
  const marker = new T.Group()
  root.add(marker)
  const markerTag = document.createElement('span')
  markerTag.className = 'fd-tag'
  markerTag.dataset.poi = 'true'
  tags.append(markerTag)
  markerTag.hidden = true
  let markerKey = '', markerRing = null

  const factory = new FrontierPlaceholderFactory()
  await factory.load()

  const instances = new Map()
  const hpBars = new Map()
  const validScratch = new Set()
  const validHpScratch = new Set()
  const priorMaps = {
    trucks: new Map(),
    residents: new Map(),
    squad: new Map(),
    garrison: new Map(),
    enemies: new Map(),
  }
  const activeFx = []
  const seenFxIds = new Set()
  const keyPressed = new Set()

  let frame = null, prior = null, frameAt = 0, paused = false
  let activeTab = 'industry', chosen = null, inspecting = null, squadSelected = false
  let cursor = null, panDrag = null, wallDragStart = null
  let raf = 0, last = performance.now(), match = null, disposed = false
  let stageTick = -1, lastWeatherSig = '', guide = null, guideKey = '', guideHidden = false
  let dismissedModalKey = '', lastRightSig = '', lastWaveSig = ''
  let lastDeckSig = '', lastGhostSig = '', ghostsVisible = false, lastMapSig = ''
  const markerTagState = {hidden: true, x: NaN, y: NaN, text: ''}

  const mapCanvas = panel.querySelector('.fd-map-canvas')
  const mapContext = mapCanvas.getContext('2d')
  const mapBase = document.createElement('canvas')
  mapBase.width = mapCanvas.width
  mapBase.height = mapCanvas.height
  const mapBaseContext = mapBase.getContext('2d')
  for (let y = 0; y < mapBase.height; y += 3) {
    for (let x = 0; x < mapBase.width; x += 3) {
      const lx = x / mapBase.width * mapWidth
      const ly = y / mapBase.height * mapHeight
      const h = localHeight(lx, ly)
      const cliff = h > 8
      const shade = Math.max(0, Math.min(24, Math.round(h * 1.4 + 10)))
      mapBaseContext.fillStyle = cliff
        ? `rgb(${24 + shade},${28 + shade},${30 + shade})`
        : `rgb(${40 + shade},${52 + shade},${48 + shade})`
      mapBaseContext.fillRect(x, y, 3, 3)
    }
  }

  function tagFor(key) {
    if (instances.get(key)?.tag) return instances.get(key).tag
    const tag = document.createElement('span')
    tag.className = 'fd-tag'
    tags.append(tag)
    return tag
  }

  function upsert(key, kind, team = 0, makeTag = false) {
    let entry = instances.get(key)
    if (!entry || entry.kind !== kind) {
      if (entry) releaseInstance(entry)
      const visual = factory.create(kind, team)
      root.add(visual.root)
      entry = {
        kind, visual, tag: makeTag ? tagFor(key) : null,
        tagState: makeTag ? {hidden: null, x: NaN, y: NaN, text: '', state: '', selected: '', source: '', poi: '', danger: ''} : null,
        zone: null, contact: null, ring: null,
      }
      instances.set(key, entry)
    }
    return entry
  }

  function releaseInstance(item) {
    for (const layer of [item.zone, item.contact, item.ring]) {
      if (layer) { layer.geometry.dispose(); layer.material.dispose(); layer.removeFromParent() }
    }
    item.visual.dispose()
    item.tag?.remove()
  }

  function positionTag(entry, p, height, text, attrs = {}, vw = window.innerWidth, vh = window.innerHeight) {
    if (!entry.tag) return
    const st = entry.tagState ?? (entry.tagState = {hidden: null, x: NaN, y: NaN, text: '', state: '', selected: '', source: '', poi: '', danger: ''})
    const w = world(p), q = stage.camera.project(w.x, w.y, height)
    const onScreen = q.x >= -40 && q.x <= vw + 40 && q.y >= -40 && q.y <= vh + 40
    if (st.hidden !== !onScreen) {
      entry.tag.hidden = !onScreen
      st.hidden = !onScreen
    }
    if (!onScreen) return
    const rx = Math.round(q.x * 2) * .5
    const ry = Math.round(q.y * 2) * .5
    if (rx !== st.x) { entry.tag.style.left = rx + 'px'; st.x = rx }
    if (ry !== st.y) { entry.tag.style.top = ry + 'px'; st.y = ry }
    if (text !== st.text) { entry.tag.textContent = text; st.text = text }
    const sState = attrs.state ?? ''
    const sSel = String(!!attrs.selected)
    const sSrc = String(!!attrs.source)
    const sPoi = String(!!attrs.poi)
    const sDng = String(!!attrs.danger)
    if (sState !== st.state) { entry.tag.dataset.state = sState; st.state = sState }
    if (sSel !== st.selected) { entry.tag.dataset.selected = sSel; st.selected = sSel }
    if (sSrc !== st.source) { entry.tag.dataset.source = sSrc; st.source = sSrc }
    if (sPoi !== st.poi) { entry.tag.dataset.poi = sPoi; st.poi = sPoi }
    if (sDng !== st.danger) { entry.tag.dataset.danger = sDng; st.danger = sDng }
  }

  function updateHpBar(key, p, height, hp, maxHp, team, role = '', vw = window.innerWidth, vh = window.innerHeight) {
    let bar = hpBars.get(key)
    if (!bar) {
      const el = document.createElement('div')
      el.className = 'fd-hpbar'
      const fill = document.createElement('i')
      el.append(fill)
      tags.append(el)
      bar = {el, fill, hidden: null, x: NaN, y: NaN, team: '', role: '', pct: -1}
      hpBars.set(key, bar)
    }
    const w = world(p), q = stage.camera.project(w.x, w.y, height)
    const onScreen = q.x >= -30 && q.x <= vw + 30 && q.y >= -30 && q.y <= vh + 30
    if (bar.hidden !== !onScreen) {
      bar.el.hidden = !onScreen
      bar.hidden = !onScreen
    }
    if (!onScreen) return
    const rx = Math.round(q.x * 2) * .5
    const ry = Math.round(q.y * 2) * .5
    if (rx !== bar.x) { bar.el.style.left = rx + 'px'; bar.x = rx }
    if (ry !== bar.y) { bar.el.style.top = ry + 'px'; bar.y = ry }
    if (team !== bar.team) { bar.el.dataset.team = team; bar.team = team }
    if (role !== bar.role) { bar.el.dataset.role = role; bar.role = role }
    const pct = Math.round(Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100)) * 2) * .5
    if (pct !== bar.pct) { bar.fill.style.width = `${pct}%`; bar.pct = pct }
  }

  function spawnFxVisual(ev, now) {
    const y0 = localHeight(ev.x, ev.y) + 18
    const y1 = localHeight(ev.tx, ev.ty) + 14
    if (ev.kind === 'command' || ev.kind === 'breach' || ev.kind === 'loot' || ev.kind === 'order') {
      const color = ev.kind === 'breach' ? 0xff6247 : ev.kind === 'order' ? 0x74f0ff : 0xffd369
      const ring = new T.Mesh(
        SHARED_FX_RING_GEO,
        new T.MeshBasicMaterial({color, transparent: true, opacity: .9, side: T.DoubleSide, depthWrite: false}),
      )
      ring.position.set(ev.x, localHeight(ev.x, ev.y) + 2.2, ev.y)
      fxGroup.add(ring)
      activeFx.push({
        mesh: ring, born: now, life: ev.kind === 'command' ? 0.65 : 0.45,
        update(t) {
          const s = 1 + t * (ev.kind === 'command' ? 11 : ev.kind === 'breach' ? 5.5 : 2.8)
          ring.scale.setScalar(s)
          ring.material.opacity = (1 - t) * 0.85
        },
      })
      return
    }
    if (ev.kind === 'hit') {
      const puff = new T.Mesh(
        SHARED_FX_PUFF_GEO,
        new T.MeshBasicMaterial({color: 0xffb35c, transparent: true, opacity: .9}),
      )
      puff.position.set(ev.tx, y1, ev.ty)
      fxGroup.add(puff)
      activeFx.push({
        mesh: puff, born: now, life: 0.24,
        update(t) { puff.scale.setScalar(1 + t * 1.8); puff.material.opacity = 1 - t },
      })
      return
    }
    const color = ev.kind === 'flame' ? 0xff7a2b : ev.kind === 'turret' ? 0xffc65c
      : ev.kind === 'acid' ? 0x72f05a : ev.kind === 'heal' ? 0x62f2c8 : 0xfff0a6
    const lineGeo = new T.BufferGeometry().setFromPoints([
      new T.Vector3(ev.x, y0, ev.y),
      new T.Vector3(ev.tx, y1, ev.ty),
    ])
    const lineMat = new T.LineBasicMaterial({color, transparent: true, opacity: .95})
    const line = new T.Line(lineGeo, lineMat)
    fxGroup.add(line)
    activeFx.push({
      mesh: line, born: now, life: ev.kind === 'flame' ? 0.28 : 0.20,
      update(t) { lineMat.opacity = 1 - t },
    })
  }

  function stepFxVisuals(now) {
    for (let i = activeFx.length - 1; i >= 0; i--) {
      const item = activeFx[i]
      const age = (now - item.born) / 1000
      if (age >= item.life) {
        if (!item.mesh.geometry.userData?.shared) item.mesh.geometry.dispose()
        item.mesh.material.dispose()
        item.mesh.removeFromParent()
        activeFx.splice(i, 1)
      } else {
        item.update(age / item.life)
      }
    }
  }

  const liveTime = now => frame ? Math.max(0, frame.time ?? frame.tick / 20) +
    (paused ? 0 : Math.min(.05, Math.max(0, now - frameAt) / 1000)) : 0

  function rebuildPriorMaps(prev) {
    priorMaps.trucks.clear()
    priorMaps.residents.clear()
    priorMaps.squad.clear()
    priorMaps.garrison.clear()
    priorMaps.enemies.clear()
    if (!prev) return
    for (const item of prev.trucks ?? []) priorMaps.trucks.set(item.id, item)
    for (const item of prev.residents ?? []) priorMaps.residents.set(item.id, item)
    for (const item of prev.squad?.members ?? []) priorMaps.squad.set(item.id, item)
    for (const item of prev.garrisonUnits ?? []) priorMaps.garrison.set(item.id, item)
    for (const item of prev.enemies ?? []) priorMaps.enemies.set(item.id, item)
  }

  function interpolateFrom(to, from, alpha) {
    if (!from || !to) return to
    return {...to, x: from.x + (to.x - from.x) * alpha, y: from.y + (to.y - from.y) * alpha, moving: to.moving || distance(from, to) > .01}
  }

  function syncVisuals(now) {
    if (!frame) return
    const time = liveTime(now)
    const alpha = paused ? 1 : Math.min(1, Math.max(0, now - frameAt) / 50)
    const vw = window.innerWidth
    const vh = window.innerHeight
    const valid = validScratch
    const validHp = validHpScratch
    valid.clear()
    validHp.clear()

    function show(key, kind, e, move, tag, height = 0, angle = 0, team = 0, attrs = {}) {
      valid.add(key)
      const item = upsert(key, kind, team, Boolean(tag))
      item.visual.root.position.set(move.x, localHeight(move.x, move.y), move.y)
      item.visual.root.rotation.y = angle
      item.visual.update({...e, x: move.x, y: move.y}, time)
      if (e.width && e.height && (defs[e.kind] || e.kind === 'hq') && !item.contact) {
        item.contact = footprintContact(e, localHeight)
        item.visual.root.add(item.contact)
      }
      if ((kind === 'rock' || kind === 'metalSource' || kind === 'waterSource' || kind === 'windRidge' || kind === 'pad') && e.r && !item.zone) {
        const col = kind === 'waterSource' ? 0x75cce0 : kind === 'windRidge' ? 0x9cf0d8 : kind === 'metalSource' ? 0xd9a157 : 0xe2b675
        item.zone = terrainRing(move, e.r, col, localHeight)
        item.visual.root.add(item.zone)
      }
      if (tag) positionTag(item, move, height, tag, attrs, vw, vh)
      return item
    }

    // Terrain deposits & logistics pads
    if (frame.terrain) {
      const {rock, metal, water, windRidge, warehouse} = frame.terrain
      if (rock) show('src:rock', 'rock', rock, rock, `岩矿区 · 剩${fmt(rock.remaining)}`, 56, 0, 0, {source: true})
      if (metal) show('src:metal', 'metalSource', metal, metal, `金属矿脉 · 剩${fmt(metal.remaining)}`, 56, 0, 0, {source: true})
      if (water) show('src:water', 'waterSource', water, water, '水源区 · 净水采集', 8, 0, 0, {source: true})
      if (windRidge) show('src:wind', 'windRidge', windRidge, windRidge, '强风山脊 · 风电+2', 36, 0, 0, {source: true})
      if (frame.landingPad) show('src:pad', 'pad', frame.landingPad, frame.landingPad, '轨道接驳坪', 8)
      if (warehouse) show('src:wh', 'warehouse', {stock: frame.stock}, warehouse, '工业货场', 28)
    }

    // POIs
    for (const poi of frame.pois ?? []) {
      const status = poi.state === 'guarded' ? `守卫 ${poi.guardsAlive}` : poi.state === 'ready' ? '已肃清·可交互' : '已完成'
      const item = show('poi:' + poi.id, poi.kind, poi, poi, `${poi.name} · ${status}`, 52, 0, 0, {poi: true})
      if (!item.zone) {
        item.zone = terrainRing(poi, poi.r * 0.72, 0xf2c56b, localHeight)
        item.visual.root.add(item.zone)
      }
      item.zone.material.color.setHex(poi.state === 'resolved' ? 0x62d6a0 : poi.state === 'ready' ? 0xffe07d : 0xf08c5c)
    }

    // Enemy Spawns / Hives
    for (const sp of frame.spawns ?? []) {
      const label = sp.active ? `⚠ ${sp.name}（来袭方向）` : sp.name
      const item = show('hive:' + sp.id, 'hive', sp, sp, label, 46, 0, 1, {danger: sp.active})
      if (!item.zone) {
        item.zone = terrainRing(sp, 78, 0xe85a4a, localHeight)
        item.visual.root.add(item.zone)
      }
      item.zone.visible = sp.active || frame.wave.scouted
    }

    // Defense zone rings
    for (const z of frame.defense?.zones ?? []) {
      if (z.id === 'reserve') continue
      const key = 'zone:' + z.id
      valid.add(key)
      let entry = instances.get(key)
      if (!entry) {
        const ring = terrainRing(z, 92, 0x7bc9e8, localHeight)
        ring.position.set(z.x, localHeight(z.x, z.y), z.y)
        root.add(ring)
        const tag = tagFor(key)
        entry = {kind: 'zone', visual: {root: ring, update() {}, dispose() { ring.geometry.dispose(); ring.material.dispose(); ring.removeFromParent() }}, tag, zone: null, contact: null, ring: null}
        instances.set(key, entry)
      }
      positionTag(entry, z, 14, `${z.name} · 守军 ${z.present}/${z.target}`, {}, vw, vh)
    }

    // Buildings
    for (const b of frame.buildings) {
      const name = b.kind === 'hq' ? '殖民中枢' : (defs[b.kind]?.name ?? b.kind)
      const isWall = b.kind === 'wall'
      const suffix = b.state === 'construction' ? ` ${Math.floor(b.progress * 100)}%`
        : b.state === 'ruined' ? ' · 损毁'
        : b.kind === 'habitat' && b.level >= 2 ? ' Lv2'
        : b.kind === 'wind' ? ` +${b.powerYield}电`
        : ''
      const tag = isWall && b.state === 'running' && inspecting !== b.id ? null : `${name}${suffix}`
      show('b:' + b.id, b.kind, b, b, tag, b.kind === 'hq' ? 80 : b.kind === 'wind' ? 88 : 44, 0, 0, {
        state: b.state, selected: inspecting === b.id,
      })
      if (b.state !== 'ruined' && b.state !== 'construction' && b.hp < b.maxHp) {
        validHp.add('b:' + b.id)
        updateHpBar('b:' + b.id, b, b.kind === 'hq' ? 68 : 34, b.hp, b.maxHp, 'ally', '', vw, vh)
      }
      if (b.state === 'construction') {
        const scvPos = {x: b.x + b.width / 2 + 16, y: b.y + b.height / 2 + 10}
        show('work:' + b.id, 'scv', {id: b.id, state: 'running', moving: false}, scvPos, null, 0, Math.atan2(b.x - scvPos.x, b.y - scvPos.y))
      }
    }

    // Trucks & Residents & Ship
    for (const truck of frame.trucks) {
      const move = interpolateFrom(truck, priorMaps.trucks.get(truck.id), alpha) ?? truck
      const dx = (truck.targetX ?? truck.x) - truck.x, dy = (truck.targetY ?? truck.y) - truck.y
      show('t:' + truck.id, 'hauler', truck, move, null, 0, Math.abs(dx) + Math.abs(dy) > .1 ? Math.atan2(dx, dy) : 0)
    }
    for (const resident of frame.residents) {
      const old = priorMaps.residents.get(resident.id)
      const move = interpolateFrom(resident, old, alpha) ?? resident
      const angle = old && distance(old, resident) > 0.01 ? Math.atan2(resident.x - old.x, resident.y - old.y) : 0
      show('r:' + resident.id, 'civilian', {...resident, moving: move.moving}, move, null, 0, angle)
    }
    if (frame.ship && frame.ship.state !== 'away') {
      const prev = prior?.ship
      const move = prev?.state === frame.ship.state
        ? {x: prev.x + (frame.ship.x - prev.x) * alpha, y: prev.y + (frame.ship.y - prev.y) * alpha}
        : frame.ship
      show('ship', 'lander', frame.ship, move, SHIPS[frame.ship.state] ?? '接驳航船', 82, frame.ship.state === 'depart' ? Math.PI * .4 : -Math.PI * .6)
    }

    // Squad Units
    for (const u of frame.squad?.members ?? []) {
      if (u.downed) continue
      const move = interpolateFrom(u, priorMaps.squad.get(u.id), alpha) ?? u
      const item = show('u:' + u.id, u.role, u, move, u.role === 'hero' ? `★ 队长 Lv.${frame.squad.heroLevel}` : null, 42, Math.PI / 2 - u.angle, 0, {selected: squadSelected})
      if (squadSelected && !item.ring) {
        item.ring = terrainRing({x: 0, y: 0}, u.role === 'hero' ? 20 : 15, 0x70ecff, () => 0)
        item.visual.root.add(item.ring)
      }
      if (item.ring) item.ring.visible = squadSelected
      if (u.role === 'hero' || u.hp < u.maxHp) {
        validHp.add('u:' + u.id)
        updateHpBar('u:' + u.id, move, 34, u.hp, u.maxHp, 'ally', u.role, vw, vh)
      }
    }

    // Garrison Units
    for (const u of frame.garrisonUnits ?? []) {
      const move = interpolateFrom(u, priorMaps.garrison.get(u.id), alpha) ?? u
      show('u:' + u.id, u.role, u, move, null, 36, Math.PI / 2 - u.angle, 0)
      if (u.hp < u.maxHp) {
        validHp.add('u:' + u.id)
        updateHpBar('u:' + u.id, move, 32, u.hp, u.maxHp, 'ally', '', vw, vh)
      }
    }

    // Enemies
    for (const e of frame.enemies ?? []) {
      const move = interpolateFrom(e, priorMaps.enemies.get(e.id), alpha) ?? e
      const tag = e.role === 'breacher' ? '重型破障虫' : null
      show('e:' + e.id, e.role, e, move, tag, 54, Math.PI / 2 - e.angle, 1, {danger: e.role === 'breacher'})
      validHp.add('e:' + e.id)
      updateHpBar('e:' + e.id, move, e.role === 'breacher' ? 48 : 30, e.hp, e.maxHp, 'enemy', e.role, vw, vh)
    }

    // Ephemeral Combat FX
    for (const ev of frame.fx ?? []) {
      if (seenFxIds.has(ev.id)) continue
      seenFxIds.add(ev.id)
      spawnFxVisual(ev, now)
    }
    if (seenFxIds.size > 400) seenFxIds.clear()
    stepFxVisuals(now)

    // Cleanup removed visuals & HP bars
    for (const [key, item] of instances) {
      if (!valid.has(key)) { releaseInstance(item); instances.delete(key) }
    }
    for (const [key, bar] of hpBars) {
      if (!validHp.has(key)) { bar.el.remove(); hpBars.delete(key) }
    }
  }

  function setGhostSlot(slot, pt, w, h, ok) {
    const color = ok ? 0x99f6bf : 0xff8d6b
    slot.mesh.visible = true
    slot.border.visible = true
    slot.mesh.material.color.setHex(color)
    slot.border.material.color.setHex(color)
    const y = localHeight(pt.x, pt.y)
    slot.mesh.position.set(pt.x, y + .8, pt.y)
    slot.border.position.set(pt.x, y + 1.25, pt.y)
    slot.mesh.scale.set(w, 1, h)
    slot.border.scale.set(w, 1, h)
    for (const mesh of [slot.mesh, slot.border]) {
      const pos = mesh.geometry.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const px = pt.x + pos.getX(i) * w
        const pz = pt.y + pos.getZ(i) * h
        pos.setY(i, localHeight(px, pz) - y)
      }
      pos.needsUpdate = true
      mesh.geometry.computeBoundingSphere()
    }
  }

  function updateGhost() {
    if (!chosen || !cursor || !frame) {
      if (ghostsVisible) {
        for (const g of ghosts) { g.mesh.visible = false; g.border.visible = false }
        ghostsVisible = false
      }
      lastGhostSig = ''
      return
    }
    const d = defs[chosen]
    if (chosen === 'wall' && wallDragStart) {
      const sig = `drag|${Math.round(wallDragStart.x)}:${Math.round(wallDragStart.y)}|${Math.round(cursor.x)}:${Math.round(cursor.y)}|${Math.floor(frame.stock.material)}|${frame.buildings.length}|${frame.tick}`
      if (sig === lastGhostSig) return
      lastGhostSig = sig
      for (const g of ghosts) { g.mesh.visible = false; g.border.visible = false }
      const pts = wallLinePoints(wallDragStart, cursor, ghosts.length)
      let okCount = 0
      pts.forEach((pt, idx) => {
        if (idx >= ghosts.length) return
        const res = previewPlacement(frame, 'wall', pt.x, pt.y, true)
        const affordable = (okCount + 1) * d.cost <= frame.stock.material
        const valid = res.ok && affordable
        if (valid) okCount++
        setGhostSlot(ghosts[idx], pt, d.width, d.height, valid)
      })
      ghostsVisible = pts.length > 0
      buildHintEl.textContent = `连续拖拽筑墙：${okCount}/${pts.length} 段有效（耗 ${okCount * d.cost} 建材）· 松开左键确认 · 右键取消`
      return
    }
    const pt = snapBuildPoint(chosen, cursor.x, cursor.y)
    const sig = `one|${chosen}|${pt.x}:${pt.y}|${Math.floor(frame.stock.material)}|${Math.floor(frame.stock.alloy)}|${Math.floor(frame.stock.heavy)}|${frame.buildings.length}|${frame.tick}`
    if (sig === lastGhostSig) return
    lastGhostSig = sig
    for (const g of ghosts) { g.mesh.visible = false; g.border.visible = false }
    const result = previewPlacement(frame, chosen, pt.x, pt.y)
    setGhostSlot(ghosts[0], pt, d.width, d.height, result.ok)
    ghostsVisible = true
    buildHintEl.textContent = `放置：${d.name} · ${result.ok ? (d.dragLine ? '点击或按住拖拽连续筑墙' : '左键确认 · 右键/Esc取消') : (result.reason ?? '无法部署')}`
  }

  function notify(message, error = false) {
    if (error) uiAudio.play('error')
    eventText.textContent = message
    eventText.dataset.error = String(error)
  }

  function renderBuildDeck() {
    const tab = TABS.find(t => t.id === activeTab) ?? TABS[0]
    let affordBits = 0
    for (let i = 0; i < tab.keys.length; i++) {
      const d = defs[tab.keys[i]]
      const ok = !frame || (frame.stock.material >= d.cost && frame.stock.alloy >= d.alloyCost && frame.stock.heavy >= d.heavyCost)
      if (ok) affordBits |= (1 << i)
    }
    const sig = `${tab.id}|${chosen ?? ''}|${guide?.kind ?? ''}|${affordBits}`
    if (sig === lastDeckSig) return
    lastDeckSig = sig
    for (const btn of tabButtons) {
      btn.dataset.active = String(btn.dataset.tab === tab.id)
    }
    buildCardsEl.dataset.cols = String(tab.keys.length)
    buildCardsEl.replaceChildren(...tab.keys.map((kind, i) => {
      const d = defs[kind]
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.build = kind
      btn.dataset.active = String(chosen === kind)
      btn.dataset.recommended = String(guide?.kind === kind)
      const ok = Boolean(affordBits & (1 << i))
      btn.dataset.affordable = String(ok)
      btn.innerHTML = `<b>${i + 1} · ${d.name}</b><em>${costText(d)}</em><small>${d.description}</small>`
      return btn
    }))
  }

  function refreshGuide(force = false) {
    if (!frame) return
    const key = [frame.buildings.length, frame.stock.material, frame.milestones.materialDelivered,
      frame.milestones.gearProduced, frame.milestones.poisResolved, frame.milestones.wavesCleared, Math.floor(frame.tick / 10)].join('|')
    if (!force && guide && guideKey === key) return
    guideKey = key
    guide = frontierGuide(frame, defs, previewPlacement)
    read('guide-progress').textContent = `${guide.index} / ${guide.total}`
    read('guide-title').textContent = guide.title
    read('guide-description').textContent = guide.description
    read('guide-steps').replaceChildren(...guide.steps.map(step => {
      const li = document.createElement('li')
      li.className = 'fd-guide-step'
      li.dataset.done = String(step.done)
      li.dataset.current = String(step.kind === guide.kind)
      li.textContent = step.label
      return li
    }))
    read('guide-milestones').replaceChildren(...guide.milestones.map(item => {
      const row = document.createElement('div')
      row.innerHTML = `<strong>${item.done ? '✓ ' : '· '}${item.label}</strong><small>${item.detail}</small>`
      return row
    }))
    const buildBtn = panel.querySelector('[data-action=guide-build]')
    const placeBtn = panel.querySelector('[data-action=guide-place]')
    buildBtn.hidden = placeBtn.hidden = !guide.kind
    buildBtn.disabled = !guide.point
    buildBtn.textContent = guide.kind ? `建议位置建${defs[guide.kind].name}` : '建议位置建造'
  }

  function renderWaveCard() {
    if (!frame) return
    const w = frame.wave, obj = frame.objective
    const sig = [obj.title, w.state, w.countdown, w.remainingEnemies, w.waveNumber, w.scouted, obj.canStartWave, obj.stageComplete, obj.defeated].join('|')
    if (sig === lastWaveSig) return
    lastWaveSig = sig
    const card = read('wave-card')
    card.dataset.alert = String(w.state === 'warning' || w.state === 'assault' || w.state === 'combat' || w.state === 'cleanup')
    card.dataset.recovery = String(w.state === 'recovery')
    read('stage-title').textContent = obj.title
    const status = w.state === 'warning' ? `⚠ 第 ${w.waveNumber} 波倒计时：${w.countdown} 秒`
      : w.state === 'assault' || w.state === 'combat' || w.state === 'cleanup' ? `⚔ 第 ${w.waveNumber} 波交战中 · 剩余敌群 ${w.remainingEnemies}`
      : w.state === 'recovery' ? `✓ 第 ${w.waveNumber} 波已击退 · 安全恢复期`
      : w.state === 'defeat' ? '✖ 殖民中枢失守'
      : WAVE_LABELS[w.state]
    read('wave-status').textContent = status
    const roles = w.knownRoles.map(r => ENEMY_NAMES[r] ?? r).join(' + ')
    read('wave-detail').textContent = w.state === 'warning'
      ? `来向：${w.spawnLane}${w.secondaryLane ? ` / ${w.secondaryLane}` : ''} · 已知敌型：${roles}`
      : obj.summary
    const act = read('wave-actions')
    const buttons = []
    if (obj.canStartWave) {
      buttons.push(`<button type="button" class="fd-btn-primary" data-action="start-wave">${obj.startLabel}</button>`)
    }
    if (w.canTriggerEarly) {
      buttons.push('<button type="button" class="fd-btn-danger" data-action="early-wave">防线就绪 · 立即迎战</button>')
    }
    if (obj.stageComplete && obj.nextChapterLabel) {
      buttons.push(`<button type="button" class="fd-btn-primary" data-action="advance-chapter">${obj.nextChapterLabel}</button>`)
    }
    if (obj.defeated && obj.hasCheckpoint) {
      buttons.push('<button type="button" class="fd-btn-primary" data-action="retry-checkpoint">从战前检查点重试</button>')
    }
    act.innerHTML = buttons.join('')
  }

  function renderRightPanel() {
    if (!frame) return
    const b = inspecting ? frame.buildings.find(x => x.id === inspecting) : null
    const readyPoi = frame.pois.find(p => p.canInteract)
    const sig = [
      squadSelected ? 'S' : b ? `B:${b.id}:${b.state}:${b.level}:${Math.round(b.hp)}:${b.enabled}:${b.gatePolicy}:${b.armoryMode}:${b.workers}:${b.power}:${b.input}:${b.output}` : 'C',
      frame.squad.heroLevel, frame.squad.heroXp, frame.squad.perkChoices.length, frame.squad.skillCooldown,
      frame.squad.skillActive, frame.squad.carrying ?? '', frame.squad.downedHeroTimer,
      frame.squad.members.map(m => Math.round(m.hp)).join(','),
      readyPoi ? `${readyPoi.id}:${readyPoi.state}` : '',
      frame.defense.targetGarrison, frame.defense.damagedCount, frame.defense.turretBoost, frame.defense.reconBonus,
      frame.defense.zones.map(z => `${z.target}/${z.present}`).join(','),
      frame.weather.current, frame.weather.timeLeft, frame.arrivalPriority, frame.nextPassengers, frame.nextMaterials,
    ].join('|')
    if (sig === lastRightSig) return
    lastRightSig = sig

    const body = read('right-body')
    if (squadSelected) {
      const sq = frame.squad
      const perkHtml = sq.perkChoices.length ? `
        <div class="fd-perk-card">
          <strong>★ 英雄升级专精三选一 (Lv.${sq.heroLevel})</strong>
          ${sq.perkChoices.map(p => `<button type="button" class="fd-btn-primary" data-perk="${p.id}"><b>${p.label}</b><br><small>${p.detail}</small></button>`).join('')}
        </div>` : ''
      const poiHtml = readyPoi ? `
        <div class="fd-poi-card">
          <strong>✦ 探索处分 · ${readyPoi.name}</strong>
          <small>${readyPoi.description}</small>
          ${readyPoi.choices.map(c => `<button type="button" class="fd-btn-primary" data-poi="${readyPoi.id}" data-choice="${c.id}"><b>${c.label}</b><br><small>${c.detail}</small></button>`).join('')}
        </div>` : ''
      const membersHtml = sq.members.map(m => {
        const pct = Math.round((m.hp / m.maxHp) * 100)
        return `<div class="fd-member">
          <span>${ROLE_NAMES[m.role] ?? m.role}</span>
          <div class="fd-hp-track"><div class="fd-hp-fill" data-low="${pct < 38}" style="width:${pct}%"></div></div>
          <small>${m.downed ? '救治中' : `${Math.ceil(m.hp)}/${m.maxHp}`}</small>
        </div>`
      }).join('')
      body.innerHTML = `
        <div class="fd-section-head"><span>英雄远征小队</span><small>Lv.${sq.heroLevel} · XP ${sq.heroXp}/${sq.heroNextXp}</small></div>
        <p>${sq.downedHeroTimer > 0 ? `英雄基地救治中：剩余 ${sq.downedHeroTimer} 秒` : '右键地面移动，右键敌群/探索点清剿。'}</p>
        ${sq.carrying ? `<p style="color:#ffd88c">携带物资：${sq.carrying}</p>` : ''}
        <div class="fd-member-list">${membersHtml}</div>
        <div class="fd-btn-row">
          <button type="button" class="fd-btn-primary" data-action="squad-skill" ${sq.skillCooldown > 0 || sq.downedHeroTimer > 0 ? 'disabled' : ''}>
            ${sq.skillActive > 0 ? `号令激活(${sq.skillActive}s)` : sq.skillCooldown > 0 ? `Q · 号令冷却(${sq.skillCooldown}s)` : 'Q · 战术号令'}
          </button>
          <button type="button" data-action="squad-recall">R · 回营</button>
        </div>
        <div class="fd-btn-row">
          <button type="button" data-recall-zone="ne">增援东北防线</button>
          <button type="button" data-recall-zone="north">增援北峡侧路</button>
        </div>
        ${perkHtml}
        ${poiHtml}
        <hr>
        <div class="fd-section-head"><span>外围探索点</span><small>${frame.milestones.poisResolved}/3</small></div>
        ${frame.pois.map(p => `<div class="fd-zone-row">
          <span>${p.name} (${p.state === 'guarded' ? `守卫${p.guardsAlive}` : p.state === 'ready' ? '可交互' : '完成'})</span>
          <button type="button" data-goto-poi="${p.id}">前往</button>
        </div>`).join('')}
      `
      return
    }

    if (b) {
      const name = b.kind === 'hq' ? '殖民中枢' : (defs[b.kind]?.name ?? b.kind)
      const extras = []
      if (b.kind === 'habitat' && b.level < 2 && b.state !== 'construction' && b.state !== 'ruined') {
        extras.push('<button type="button" class="fd-btn-primary" style="width:100%;margin-top:6px" data-action="upgrade-building">升级社区住宅（4建材+1合金 → 12床位）</button>')
      }
      if (b.kind === 'gate' && b.state !== 'ruined') {
        extras.push(`<label><small>闸门战备政策</small></label>
          <select data-select="gate-policy">
            <option value="auto" ${b.gatePolicy === 'auto' ? 'selected' : ''}>自动 · 平时放行 / 战时锁闭</option>
            <option value="locked" ${b.gatePolicy === 'locked' ? 'selected' : ''}>强制锁闭（阻隔所有通行）</option>
            <option value="open" ${b.gatePolicy === 'open' ? 'selected' : ''}>保持敞开（留出引怪通道）</option>
          </select>`)
      }
      if (b.kind === 'armory' && b.state !== 'ruined') {
        extras.push(`<label><small>军工制造偏好</small></label>
          <select data-select="armory-mode">
            <option value="balanced" ${b.armoryMode === 'balanced' ? 'selected' : ''}>均衡 · 交替产装具与重件</option>
            <option value="gear" ${b.armoryMode === 'gear' ? 'selected' : ''}>优先步兵装具（1建材+1合金）</option>
            <option value="heavy" ${b.armoryMode === 'heavy' ? 'selected' : ''}>优先重型部件（1建材+2合金）</option>
          </select>`)
      }
      if (!['hq', 'habitat', 'wall', 'gate'].includes(b.kind) && b.state !== 'construction' && b.state !== 'ruined') {
        extras.push(`<button type="button" style="width:100%;margin-top:5px" data-action="toggle-facility">${b.enabled ? '暂停设施' : '恢复运行'}</button>`)
      }
      body.innerHTML = `
        <div class="fd-section-head"><span>${name}${b.level >= 2 ? ' Lv.2' : ''}</span><small>${STATES[b.state] ?? b.state}</small></div>
        <p>耐久：${Math.ceil(b.hp)} / ${b.maxHp}</p>
        <p>岗位：${b.workers}/${b.workerNeed} · 电力：${b.power}/${b.powerNeed}${b.powerYield ? ` · 发电 +${b.powerYield}` : ''}</p>
        <p>进料：${b.input} · 出料：${b.output}</p>
        <small>${b.reason}</small>
        ${extras.join('')}
        <hr>
        <button type="button" style="width:100%" data-action="clear-inspect">返回殖民地总览</button>
      `
      return
    }

    // Colony Defense + Weather + Shuttle overview
    const def = frame.defense
    const w = frame.weather
    body.innerHTML = `
      <div class="fd-section-head"><span>城防与自动守备</span><small>${def.turretBoost ? '炮台+35% ' : ''}${def.reconBonus ? '侦察+20%' : ''}</small></div>
      <div class="fd-zone-row">
        <span>目标守备人数（在编 ${frame.jobs.garrison}/${def.targetGarrison}）</span>
        <span>
          <button type="button" data-garrison="-1">-</button>
          <button type="button" data-garrison="1">+</button>
        </span>
      </div>
      ${def.zones.map(z => `<div class="fd-zone-row">
        <span>${z.name}：到岗 ${z.present}/${z.target}</span>
        <span>
          <button type="button" data-zone="${z.id}" data-delta="-1">-</button>
          <button type="button" data-zone="${z.id}" data-delta="1">+</button>
        </span>
      </div>`).join('')}
      <button type="button" class="${def.damagedCount ? 'fd-btn-primary' : ''}" style="width:100%;margin-top:5px" data-action="repair-all" ${def.damagedCount ? '' : 'disabled'}>
        ${def.damagedCount ? `批量抢修 ${def.damagedCount} 处（${def.repairMaterial}建材${def.repairAlloy ? `+${def.repairAlloy}合金` : ''}）` : '全部工事与建筑完好'}
      </button>
      <hr>
      <div class="fd-section-head"><span>天气与能源预报</span><small>余 ${w.timeLeft}秒</small></div>
      <div class="fd-weather-row"><strong>当前：${w.label}</strong><span>风电 +${frame.power.wind} / 储能 ${frame.power.stored}</span></div>
      ${w.forecast.map(f => `<div class="fd-weather-row"><span>${f.startsIn}秒后 → ${f.label}</span><small>持续 ${f.duration}s</small></div>`).join('')}
      <hr>
      <div class="fd-section-head"><span>轨道接驳调度</span><small>${Math.ceil(frame.nextArrival)}秒后</small></div>
      <select data-select="priority">
        <option value="balanced" ${frame.arrivalPriority === 'balanced' ? 'selected' : ''}>均衡 · 居民与建材</option>
        <option value="people" ${frame.arrivalPriority === 'people' ? 'selected' : ''}>居民优先（加快补员）</option>
        <option value="materials" ${frame.arrivalPriority === 'materials' ? 'selected' : ''}>工业建材优先</option>
      </select>
      <small>下班预计 ${frame.nextPassengers}人 / ${frame.nextMaterials}建材 · 候船 ${frame.waitingPassengers}人 · 剩余援助 ${frame.cargoBudget}</small>
      ${readyPoi ? `<div class="fd-poi-card"><strong>✦ ${readyPoi.name} 可交互</strong><button type="button" class="fd-btn-squad" data-action="select-squad">打开小队处分面板</button></div>` : ''}
    `
  }

  function renderModal() {
    if (!frame) return
    const modal = read('modal')
    const obj = frame.objective
    const key = obj.defeated ? `defeat:${frame.wave.waveNumber}` : obj.stageComplete ? `win:${frame.chapter}:${frame.wave.waveNumber}` : ''
    if (!key || key === dismissedModalKey) { modal.hidden = true; return }
    modal.hidden = false
    const set = frame.wave.lastSettlement
    if (obj.defeated) {
      read('modal-title').textContent = '殖民中枢失守'
      read('modal-text').textContent = set?.summary ?? '防线被虫潮突破。'
      read('modal-sub').textContent = '可以从战前检查点恢复原基地重新调整墙门与守备布局，或重新开局。'
      read('modal-actions').innerHTML = `
        ${obj.hasCheckpoint ? '<button type="button" class="fd-btn-primary" data-action="retry-checkpoint">从战前检查点重试</button>' : ''}
        <button type="button" data-action="reset">重新开局</button>
      `
    } else {
      read('modal-title').textContent = `${obj.title} · 防守胜利！`
      read('modal-text').textContent = set?.summary ?? '本阶段虫潮已全部肃清。'
      read('modal-sub').textContent = `击杀敌群 ${set?.killed ?? 0} · 阵亡士兵 ${set?.lostSoldiers ?? 0} · 可先留在当前基地批量修复与扩建，再进入下一章。`
      read('modal-actions').innerHTML = `
        <button type="button" class="fd-btn-primary" data-action="advance-chapter">${obj.nextChapterLabel ?? '继续无尽发展'}</button>
        <button type="button" data-action="dismiss-modal">留在本基地继续建设</button>
      `
    }
  }

  function drawGuideMarker(now) {
    const point = guideHidden || chosen ? null : guide?.point
    if (!point) {
      marker.visible = false
      if (!markerTagState.hidden) { markerTag.hidden = true; markerTagState.hidden = true }
      return
    }
    const key = `${point.x}:${point.y}:${guide.kind}`
    if (markerKey !== key) {
      markerKey = key
      if (markerRing) { marker.remove(markerRing); markerRing.geometry.dispose(); markerRing.material.dispose() }
      markerRing = terrainRing(point, Math.max(defs[guide.kind].width, defs[guide.kind].height) * .58, 0xffd18a, localHeight)
      marker.add(markerRing)
    }
    marker.visible = true
    marker.position.set(point.x, localHeight(point.x, point.y), point.y)
    markerRing.material.opacity = .72 + .24 * Math.sin(now * .005)
    const p = world(point), screen = stage.camera.project(p.x, p.y, 10)
    if (markerTagState.hidden) { markerTag.hidden = false; markerTagState.hidden = false }
    const rx = Math.round(screen.x * 2) * .5
    const ry = Math.round(screen.y * 2) * .5
    if (rx !== markerTagState.x) { markerTag.style.left = rx + 'px'; markerTagState.x = rx }
    if (ry !== markerTagState.y) { markerTag.style.top = ry + 'px'; markerTagState.y = ry }
    const label = '建议位置 · ' + defs[guide.kind].name
    if (label !== markerTagState.text) { markerTag.textContent = label; markerTagState.text = label }
  }

  function drawMap() {
    if (!frame || !mapContext) return
    const bounds = stage.camera.bounds()
    const mapSig = `${frame.tick}|${Math.round(bounds.x)}|${Math.round(bounds.y)}|${Math.round(bounds.w)}|${Math.round(bounds.h)}`
    if (mapSig === lastMapSig) return
    lastMapSig = mapSig
    const g = mapContext, w = mapCanvas.width, h = mapCanvas.height
    const sx = w / mapWidth, sy = h / mapHeight
    g.drawImage(mapBase, 0, 0)
    const dot = (p, r, color) => { g.beginPath(); g.arc(p.x * sx, p.y * sy, r, 0, Math.PI * 2); g.fillStyle = color; g.fill() }
    dot(frame.terrain.rock, Math.max(4, frame.terrain.rock.r * sx), '#a99468aa')
    dot(frame.terrain.metal, Math.max(4, frame.terrain.metal.r * sx), '#d49a52aa')
    dot(frame.terrain.water, Math.max(4, frame.terrain.water.r * sx), '#508aafaa')
    dot(frame.terrain.windRidge, Math.max(4, frame.terrain.windRidge.r * sx), '#77d4bc66')
    for (const poi of frame.pois ?? []) {
      dot(poi, 4.5, poi.state === 'resolved' ? '#6be2a8' : '#ffd56a')
    }
    for (const sp of frame.spawns ?? []) {
      dot(sp, sp.active ? 6 : 4, sp.active ? '#ff5242' : '#9c3b35')
    }
    for (const b of frame.buildings) {
      g.fillStyle = b.state === 'ruined' ? '#69403b' : b.kind === 'wall' || b.kind === 'gate' ? '#cbd7dd' : b.kind === 'turret' ? '#f0c66c' : '#80b5d9'
      g.fillRect((b.x - b.width / 2) * sx, (b.y - b.height / 2) * sy, Math.max(2, b.width * sx), Math.max(2, b.height * sy))
    }
    for (const t of frame.trucks) dot(t, 2, '#e1b86f')
    for (const u of frame.garrisonUnits ?? []) dot(u, 2.2, '#6baeff')
    for (const u of frame.squad?.members ?? []) if (!u.downed) dot(u, u.role === 'hero' ? 3.5 : 2.5, '#6bf6ff')
    for (const e of frame.enemies ?? []) dot(e, e.role === 'breacher' ? 3.5 : 2.2, '#ff5342')
    const view = local({x: bounds.x, y: bounds.y})
    g.strokeStyle = '#f5ede0'; g.lineWidth = 1.2
    g.strokeRect(view.x * sx, view.y * sy, bounds.w * sx, bounds.h * sy)
  }

  function renderTopStats() {
    if (!frame) return
    const set = (k, v) => {
      if (statPrev.get(k) === v) return
      statPrev.set(k, v)
      const el = stateEls.get(k)
      if (el) el.textContent = v
    }
    set('material', fmt(frame.stock.material))
    set('alloy', fmt(frame.stock.alloy))
    set('water', fmt(frame.stock.water))
    set('gear', fmt(frame.stock.gear))
    set('heavy', fmt(frame.stock.heavy))
    set('meds', fmt(frame.stock.meds))
    set('population', `${frame.population}/${frame.beds}`)
    set('service', fmt(frame.service))
    set('jobs', `${frame.jobs.employed}/${frame.jobs.available}/${frame.jobs.garrison + frame.jobs.squad}`)
    set('power', `${frame.power.used}/${fmt(frame.power.capacity)}${frame.power.maxStored ? ` · 储${frame.power.stored}` : ''}`)
    set('weather', `${frame.weather.label} ${frame.weather.timeLeft}s`)
    set('arrival', `${Math.ceil(frame.nextArrival)}秒`)
    const modeTag = frame.mode === 'campaign' ? `剧情模式 · 第 ${frame.chapter} 章` : `无尽模式 · 第 ${frame.wave.waveNumber + 1} 阶段`
    if (modeTagEl.textContent !== modeTag) modeTagEl.textContent = modeTag
    const toggleText = frame.mode === 'campaign' ? '切无尽模式' : '切剧情模式'
    if (modeToggleBtn.textContent !== toggleText) modeToggleBtn.textContent = toggleText
    const pauseText = paused ? '继续' : '暂停'
    if (pauseBtn.textContent !== pauseText) pauseBtn.textContent = pauseText
  }

  let lastNote = ''
  function accept(next, isPaused) {
    if (disposed) return
    if (next.tick === 0 && frame?.tick !== 0) {
      inspecting = null; chosen = null; prior = null; squadSelected = false
      stageTick = -1; guide = null; guideKey = ''; lastNote = ''; dismissedModalKey = ''
      lastRightSig = ''; lastWaveSig = ''; lastDeckSig = ''; lastGhostSig = ''; lastMapSig = ''
      statPrev.clear()
      for (const [key, item] of instances) { releaseInstance(item); instances.delete(key) }
      for (const [, bar] of hpBars) bar.el.remove()
      hpBars.clear()
    }
    prior = frame
    rebuildPriorMaps(prior)
    frame = next
    frameAt = performance.now()
    paused = isPaused

    if (next.tick !== stageTick) {
      stage.accept(emptyStageFrame(next.tick, map), frameAt)
      stageTick = next.tick
    }
    const wSig = `${next.weather.current}:${next.weather.windStrength}:${next.weather.intensity}`
    if (wSig !== lastWeatherSig) {
      lastWeatherSig = wSig
      stage.configureEnvironment({
        scene: 'terrain',
        weather: next.weather.current,
        windStrength: next.weather.windStrength,
        intensity: next.weather.intensity,
        weatherVisible: true,
      })
    }
    if (next.message && next.message !== lastNote) { notify(next.message); lastNote = next.message }
    renderTopStats()
    refreshGuide()
    renderBuildDeck()
    renderWaveCard()
    renderRightPanel()
    renderModal()
    loading.hidden = true
  }

  function choose(kind) {
    chosen = chosen === kind ? null : kind
    uiAudio.play(chosen ? 'uiCmd' : 'uiClose')
    wallDragStart = null
    if (chosen) { inspecting = null; squadSelected = false }
    renderBuildDeck(); renderRightPanel(); updateGhost()
  }

  const pointer = e => local(stage.camera.ground({x: e.clientX, y: e.clientY}))

  function onMove(e) {
    cursor = pointer(e)
    if (panDrag) {
      stage.camera.pan(panDrag.x - e.clientX, panDrag.y - e.clientY)
      panDrag = {x: e.clientX, y: e.clientY}
      cursor = pointer(e)
    }
    updateGhost()
  }

  function onDown(e) {
    if (e.button === 1) { panDrag = {x: e.clientX, y: e.clientY}; e.preventDefault(); return }
    if (e.button !== 0 || !frame) return
    cursor = pointer(e)
    if (chosen) {
      if (chosen === 'wall') { wallDragStart = {...cursor}; updateGhost(); return }
      const pt = snapBuildPoint(chosen, cursor.x, cursor.y)
      match?.place(chosen, pt.x, pt.y)
      return
    }
    // Check squad hit first
    const hitSquad = frame.squad?.members?.some(m => !m.downed && distance(cursor, m) <= 32)
    if (hitSquad) {
      squadSelected = true; inspecting = null; lastRightSig = ''; renderRightPanel(); return
    }
    // Check ready POI click
    const hitPoi = frame.pois?.find(p => distance(cursor, p) <= p.r * 0.85)
    if (hitPoi) {
      squadSelected = true; inspecting = null; lastRightSig = ''
      match?.squadMove(hitPoi.x, hitPoi.y, true)
      spawnFxVisual({kind: 'order', x: hitPoi.x, y: hitPoi.y, tx: hitPoi.x, ty: hitPoi.y}, performance.now())
      renderRightPanel()
      return
    }
    // Check building hit
    const hitB = frame.buildings
      .filter(b => Math.abs(cursor.x - b.x) <= b.width / 2 + 6 && Math.abs(cursor.y - b.y) <= b.height / 2 + 6)
      .sort((a, b) => distance(cursor, a) - distance(cursor, b))[0]
    inspecting = hitB?.id ?? null
    squadSelected = false
    lastRightSig = ''
    renderRightPanel()
  }

  function onUp(e) {
    panDrag = null
    if (e.button === 0 && chosen === 'wall' && wallDragStart && cursor) {
      match?.placeWallLine(wallDragStart, cursor)
      wallDragStart = null
      updateGhost()
    }
  }

  function onContext(e) {
    e.preventDefault()
    if (chosen) {
      uiAudio.play('uiClose')
      chosen = null; wallDragStart = null
      renderBuildDeck(); updateGhost(); return
    }
    if (!frame) return
    const pt = pointer(e)
    const nearEnemy = frame.enemies?.some(en => distance(pt, en) < 110)
    const nearPoi = frame.pois?.some(p => distance(pt, p) < p.r + 40)
    squadSelected = true; inspecting = null; lastRightSig = ''
    match?.squadMove(pt.x, pt.y, Boolean(nearEnemy || nearPoi || e.shiftKey))
    spawnFxVisual({kind: 'order', x: pt.x, y: pt.y, tx: pt.x, ty: pt.y}, performance.now())
    renderRightPanel()
  }

  const onWheel = e => { e.preventDefault(); stage.camera.zoom({x: e.clientX, y: e.clientY}, e.deltaY); cursor = pointer(e); updateGhost() }

  function onKey(e) {
    if (['SELECT', 'INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return
    if (e.code === 'KeyM' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && music) {
      muted = !muted
      music.mute(muted)
      uiAudio.mute(muted)
      if (!muted) uiAudio.play('click')
      notify(muted ? '声音已关闭' : '声音已开启')
      return
    }
    if (e.code === 'Escape') {
      if (chosen) uiAudio.play('uiClose')
      chosen = null; wallDragStart = null; updateGhost(); renderBuildDeck(); e.preventDefault(); return
    }
    if (e.code === 'F1') {
      if (!e.repeat) uiAudio.play('uiGroup')
      squadSelected = true; inspecting = null; chosen = null; lastRightSig = ''
      if (frame?.squad?.center) stage.camera.look(world(frame.squad.center))
      renderBuildDeck(); renderRightPanel(); updateGhost(); e.preventDefault(); return
    }
    if (e.code === 'KeyQ' && frame) { if (!e.repeat) uiAudio.play('uiCmd'); match?.squadSkill(); e.preventDefault(); return }
    if (e.code === 'KeyR' && frame) { if (!e.repeat) uiAudio.play('uiCmd'); match?.squadRecall(); e.preventDefault(); return }
    if (e.code === 'Space' && frame) {
      const target = squadSelected ? frame.squad.center : {x: 960, y: 1140}
      stage.camera.look(world(target)); e.preventDefault(); return
    }
    if (e.code === 'Tab') {
      uiAudio.play('uiTab')
      const idx = TABS.findIndex(t => t.id === activeTab)
      activeTab = TABS[(idx + 1) % TABS.length].id
      renderBuildDeck(); e.preventDefault(); return
    }
    if (/^Digit[1-7]$/.test(e.code) && frame) {
      const tab = TABS.find(t => t.id === activeTab)
      const kind = tab?.keys[Number(e.code.slice(-1)) - 1]
      if (kind) { choose(kind); e.preventDefault() }
      return
    }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      keyPressed.add(e.code); e.preventDefault()
    }
  }

  const onKeyUp = e => keyPressed.delete(e.code)
  const onBlur = () => { uiAudio.stop(); keyPressed.clear(); panDrag = null; wallDragStart = null }
  const onResize = () => stage.resize()
  const unlockAudio = () => { uiAudio.unlock(); music?.unlock() }
  const syncVisibility = () => {
    if (document.hidden) uiAudio.stop()
    music?.setHidden(document.hidden)
  }
  syncVisibility()
  const listeners = [
    [window, 'pointerdown', unlockAudio, true], [window, 'keydown', unlockAudio, true], [window, 'click', unlockAudio, true],
    [panel, 'pointerover', e => { if (isUiHover(e)) uiAudio.play('uiHover') }],
    [document, 'visibilitychange', syncVisibility],
    [arena, 'pointermove', onMove], [arena, 'pointerdown', onDown],
    [window, 'pointerup', onUp], [arena, 'contextmenu', onContext],
    [arena, 'wheel', onWheel, {passive: false}], [window, 'keydown', onKey],
    [window, 'keyup', onKeyUp], [window, 'blur', onBlur], [window, 'resize', onResize],
  ]
  for (const [target, type, handler, opts] of listeners) target.addEventListener(type, handler, opts)

  panel.addEventListener('click', e => {
    const btn = e.target.closest('button')
    if (!btn) return
    if (btn.dataset.tab) { uiAudio.play('uiTab'); activeTab = btn.dataset.tab; renderBuildDeck(); return }
    if (btn.dataset.build) { choose(btn.dataset.build); return }
    if (!btn.dataset.action) uiAudio.play(btn.dataset.perk || btn.dataset.choice ? 'uiAction' : 'uiCmd')
    if (btn.dataset.perk) { match?.choosePerk(btn.dataset.perk); return }
    if (btn.dataset.poi && btn.dataset.choice) { match?.resolvePoi(btn.dataset.poi, btn.dataset.choice); return }
    if (btn.dataset.gotoPoi && frame) {
      const poi = frame.pois.find(p => p.id === btn.dataset.gotoPoi)
      if (poi) {
        match?.squadMove(poi.x, poi.y, true)
        stage.camera.look(world(poi))
        spawnFxVisual({kind: 'order', x: poi.x, y: poi.y, tx: poi.x, ty: poi.y}, performance.now())
      }
      return
    }
    if (btn.dataset.recallZone) { match?.squadRecall(btn.dataset.recallZone); return }
    if (btn.dataset.garrison && frame) {
      match?.setGarrisonPlan(frame.defense.targetGarrison + Number(btn.dataset.garrison))
      return
    }
    if (btn.dataset.zone && frame) {
      const z = frame.defense.zones.find(x => x.id === btn.dataset.zone)
      if (z) match?.setGarrisonPlan(frame.defense.targetGarrison, {[z.id]: Math.max(0, z.target + Number(btn.dataset.delta))})
      return
    }
    const act = btn.dataset.action
    if (!act) return
    if (act === 'home') {
      uiAudio.play('uiNav')
      const url = new URL(location.href)
      url.search = '?menu=1'
      if (muted) url.searchParams.set('muted', '1')
      location.href = url.href
      return
    }
    if (act === 'mode-toggle') uiAudio.play('uiTab')
    else if (act === 'pause') uiAudio.play(paused ? 'uiClose' : 'uiPopup')
    else if (act === 'guide-toggle') uiAudio.play(guideHidden ? 'uiPopup' : 'uiClose')
    else if (act === 'dismiss-modal' || act === 'clear-inspect') uiAudio.play('uiClose')
    else if (act === 'select-squad') uiAudio.play('uiGroup')
    else if (['start-wave', 'early-wave', 'advance-chapter', 'retry-checkpoint', 'reset'].includes(act)) uiAudio.play('uiPlay')
    else if (act !== 'load') uiAudio.play('uiCmd')
    if (act === 'reset') { chosen = null; inspecting = null; squadSelected = false; updateGhost(); match?.reset(frame?.mode); return }
    if (act === 'mode-toggle' && frame) { match?.setMode(frame.mode === 'campaign' ? 'endless' : 'campaign'); return }
    if (act === 'pause') { match?.pause(!paused); return }
    if (act === 'save') { match?.exportSave(); return }
    if (act === 'load') {
      try {
        const raw = localStorage.getItem(SAVE_KEY)
        if (!raw) { notify('尚未找到本机存档。', true); return }
        uiAudio.play('uiAction')
        match?.importSave(raw)
      } catch { notify('浏览器存储不可用，无法读档。', true) }
      return
    }
    if (act === 'focus-hq') { stage.camera.look(world({x: 960, y: 1140})); return }
    if (act === 'select-squad') {
      squadSelected = true; inspecting = null; chosen = null; lastRightSig = ''
      if (frame?.squad?.center) stage.camera.look(world(frame.squad.center))
      renderBuildDeck(); renderRightPanel(); updateGhost(); return
    }
    if (act === 'guide-toggle') {
      guideHidden = !guideHidden
      panel.querySelector('.fd-guide-body').hidden = guideHidden
      btn.textContent = guideHidden ? '展开' : '收起'
      return
    }
    if (!frame) return
    if (act === 'guide-build' || act === 'guide-place') {
      refreshGuide(true)
      if (!guide?.kind) return
      if (act === 'guide-build' && guide.point) {
        chosen = null; cursor = null
        stage.camera.look(world(guide.point))
        match?.place(guide.kind, guide.point.x, guide.point.y)
        updateGhost()
      } else {
        const tab = TABS.find(t => t.keys.includes(guide.kind))
        if (tab) activeTab = tab.id
        chosen = guide.kind; inspecting = null; squadSelected = false
        if (guide.point) { cursor = guide.point; stage.camera.look(world(guide.point)) }
        renderBuildDeck(); renderRightPanel(); updateGhost()
      }
      return
    }
    if (act === 'start-wave') { match?.startWave(); return }
    if (act === 'early-wave') { match?.triggerEarlyWave(); return }
    if (act === 'advance-chapter') { dismissedModalKey = ''; match?.advanceChapter(); return }
    if (act === 'retry-checkpoint') { dismissedModalKey = ''; match?.retryCheckpoint(); return }
    if (act === 'dismiss-modal') {
      dismissedModalKey = `win:${frame.chapter}:${frame.wave.waveNumber}`
      read('modal').hidden = true
      return
    }
    if (act === 'repair-all') { match?.repairAll(); return }
    if (act === 'squad-skill') { match?.squadSkill(); return }
    if (act === 'squad-recall') { match?.squadRecall(); return }
    if (act === 'upgrade-building' && inspecting) { match?.upgradeBuilding(inspecting); return }
    if (act === 'toggle-facility' && inspecting) {
      const b = frame.buildings.find(x => x.id === inspecting)
      if (b) match?.setEnabled(b.id, !b.enabled)
      return
    }
    if (act === 'clear-inspect') { inspecting = null; lastRightSig = ''; renderRightPanel(); return }
  })

  panel.addEventListener('change', e => {
    const sel = e.target.closest('select')
    if (!sel) return
    uiAudio.play('click')
    const type = sel.dataset.select
    if (type === 'priority') match?.setArrivalPriority(sel.value)
    else if (type === 'gate-policy' && inspecting) match?.setGatePolicy(inspecting, sel.value)
    else if (type === 'armory-mode' && inspecting) match?.setArmoryMode(inspecting, sel.value)
  })

  mapCanvas.addEventListener('click', e => {
    uiAudio.play('uiMinimap')
    const rect = mapCanvas.getBoundingClientRect()
    const p = {x: (e.clientX - rect.left) / rect.width * mapWidth, y: (e.clientY - rect.top) / rect.height * mapHeight}
    stage.camera.look(world(p))
  })
  mapCanvas.addEventListener('contextmenu', e => {
    uiAudio.play('uiMinimap')
    e.preventDefault()
    const rect = mapCanvas.getBoundingClientRect()
    const p = {x: (e.clientX - rect.left) / rect.width * mapWidth, y: (e.clientY - rect.top) / rect.height * mapHeight}
    match?.squadMove(p.x, p.y, true)
    spawnFxVisual({kind: 'order', x: p.x, y: p.y, tx: p.x, ty: p.y}, performance.now())
  })

  stage.camera.setMap(map)
  stage.camera.look(world({x: 1020, y: 1060}))
  stage.resize()

  function render(now) {
    if (disposed) return
    const dt = Math.max(0, Math.min(.05, (now - last) / 1000))
    last = now
    const dx = (keyPressed.has('KeyD') || keyPressed.has('ArrowRight') ? 1 : 0) - (keyPressed.has('KeyA') || keyPressed.has('ArrowLeft') ? 1 : 0)
    const dy = (keyPressed.has('KeyS') || keyPressed.has('ArrowDown') ? 1 : 0) - (keyPressed.has('KeyW') || keyPressed.has('ArrowUp') ? 1 : 0)
    if (dx || dy) stage.camera.pan(dx * dt * 820, dy * dt * 820)
    if (frame) {
      syncVisuals(now)
      updateGhost()
      drawGuideMarker(now)
      drawMap()
      stage.draw({
        frame: emptyStageFrame(frame.tick, map), view: stage.camera.bounds(),
        selection: [], mode: '', cursor: null, speed: 1, scenario: 'training', modal: '', selectSeq: 0,
      }, undefined, now, true, undefined, undefined)
      if (music && loading.hidden) {
        const over = frame.objective.defeated || frame.objective.stageComplete
        music.updateScore({
          scenario: 'training', playerRace: 'terran', winner: null, playing: !over, paused, muted,
          combat: frame.fx?.some(fx => fx.kind === 'hit' || fx.kind === 'shot' || fx.kind === 'breach'),
        })
      }
    }
    raf = requestAnimationFrame(render)
  }

  const dispose = () => {
    if (disposed) return
    disposed = true
    cancelAnimationFrame(raf)
    uiAudio.stop()
    music?.dispose()
    match?.dispose()
    for (const [target, type, handler, opts] of listeners) target.removeEventListener(type, handler, opts)
    for (const item of instances.values()) releaseInstance(item)
    instances.clear()
    for (const bar of hpBars.values()) bar.el.remove()
    hpBars.clear()
    for (const fx of activeFx) {
      if (!fx.mesh.geometry.userData?.shared) fx.mesh.geometry.dispose()
      fx.mesh.material.dispose()
      fx.mesh.removeFromParent()
    }
    activeFx.length = 0
    for (const g of ghosts) g.dispose()
    factory.dispose()
    markerRing?.geometry.dispose(); markerRing?.material.dispose()
    root.removeFromParent()
    stage.dispose(); tags.remove(); panel.remove()
  }
  window.addEventListener('pagehide', dispose, {once: true})

  try {
    match = await createMatch({
      snapshot: accept,
      placement: result => {
        if (result.ok) {
          if (chosen !== 'wall') { inspecting = result.id ?? null; chosen = null; cursor = null }
          updateGhost()
          notify('施工已安排。')
        } else {
          notify(result.reason ?? '位置无法建造。', true)
        }
        lastRightSig = ''
        renderBuildDeck(); renderRightPanel()
      },
      saved: raw => {
        try {
          localStorage.setItem(SAVE_KEY, raw)
          notify('当前殖民地、小队与防线状态已保存至本机存档。')
        } catch {
          notify('浏览器本地存储不可用，保存失败。', true)
        }
      },
      error: message => { notify(message, true); loading.hidden = true },
    })
    raf = requestAnimationFrame(render)
  } catch (error) {
    dispose()
    throw error
  }
}
