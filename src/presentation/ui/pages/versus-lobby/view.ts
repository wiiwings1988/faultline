import {D, mapLayout, mapSize, type Kind} from '../../../../domain/shared.ts'
import {glyph} from '../../../hud/glyphs.ts'
import {icon} from '../../../hud/icons.ts'
// PLACEHOLDER_SC2: Versus race plates, faction emblems & matchup banner art
import {sc2UiArt} from '../../../sc2/ui-art.ts'
import {escapeHtml, renderTopBar} from '../../shared/top-bar.ts'
import type {RaceId, UIPageContext} from '../../types.ts'
import {MAP_PRESETS} from './map-presets.ts'

const factionEmblems: Record<RaceId, string> = {
  terran: `<img class="sc2-crest-img" alt="" src="${sc2UiArt.crest_terran}">`,
  zerg: `<img class="sc2-crest-img" alt="" src="${sc2UiArt.crest_zerg}">`,
  protoss: `<img class="sc2-crest-img" alt="" src="${sc2UiArt.crest_protoss}">`,
}

const racePlateArt: Record<RaceId, string> = {
  terran: sc2UiArt.race_art_terran,
  zerg: sc2UiArt.race_art_zerg,
  protoss: sc2UiArt.race_art_protoss,
}

const raceCnName: Record<RaceId, string> = {
  terran: '人类',
  zerg: '异虫',
  protoss: '星灵',
}

export function renderVersusLobbyView(ctx: UIPageContext): string {
  const {state} = ctx
  const mapCards = MAP_PRESETS.map(m => {
    const size = mapSize(m.id)
    const layout = mapLayout(m.id)
    const selected = state.selectedMap === m.id
    return `<button type="button" class="lobby-map-item${selected ? ' active' : ''}" data-lobby-map="${m.id}" aria-pressed="${selected}">
      <div><b>${m.name}</b><small>${m.tag}</small></div>
      <span>${size.width}×${size.height} · ${layout.ores.length}矿</span>
    </button>`
  }).join('')

  const localCard = state.localMap ? `<button type="button" class="lobby-map-item${state.selectedMap === 'local' ? ' active' : ''}" data-lobby-map="local" aria-pressed="${state.selectedMap === 'local'}">
    <div><b>本地 · ${escapeHtml(state.localMap.name)}</b><small>外部导入布局 · 风暴矿脊风貌</small></div>
    <span>${escapeHtml(state.localMap.summary)}</span>
  </button>` : ''

  const activePreset = MAP_PRESETS.find(m => m.id === state.selectedMap)
  const activeSize = state.selectedMap === 'local' && state.localMap
    ? state.localMap.region.size
    : mapSize(state.selectedMap)
  const activeLayout = state.selectedMap === 'local' && state.localMap
    ? state.localMap.region.layout
    : mapLayout(state.selectedMap)
  const mapTitle = state.selectedMap === 'local' && state.localMap
    ? '本地 · ' + escapeHtml(state.localMap.name)
    : activePreset?.name ?? '原训练矿区'
  const mapPlayers = state.selectedMap === 'local' && state.localMap
    ? `${activeLayout.starts.length} 个出生点（两队合控）`
    : activePreset?.players ?? ''
  const mapBrief = state.selectedMap === 'local' && state.localMap
    ? '解析本地地图真实通行网格、高地层级、坡道、矿点与气泉，共享风暴矿脊三维地貌渲染。'
    : activePreset?.brief ?? ''

  const isSc2Custom = state.scenario === 'sc2' && state.skinMode === 'custom'
  const isSc2Pure = state.scenario === 'sc2' && state.skinMode === 'sc2'
  const pRace = state.playerRace

  const rosterKinds: readonly {kind: Kind, role: string}[] = state.scenario !== 'sc2'
    ? [
        {kind: 'worker', role: '资源采集'},
        {kind: 'firebat', role: '自研火蝠 07'},
        {kind: 'striker', role: '铁卫·砧式机甲'},
        {kind: 'ranger', role: '游隼火力战车'},
      ]
    : pRace === 'zerg'
      ? [
          {kind: 'sc2_drone', role: '采矿采气 / 肉身化建筑'},
          {kind: 'sc2_queen', role: '孵化幼虫 / 铺菌毯输血'},
          {kind: 'sc2_zergling', role: '一卵双虫 / 变异毒爆虫'},
          {kind: 'sc2_roach', role: '前排重甲 / 变异破坏者'},
          {kind: 'sc2_hydralisk', role: '主力防空 / 变异潜伏者'},
          {kind: 'sc2_mutalisk', role: '刃虫三连弹射机动飞龙'},
          {kind: 'sc2_brood_lord', role: '空对地远程孵化巢虫海'},
          {kind: 'sc2_ultralisk', role: '180° 凯撒巨刃范围顺劈'},
        ]
      : pRace === 'protoss'
        ? [
            {kind: 'sc2_probe', role: '折跃信标放置即走'},
            {kind: 'sc2_zealot', role: '双持灵能刃 / 冲锋突进'},
            {kind: 'sc2_stalker', role: '粒子碎裂炮 / 闪烁瞬移'},
            {kind: 'sc2_high_templar', role: '灵能风暴 / 双人合体执政官'},
            {kind: 'sc2_immortal', role: '刚毅护盾 / 重甲克星'},
            {kind: 'sc2_colossus', role: '跨越悬崖 / 热能射线扫射'},
            {kind: 'sc2_carrier', role: '自动释放 8 架拦截机群'},
            {kind: 'sc2_mothership', role: '群体隐形力场星灵旗舰'},
          ]
        : [
            {kind: 'sc2_scv', role: '基建 / 采矿维修'},
            {kind: isSc2Custom ? 'marine' : 'sc2_marine', role: isSc2Custom ? '自研机枪兵 08' : '原版陆战队员'},
            {kind: isSc2Custom ? 'firebat' : 'sc2_firebat', role: isSc2Custom ? '自研火蝠 07' : '原版重装火蝠'},
            {kind: 'sc2_marauder', role: '重甲克制步兵'},
            {kind: 'sc2_siege_tank', role: '变形远程重炮'},
            {kind: 'sc2_medivac', role: '空投 / 治疗光束'},
            {kind: 'sc2_thor', role: '重型防空机甲'},
            {kind: 'sc2_battlecruiser', role: '大和炮 / 折跃旗舰'},
          ]

  const unitsHtml = rosterKinds.map(({kind, role}) =>
    `<div class="unit-card">
      <span class="unit-card-icon">${icon(kind, state.skinMode) || glyph(kind)}</span>
      <div class="unit-card-copy"><b>${D[kind].name}</b><small>${role}</small></div>
    </div>`,
  ).join('')

  const racePlate = (race: RaceId, title: string, sub: string) => {
    const selected = state.scenario === 'sc2' && pRace === race
    return `<button type="button" class="sc2-race-plate${selected ? ' active' : ''}" data-lobby-race="${race}" aria-pressed="${selected}">
      <img class="race-plate-art" src="${racePlateArt[race]}" alt="">
      <span class="race-plate-scrim" aria-hidden="true"></span>
      <span class="race-icon">${factionEmblems[race]}</span>
      <span class="race-text"><b>${title}</b><small>${sub}</small></span>
    </button>`
  }

  const aiDisplayRace: RaceId = state.aiRace === 'random' ? 'zerg' : state.aiRace
  const aiLabel = state.aiRace === 'random' ? '随机种族' : raceCnName[state.aiRace]

  const rosterTitle = state.scenario !== 'sc2'
    ? '断层前线训练场 01 编制'
    : pRace === 'zerg'
      ? '星际 II 异虫虫群全科技树编制'
      : pRace === 'protoss'
        ? '星际 II 星灵黄金舰队全科技树编制'
        : isSc2Pure
          ? '星际 II 原版远征军编制'
          : '融合自研火蝠 07 ＆ 机枪兵 08 编制'

  return `${renderTopBar(ctx)}
  <main class="shell-stage-versus">
    <aside class="versus-left sc2-frame-box" aria-label="种族与兵种版本设置">
      <header class="versus-panel-head">
        <div><small>SELECT RACE &amp; ROSTER</small><h2>阵营与兵种设置</h2></div>
      </header>

      <div class="sc2-race-list" role="group" aria-label="阵营种族">
        ${racePlate('terran', '人类　TERRAN', '挂件起飞 · 兴奋剂 · 攻城重炮')}
        ${racePlate('zerg', '异虫　ZERG', '幼虫破茧 · 菌毯加速 · 虫群变异')}
        ${racePlate('protoss', '星灵　PROTOSS', '等离子护盾 · 水晶供能 · 折跃灵能')}
      </div>

      <div class="versus-block">
        <label class="block-label">兵种版本（局内 GM 面板也可同局热切）</label>
        <div class="roster-toggle" role="group" aria-label="兵种版本">
          <button type="button" class="sc2-med-btn${isSc2Custom ? ' active' : ''}" data-lobby-mode="sc2-custom" aria-pressed="${isSc2Custom}">
            <b>新做兵种优先</b><small>保留火蝠 07 ＆ 机枪兵 08</small>
          </button>
          <button type="button" class="sc2-med-btn${isSc2Pure ? ' active' : ''}" data-lobby-mode="sc2-pure" aria-pressed="${isSc2Pure}">
            <b>星际 II 原版兵种</b><small>全原版三维模型与数值</small>
          </button>
        </div>
      </div>

      <div class="versus-block">
        <label class="block-label">单位语音配音（局内 GM 也可随时切换）</label>
        <div class="roster-toggle" role="group" aria-label="语音配音">
          <button type="button" class="sc2-med-btn${state.voiceLang === 'zh' ? ' active' : ''}" data-lobby-lang="zh" aria-pressed="${state.voiceLang === 'zh'}">
            <b>中文配音（默认）</b><small>三族国语台词</small>
          </button>
          <button type="button" class="sc2-med-btn${state.voiceLang === 'en' ? ' active' : ''}" data-lobby-lang="en" aria-pressed="${state.voiceLang === 'en'}">
            <b>英文原声</b><small>English Original VO</small>
          </button>
        </div>
      </div>

      <div class="versus-block opponent-box">
        <label class="block-label">对手席位（队伍 2 · 红方 AI 种族）</label>
        <div class="versus-sub-actions" role="group" aria-label="敌方 AI 种族">
          <button type="button" class="sc2-small-btn${state.aiRace === 'terran' ? ' active' : ''}" data-lobby-ai-race="terran">AI 人类</button>
          <button type="button" class="sc2-small-btn${state.aiRace === 'zerg' ? ' active' : ''}" data-lobby-ai-race="zerg">AI 异虫</button>
          <button type="button" class="sc2-small-btn${state.aiRace === 'protoss' ? ' active' : ''}" data-lobby-ai-race="protoss">AI 星灵</button>
          <button type="button" class="sc2-small-btn${state.aiRace === 'random' ? ' active' : ''}" data-lobby-ai-race="random">随机</button>
        </div>
      </div>

      <div class="versus-launch-dock">
        <button type="button" class="sc2-play-btn full" data-lobby-cmd="launch-match" ${state.busy ? 'disabled' : ''}>
          ${glyph('start')}<span><b>${state.busy ? '正在部署战区…' : '开始游戏'}</b><small>进入所选地图立即开战</small></span>
        </button>
        <div class="versus-sub-actions">
          <button type="button" data-lobby-mode="training" class="sc2-small-btn${state.scenario === 'training' ? ' active' : ''}" ${state.busy ? 'disabled' : ''}>旧版训练场 01</button>
          <button type="button" data-ui-nav="main-menu" class="sc2-small-btn" ${state.busy ? 'disabled' : ''}>返回主页</button>
        </div>
      </div>
    </aside>

    <section class="versus-center sc2-frame-box" aria-label="对局席位与出战兵种简报">
      <div class="matchup-hero">
        <img class="matchup-hero-art" src="${racePlateArt[pRace]}" alt="">
        <span class="matchup-hero-scrim" aria-hidden="true"></span>
        <div class="matchup-sides">
          <div class="matchup-side blue">
            <span class="side-crest">${factionEmblems[pRace]}</span>
            <div>
              <small>PLAYER 1 · 蓝方</small>
              <b>指挥官（${raceCnName[pRace]}）</b>
              <span>${state.voiceLang === 'en' ? 'English VO' : '中文配音'}</span>
            </div>
          </div>
          <div class="matchup-vs">VS</div>
          <div class="matchup-side red">
            <div>
              <small>TEAM 2 · 红方</small>
              <b>电脑 AI（${aiLabel}）</b>
              <span>科技运营推进 AI</span>
            </div>
            <span class="side-crest red-tint">${factionEmblems[aiDisplayRace]}</span>
          </div>
        </div>
      </div>

      <div class="roster-showcase">
        <header class="roster-showcase-head">
          <div>
            <small>ACTIVE ARMY ROSTER</small>
            <h3>${raceCnName[pRace]} · ${rosterTitle}</h3>
          </div>
          <span class="shell-badge">${mapTitle}</span>
        </header>
        <div class="unit-card-grid">${unitsHtml}</div>
      </div>
    </section>

    <aside class="versus-right sc2-frame-box" aria-label="地图选择与战术预览">
      <header class="versus-panel-head">
        <div><small>MAP POOL</small><h2>战场地图</h2></div>
        <button type="button" class="lobby-upload sc2-small-btn" data-lobby-cmd="load-map" ${state.busy ? 'disabled' : ''}>导入本地地图…</button>
      </header>

      <div class="radar-card">
        <div class="radar-map-frame">
          <canvas class="shell-map-canvas" width="304" height="184" aria-label="所选地图战术雷达预览"></canvas>
        </div>
        <div class="radar-specs">
          <div class="radar-title-row"><h3>${mapTitle}</h3><span>${activeSize.width} × ${activeSize.height}</span></div>
          <div class="radar-pills"><span>${mapPlayers}</span><span>${activeLayout.ores.length} 处晶矿 · 自动配气泉</span></div>
          <p>${mapBrief}</p>
        </div>
      </div>

      <div class="lobby-map-list">${mapCards}${localCard}</div>
      <p class="lobby-map-note" data-error="${state.lobbyError}">${escapeHtml(state.lobbyNotice)}</p>
    </aside>
  </main>`
}
