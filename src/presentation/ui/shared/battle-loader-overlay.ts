import {FACTIONS} from '../../../units/sc2-terran.ts'
import {raceCrests} from './race-crests.ts'
import type {Sc2Race} from '../../../domain/shared.ts'
import type {AssetLoadPolicy} from '../types.ts'
import {v19UiArt} from './v19-art.ts'

export type LoaderSceneKind = 'boot' | 'hangar' | 'battle'

export type BattleLoaderView = {
  readonly kind?: LoaderSceneKind
  readonly title: string
  readonly subtitle: string
  readonly mode?: AssetLoadPolicy
  readonly phaseText: string
  readonly progressPct?: number
  readonly loadedBytes?: number
  readonly totalBytes?: number
  readonly playableBytes?: number
  readonly cachedBytes?: number
  readonly speedBps?: number
  readonly playableReady?: boolean
  readonly persistentCache?: boolean
  readonly playerRace?: Sc2Race
  readonly playerLabel?: string
  readonly foeRace?: Sc2Race | 'random'
  readonly foeLabel?: string
  readonly foeRoleText?: string
}

const RACE_META: Record<Sc2Race, {readonly zh: string, readonly en: string, readonly crest: string}> = {
  wc_human: {zh:'联盟人族', en:'ALLIANCE', crest:raceCrests.wc_human},
  wc_orc: {zh:'兽人', en:'HORDE', crest:raceCrests.wc_orc},
  wc_undead: {zh:'亡灵', en:'UNDEAD', crest:raceCrests.wc_undead},
  wc_nightelf: {zh:'暗夜精灵', en:'NIGHT ELVES', crest:raceCrests.wc_nightelf},
  terran: {zh: FACTIONS.terran, en: 'TERRAN DOMINION', crest:raceCrests.terran},
  zerg: {zh: '异虫', en: 'ZERG SWARM', crest:raceCrests.zerg},
  protoss: {zh: '星灵', en: 'PROTOSS KHALA', crest:raceCrests.protoss},
}

const TACTICAL_TIPS: readonly string[] = [
  '战术提示：混编部队按 Tab 可切换当前子兵种技能卡，屏幕左侧编队图标会同步记住代表兵种。',
  '战术提示：按空格键可在最近 5 处交战警报、建筑完工、新兵就绪与矿脉枯竭位置之间循环跳转。',
  '战术提示：工程车、工蜂与探机在建造或维修完成后会自动就近返回未饱和矿脉采集。',
  '战术提示：按 ~ 键可随时展开右侧生产调度台，无需切屏回主基地即可统筹三族补兵与研发。',
  '战术提示：超过 14 名的混编大军会自动折叠为兵种堆叠卡，双击或 Ctrl+左键可一键提纯该兵种。',
  '对局中按 Enter，输入「显示GM面板」即可指派电脑 AI 或切换天气。',
]

function fmtMb(bytes: number): string {
  return (bytes / 1048576).toFixed(1)
}

function fmtSpeed(bps: number): string {
  if (bps <= 0) return ''
  if (bps >= 1048576) return (bps / 1048576).toFixed(1) + ' MB/s'
  return Math.max(1, Math.round(bps / 1024)) + ' KB/s'
}

/**
 * Full-screen Craft Chronicles loading screen and V19 progress dock.
 * Covers all three scene gates (`boot` -> Main Menu, `hangar` -> Versus Lobby, `battle` -> Match)
 * so every screen reveals 100% complete on Frame 1 with zero black-canvas pop-in.
 */
export class BattleLoaderOverlay {
  private readonly root: HTMLElement
  private readonly pill: HTMLElement
  private onEarlyEnter?: () => void
  private pillHideTimer = 0
  private fadeTimer = 0
  private tipIndex = 0
  private maxPct = 0
  private currentKind: LoaderSceneKind = 'battle'

  // Cached DOM refs for 60fps zero-layout-thrash progress updates
  private readonly artImgEl: HTMLImageElement
  private readonly logoWrapEl: HTMLElement
  private readonly mapPlaqueEl: HTMLElement
  private readonly titleEl: HTMLElement
  private readonly subEl: HTMLElement
  private readonly vsStageEl: HTMLElement
  private readonly allyCardEl: HTMLElement
  private readonly allyCrestEl: HTMLImageElement
  private readonly allyRoleEl: HTMLElement
  private readonly allyNameEl: HTMLElement
  private readonly vsBadgeEl: HTMLElement
  private readonly foeCardEl: HTMLElement
  private readonly foeCrestEl: HTMLImageElement
  private readonly foeRoleEl: HTMLElement
  private readonly foeNameEl: HTMLElement

  private readonly phaseEl: HTMLElement
  private readonly bytesEl: HTMLElement
  private readonly pctEl: HTMLElement
  private readonly fillEl: HTMLElement
  private readonly markEl: HTMLElement
  private readonly markLabelEl: HTMLElement
  private readonly tipEl: HTMLElement
  private readonly cacheNoteEl: HTMLElement
  private readonly earlyBtn: HTMLButtonElement
  private readonly pillTextEl: HTMLElement
  private readonly pillFillEl: HTMLElement

  private readonly onVisibilityChange?: (visible: boolean) => void
  constructor(parent: HTMLElement, onVisibilityChange?: (visible: boolean) => void) {
    this.onVisibilityChange = onVisibilityChange
    const style = document.createElement('style')
    style.textContent = `
      @keyframes bloKenBurns {
        0% { transform: scale(1.0); }
        100% { transform: scale(1.042); }
      }
      @keyframes bloBarSheen {
        0% { background-position: 0 0, 0 0; }
        100% { background-position: 56px 0, 0 0; }
      }
      #battle-loader-overlay {
        position: fixed;
        inset: 0;
        z-index: 160;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        align-items: center;
        overflow: hidden;
        background: #06090d;
        color: #ebe6d5;
        font-family: "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
        user-select: none;
        opacity: 1;
        transition: opacity 220ms ease-out;
      }
      #battle-loader-overlay[data-fading="true"] {
        opacity: 0;
        pointer-events: none !important;
      }
      #battle-loader-overlay[hidden] {
        display: none !important;
      }
      .blo-backdrop {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: center 42%;
        filter: saturate(1.04) contrast(1.04);
        animation: bloKenBurns 16s ease-out forwards;
        pointer-events: none;
      }
      .blo-vignette {
        position: absolute;
        inset: 0;
        pointer-events: none;
        background:
          radial-gradient(ellipse 88% 72% at 50% 44%, rgba(8, 12, 16, 0.08) 0%, rgba(5, 8, 12, 0.62) 76%, rgba(3, 5, 8, 0.92) 100%),
          linear-gradient(180deg, rgba(4, 7, 10, 0.78) 0%, rgba(6, 9, 13, 0.14) 24%, rgba(6, 9, 13, 0.18) 64%, rgba(4, 6, 9, 0.94) 92%, #040608 100%);
      }
      .blo-upper {
        position: relative;
        z-index: 2;
        width: min(1120px, 92vw);
        padding-top: clamp(22px, 4.2vh, 46px);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
        text-align: center;
      }
      .blo-logo-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
      }
      .blo-logo-wrap[hidden], .blo-map-plaque[hidden], .blo-vs-stage[hidden], .blo-combatant[hidden], .blo-vs-medallion[hidden] {
        display: none !important;
      }
      .blo-brand-logo {
        width: min(430px, 66vw);
        max-height: 148px;
        object-fit: contain;
        filter: drop-shadow(0 12px 28px rgba(0, 0, 0, 0.92)) drop-shadow(0 2px 6px rgba(0, 0, 0, 0.85));
      }
      #battle-loader-overlay[data-kind="hangar"] .blo-brand-logo {
        width: min(330px, 54vw);
        max-height: 112px;
      }
      .blo-map-plaque {
        min-width: min(520px, 86vw);
        max-width: min(760px, 92vw);
        padding: 12px 30px 13px;
        background:
          linear-gradient(180deg, rgba(28, 31, 34, 0.92), rgba(13, 16, 19, 0.95)),
          var(--v19-gunmetal-tile, none);
        border: 1px solid #77684b;
        box-shadow:
          0 16px 42px rgba(0, 0, 0, 0.85),
          inset 0 1px 0 rgba(255, 232, 178, 0.22),
          inset 0 -1px 0 rgba(0, 0, 0, 0.9),
          inset 0 0 0 3px rgba(10, 13, 15, 0.82);
      }
      .blo-title {
        margin: 0;
        font-size: clamp(18px, 2.05vw, 24px);
        font-weight: 800;
        color: #f3dfb0;
        letter-spacing: 0.14em;
        text-shadow: 0 2px 8px #000;
      }
      .blo-sub {
        margin: 5px 0 0;
        font-size: 12px;
        color: #b5c0b8;
        letter-spacing: 0.08em;
        text-shadow: 0 1px 3px #000;
      }
      .blo-vs-stage {
        position: relative;
        z-index: 2;
        width: min(980px, 92vw);
        display: flex;
        align-items: center;
        justify-content: center;
        gap: clamp(16px, 2.8vw, 38px);
        margin: auto 0;
      }
      .blo-combatant {
        flex: 0 1 360px;
        min-width: 240px;
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 14px 20px;
        background: linear-gradient(135deg, rgba(22, 26, 30, 0.92), rgba(10, 13, 16, 0.95));
        border: 1px solid #6b614b;
        box-shadow:
          0 18px 46px rgba(0, 0, 0, 0.82),
          inset 0 1px 0 rgba(255, 232, 184, 0.18),
          inset 0 0 24px rgba(0, 0, 0, 0.65);
      }
      .blo-combatant.is-foe {
        flex-direction: row-reverse;
        text-align: right;
      }
      .blo-combatant[data-race="terran"] {
        border-color: #9e7840;
        box-shadow: 0 18px 46px rgba(0,0,0,.84), inset 0 0 26px rgba(214, 146, 52, 0.14), inset 0 1px 0 rgba(255, 224, 162, 0.24);
      }
      .blo-combatant[data-race="zerg"] {
        border-color: #8f4d5e;
        box-shadow: 0 18px 46px rgba(0,0,0,.84), inset 0 0 26px rgba(186, 68, 104, 0.18), inset 0 1px 0 rgba(244, 178, 196, 0.2);
      }
      .blo-combatant[data-race="protoss"] {
        border-color: #5c8fa8;
        box-shadow: 0 18px 46px rgba(0,0,0,.84), inset 0 0 26px rgba(76, 178, 224, 0.18), inset 0 1px 0 rgba(190, 236, 255, 0.24);
      }
      .blo-crest-box {
        width: 64px;
        height: 64px;
        flex: none;
        display: grid;
        place-items: center;
        background: radial-gradient(circle, rgba(255, 214, 136, 0.12), rgba(5, 8, 11, 0.86));
        border: 1px solid rgba(176, 156, 114, 0.42);
        box-shadow: inset 0 2px 8px #000c;
      }
      .blo-crest-box img {
        width: 52px;
        height: 52px;
        object-fit: contain;
        filter: drop-shadow(0 2px 6px #000e);
      }
      .blo-combatant-meta {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }
      .blo-combatant-role {
        font-size: 11px;
        font-weight: 700;
        color: #b7aa8b;
        letter-spacing: 0.12em;
        text-transform: uppercase;
      }
      .blo-combatant-name {
        font-size: 18px;
        font-weight: 800;
        color: #f4e6c3;
        letter-spacing: 0.08em;
        text-shadow: 0 2px 6px #000;
      }
      .blo-vs-medallion {
        width: 54px;
        height: 54px;
        flex: none;
        display: grid;
        place-items: center;
        border-radius: 50%;
        border: 1px solid #a98648;
        background: radial-gradient(circle at 50% 35%, #382c1a, #120f0a 78%);
        box-shadow: 0 10px 28px #000d, inset 0 1px 2px rgba(255, 224, 156, 0.4);
        font: 900 17px/1 "DIN Alternate", "Arial Black", sans-serif;
        color: #f2cf84;
        letter-spacing: 0.08em;
        text-shadow: 0 2px 6px #000;
      }
      .blo-dock {
        position: relative;
        z-index: 2;
        width: min(980px, 92vw);
        margin-bottom: clamp(22px, 3.8vh, 44px);
        padding: 16px 22px 15px;
        background:
          linear-gradient(180deg, rgba(25, 29, 32, 0.94), rgba(11, 14, 17, 0.97)),
          var(--v19-gunmetal-tile, none);
        border: 1px solid #6e634c;
        box-shadow:
          0 22px 58px rgba(0, 0, 0, 0.92),
          inset 0 1px 0 rgba(255, 234, 186, 0.2),
          inset 0 0 0 3px rgba(8, 10, 12, 0.88);
        display: grid;
        gap: 9px;
      }
      .blo-dock::before {
        content: "";
        position: absolute;
        left: 14px;
        right: 14px;
        top: -1px;
        height: 2px;
        background: linear-gradient(90deg, transparent, #d9ae62 50%, transparent);
        opacity: 0.72;
        pointer-events: none;
      }
      .blo-meta-row {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 14px;
      }
      .blo-phase {
        font-size: 13px;
        font-weight: 600;
        color: #e6dfd0;
        letter-spacing: 0.06em;
        text-shadow: 0 1px 3px #000;
      }
      .blo-telemetry {
        display: flex;
        align-items: baseline;
        gap: 14px;
      }
      .blo-bytes {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        color: #9ab5aa;
        font-size: 12px;
        letter-spacing: 0.03em;
        white-space: nowrap;
      }
      .blo-pct {
        font-family: "DIN Alternate", ui-monospace, SFMono-Regular, monospace;
        font-size: 22px;
        font-weight: 800;
        color: #f6dba0;
        letter-spacing: 0.05em;
        min-width: 54px;
        text-align: right;
        text-shadow: 0 0 14px rgba(235, 182, 84, 0.45), 0 1px 3px #000;
      }
      .blo-track-wrap {
        position: relative;
        padding: 2px 0;
      }
      .blo-track {
        position: relative;
        height: 16px;
        background: #06090c;
        border: 1px solid #595343;
        box-shadow:
          inset 0 3px 7px rgba(0, 0, 0, 0.92),
          0 1px 0 rgba(255, 232, 186, 0.12);
        overflow: hidden;
      }
      .blo-track::after {
        content: "";
        position: absolute;
        inset: 0;
        pointer-events: none;
        background: repeating-linear-gradient(
          90deg,
          transparent 0,
          transparent calc(10% - 1px),
          rgba(255, 235, 190, 0.11) calc(10% - 1px),
          rgba(255, 235, 190, 0.11) 10%
        );
      }
      .blo-fill {
        position: relative;
        height: 100%;
        width: 2%;
        background-image:
          repeating-linear-gradient(
            -55deg,
            rgba(255, 255, 255, 0.13) 0,
            rgba(255, 255, 255, 0.13) 10px,
            transparent 10px,
            transparent 22px
          ),
          linear-gradient(90deg, #6e4516 0%, #b87b28 45%, #e8b85c 84%, #fff0be 100%);
        background-size: 56px 100%, 100% 100%;
        animation: bloBarSheen 1.35s linear infinite;
        box-shadow: 0 0 18px rgba(235, 178, 76, 0.55), inset 0 1px 0 rgba(255, 250, 224, 0.55);
        transition: width 110ms ease-out;
      }
      #battle-loader-overlay[data-race="zerg"] .blo-fill {
        background-image:
          repeating-linear-gradient(-55deg, rgba(255,255,255,.12) 0, rgba(255,255,255,.12) 10px, transparent 10px, transparent 22px),
          linear-gradient(90deg, #582032 0%, #9c3d54 46%, #d97848 86%, #ffd9a8 100%);
        box-shadow: 0 0 18px rgba(214, 96, 84, 0.55), inset 0 1px 0 rgba(255, 230, 212, 0.5);
      }
      #battle-loader-overlay[data-race="protoss"] .blo-fill {
        background-image:
          repeating-linear-gradient(-55deg, rgba(255,255,255,.14) 0, rgba(255,255,255,.14) 10px, transparent 10px, transparent 22px),
          linear-gradient(90deg, #1d4d6b 0%, #338ab5 48%, #73d2ea 86%, #e7fbff 100%);
        box-shadow: 0 0 18px rgba(102, 206, 238, 0.58), inset 0 1px 0 rgba(230, 252, 255, 0.65);
      }
      .blo-fill::after {
        content: "";
        position: absolute;
        right: 0;
        top: 0;
        bottom: 0;
        width: 5px;
        background: #fff9df;
        box-shadow: 0 0 12px 2px #ffe49c;
      }
      .blo-mark {
        display: none;
        position: absolute;
        top: 0;
        bottom: 0;
        width: 2px;
        z-index: 2;
        background: #e5c165;
        box-shadow: 0 0 6px #e5c165aa;
        pointer-events: none;
      }
      .blo-mark[data-ready="true"] {
        background: #6ee7c2;
        box-shadow: 0 0 8px #6ee7c2cc;
      }
      .blo-mark-label {
        display: none;
        position: absolute;
        top: -15px;
        transform: translateX(-50%);
        font-size: 10px;
        color: #dfc176;
        letter-spacing: 0.05em;
        white-space: nowrap;
        pointer-events: none;
      }
      .blo-foot {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        padding-top: 3px;
      }
      .blo-tip {
        font-size: 11.5px;
        color: #a4afa8;
        letter-spacing: 0.04em;
      }
      .blo-cache {
        font-size: 11px;
        color: #829990;
        letter-spacing: 0.03em;
      }
      .blo-early-btn {
        padding: 6px 14px;
        border: 1px solid #c5a358;
        background: linear-gradient(180deg, #3b331f, #231e12);
        color: #f7e3a9;
        font: 600 11.5px/1.2 inherit;
        letter-spacing: 0.08em;
        cursor: pointer;
        box-shadow: 0 4px 14px #0008;
      }
      .blo-early-btn:hover {
        filter: brightness(1.18);
        border-color: #ebd08c;
      }
      .blo-early-btn[hidden] {
        display: none !important;
      }
      #battle-stream-pill {
        position: fixed;
        left: 14px;
        top: calc(var(--top, 44px) + 10px);
        z-index: 30;
        padding: 5px 11px;
        border: 1px solid #4d635c;
        background: #10191de6;
        color: #cbe0d7;
        font: 11px/1.35 "PingFang SC", system-ui, sans-serif;
        letter-spacing: 0.05em;
        display: grid;
        gap: 4px;
        pointer-events: none;
        box-shadow: 0 4px 14px #0008;
      }
      #battle-stream-pill[hidden] {
        display: none !important;
      }
      .bsp-track {
        height: 3px;
        background: #070b0d;
        overflow: hidden;
      }
      .bsp-fill {
        height: 100%;
        width: 0%;
        background: linear-gradient(90deg, #c9a252, #6fe3c1);
        transition: width 120ms linear;
      }
    `
    document.head.append(style)

    const root = document.createElement('div')
    root.id = 'battle-loader-overlay'
    root.hidden = true
    root.dataset.kind = 'boot'
    root.dataset.race = 'terran'
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-label', 'Craft Chronicles 场景装载画面')
    root.innerHTML = `
      <img class="blo-backdrop" src="${v19UiArt.loadingMain}" alt="" aria-hidden="true">
      <div class="blo-vignette" aria-hidden="true"></div>

      <header class="blo-upper">
        <div class="blo-logo-wrap">
          <img class="blo-brand-logo" src="${v19UiArt.starcraftLogo}" alt="Craft Chronicles">
        </div>
        <div class="blo-map-plaque" hidden>
          <h2 class="blo-title">灰烬之地 · 战术训练场</h2>
          <p class="blo-sub"></p>
        </div>
      </header>

      <section class="blo-vs-stage" hidden aria-label="参战阵营">
        <div class="blo-combatant is-ally" data-race="terran">
          <div class="blo-crest-box"><img class="blo-ally-crest" src="${v19UiArt.crestTerran}" alt=""></div>
          <div class="blo-combatant-meta">
            <span class="blo-combatant-role blo-ally-role">我方指挥官 · TERRAN</span>
            <strong class="blo-combatant-name blo-ally-name">${RACE_META.terran.zh}</strong>
          </div>
        </div>
        <div class="blo-vs-medallion" aria-hidden="true">VS</div>
        <div class="blo-combatant is-foe" data-race="zerg">
          <div class="blo-crest-box"><img class="blo-foe-crest" src="${v19UiArt.crestZerg}" alt=""></div>
          <div class="blo-combatant-meta">
            <span class="blo-combatant-role blo-foe-role">对手阵营 · AI</span>
            <strong class="blo-combatant-name blo-foe-name">电脑 AI · 异虫</strong>
          </div>
        </div>
      </section>

      <footer class="blo-dock">
        <div class="blo-meta-row">
          <span class="blo-phase">正在初始化指挥终端与战场资源…</span>
          <div class="blo-telemetry">
            <span class="blo-bytes"></span>
            <span class="blo-pct">0%</span>
          </div>
        </div>
        <div class="blo-track-wrap">
          <div class="blo-mark" data-ready="false"></div>
          <div class="blo-mark-label">可开局</div>
          <div class="blo-track"><div class="blo-fill"></div></div>
        </div>
        <div class="blo-foot">
          <span class="blo-tip">${TACTICAL_TIPS[0]}</span>
          <span class="blo-cache"></span>
          <button type="button" class="blo-early-btn" hidden>基地已就绪 · 提前进场</button>
        </div>
      </footer>
    `
    parent.append(root)
    this.root = root

    this.artImgEl = root.querySelector('.blo-backdrop')!
    this.logoWrapEl = root.querySelector('.blo-logo-wrap')!
    this.mapPlaqueEl = root.querySelector('.blo-map-plaque')!
    this.titleEl = root.querySelector('.blo-title')!
    this.subEl = root.querySelector('.blo-sub')!
    this.vsStageEl = root.querySelector('.blo-vs-stage')!
    this.allyCardEl = root.querySelector('.blo-combatant.is-ally')!
    this.allyCrestEl = root.querySelector('.blo-ally-crest')!
    this.allyRoleEl = root.querySelector('.blo-ally-role')!
    this.allyNameEl = root.querySelector('.blo-ally-name')!
    this.vsBadgeEl = root.querySelector('.blo-vs-medallion')!
    this.foeCardEl = root.querySelector('.blo-combatant.is-foe')!
    this.foeCrestEl = root.querySelector('.blo-foe-crest')!
    this.foeRoleEl = root.querySelector('.blo-foe-role')!
    this.foeNameEl = root.querySelector('.blo-foe-name')!

    this.phaseEl = root.querySelector('.blo-phase')!
    this.bytesEl = root.querySelector('.blo-bytes')!
    this.pctEl = root.querySelector('.blo-pct')!
    this.fillEl = root.querySelector('.blo-fill')!
    this.markEl = root.querySelector('.blo-mark')!
    this.markLabelEl = root.querySelector('.blo-mark-label')!
    this.tipEl = root.querySelector('.blo-tip')!
    this.cacheNoteEl = root.querySelector('.blo-cache')!
    this.earlyBtn = root.querySelector('.blo-early-btn')!

    this.earlyBtn.addEventListener('click', () => {
      this.onEarlyEnter?.()
    })

    const pill = document.createElement('div')
    pill.id = 'battle-stream-pill'
    pill.hidden = true
    pill.innerHTML = `<div class="bsp-text">后台流式装载中…</div><div class="bsp-track"><div class="bsp-fill"></div></div>`
    parent.append(pill)
    this.pill = pill
    this.pillTextEl = pill.querySelector('.bsp-text')!
    this.pillFillEl = pill.querySelector('.bsp-fill')!
  }

  private backdropForKind(kind: LoaderSceneKind): string {
    if (kind === 'boot') return v19UiArt.loadingMain
    if (kind === 'hangar') return v19UiArt.loadingHangar
    return v19UiArt.loadingBattle
  }

  show(view: BattleLoaderView, onEarlyEnter?: () => void): void {
    window.clearTimeout(this.fadeTimer)
    this.fadeTimer = 0
    delete this.root.dataset.fading

    const kind = view.kind ?? 'battle'
    this.currentKind = kind
    this.maxPct = 0
    this.tipEl.textContent = TACTICAL_TIPS[this.tipIndex % TACTICAL_TIPS.length]
    this.tipIndex++

    this.onEarlyEnter = onEarlyEnter
    const targetSrc = this.backdropForKind(kind)
    if (this.artImgEl.getAttribute('src') !== targetSrc) {
      this.artImgEl.src = targetSrc
    }
    if (this.root.hidden) this.onVisibilityChange?.(true)
    this.root.hidden = false
    this.update(view)
  }

  update(view: BattleLoaderView): void {
    const kind = view.kind ?? this.currentKind
    this.currentKind = kind
    this.root.dataset.kind = kind

    const pRace: Sc2Race = view.playerRace ?? 'terran'
    this.root.dataset.race = kind === 'battle' ? pRace : 'terran'

    const total = Math.max(0, view.totalBytes ?? 0)
    const loaded = Math.min(total, Math.max(0, view.loadedBytes ?? 0))
    const rawPct = view.progressPct !== undefined
      ? Math.round(view.progressPct)
      : total > 0
      ? Math.round((loaded / total) * 100)
      : 0
    const pct = Math.min(100, Math.max(this.maxPct, Math.max(0, rawPct)))
    this.maxPct = pct

    // Upper branding & Map plaque
    this.logoWrapEl.hidden = kind === 'battle'
    this.mapPlaqueEl.hidden = kind === 'boot'
    this.titleEl.textContent = view.title
    this.subEl.textContent = view.subtitle

    // Battle VS stage
    if (kind === 'battle') {
      this.vsStageEl.hidden = false
      const allyMeta = RACE_META[pRace]
      this.allyCardEl.dataset.race = pRace
      this.allyCrestEl.src = allyMeta.crest
      this.allyRoleEl.textContent = `指挥官 · ${allyMeta.en}`
      this.allyNameEl.textContent = view.playerLabel || `${allyMeta.zh}部队`

      if (view.foeLabel) {
        const foeRaceKey: Sc2Race = view.foeRace && view.foeRace !== 'random' ? view.foeRace : 'zerg'
        const foeMeta = RACE_META[foeRaceKey]
        this.vsBadgeEl.hidden = false
        this.foeCardEl.hidden = false
        this.foeCardEl.dataset.race = foeRaceKey
        this.foeCrestEl.src = view.foeRace === 'random' ? v19UiArt.victoryCrest : foeMeta.crest
        const rolePrefix = view.foeRoleText ?? '电脑对手'
        this.foeRoleEl.textContent = view.foeRace === 'random' ? `${rolePrefix} · RANDOM` : `${rolePrefix} · ${foeMeta.en}`
        this.foeNameEl.textContent = view.foeLabel
      } else {
        this.vsBadgeEl.hidden = true
        this.foeCardEl.hidden = true
      }
    } else {
      this.vsStageEl.hidden = true
    }

    // Progress bar & telemetry
    this.phaseEl.textContent = view.phaseText
    this.pctEl.textContent = pct + '%'
    this.fillEl.style.width = Math.max(2, pct) + '%'

    if (total > 0) {
      const speedStr = fmtSpeed(view.speedBps ?? 0)
      this.bytesEl.textContent = `${fmtMb(loaded)} / ${fmtMb(total)} MB` + (speedStr ? ` · ${speedStr}` : '')
    } else {
      this.bytesEl.textContent = ''
    }

    const playableBytes = view.playableBytes ?? 0
    const playRatio = total > 0 && playableBytes > 0 ? Math.min(0.88, Math.max(0.08, playableBytes / total)) : 1
    const showDualMark = Boolean(this.onEarlyEnter) && view.mode === 'full' && playRatio < 0.86
    this.markEl.style.display = showDualMark ? 'block' : 'none'
    this.markLabelEl.style.display = showDualMark ? 'block' : 'none'
    if (showDualMark) {
      const playPct = Math.round(playRatio * 100)
      this.markEl.style.left = playPct + '%'
      this.markLabelEl.style.left = playPct + '%'
      this.markEl.dataset.ready = String(Boolean(view.playableReady))
      this.markLabelEl.textContent = view.playableReady ? '✓ 基地就绪' : '基地就绪线'
    }

    this.earlyBtn.hidden = !(Boolean(view.playableReady) && pct < 94 && Boolean(this.onEarlyEnter))

    if (view.persistentCache && (view.cachedBytes ?? 0) > 1048576) {
      this.cacheNoteEl.textContent = `持久缓存命中 ${fmtMb(view.cachedBytes!)} MB`
    } else {
      this.cacheNoteEl.textContent = ''
    }
  }

  async finishAndHide(readyText = '资源装载完毕，正在切入画面…', fast = false): Promise<void> {
    if (this.root.hidden) return
    this.maxPct = 100
    this.phaseEl.textContent = readyText
    this.pctEl.textContent = '100%'
    this.fillEl.style.width = '100%'
    this.earlyBtn.hidden = true
    this.onEarlyEnter = undefined

    const fadeMs = fast ? 80 : 210
    this.root.style.transitionDuration = fadeMs + 'ms'
    this.root.dataset.fading = 'true'
    await new Promise<void>(resolve => {
      window.clearTimeout(this.fadeTimer)
      this.fadeTimer = window.setTimeout(() => {
        this.fadeTimer = 0
        this.root.hidden = true
        this.root.style.transitionDuration = ''
        delete this.root.dataset.fading
        this.onVisibilityChange?.(false)
        resolve()
      }, fadeMs)
    })
  }

  hide(): void {
    window.clearTimeout(this.fadeTimer)
    this.fadeTimer = 0
    delete this.root.dataset.fading
    const wasVisible = !this.root.hidden
    this.root.hidden = true
    if (wasVisible) this.onVisibilityChange?.(false)
    this.onEarlyEnter = undefined
  }

  updateStreamPill(loadedBytes: number, totalBytes: number, done = false): void {
    window.clearTimeout(this.pillHideTimer)
    if (done || totalBytes <= 0 || loadedBytes >= totalBytes) {
      this.pillTextEl.textContent = '✓ 本局阵营资产后台装载完毕 (100%)'
      this.pillFillEl.style.width = '100%'
      this.pill.hidden = false
      this.pillHideTimer = window.setTimeout(() => {
        this.pill.hidden = true
      }, 1800)
      return
    }
    const pct = Math.min(99, Math.round((loadedBytes / totalBytes) * 100))
    this.pillTextEl.textContent = `后台流式装载 ${pct}% · ${fmtMb(loadedBytes)} / ${fmtMb(totalBytes)} MB`
    this.pillFillEl.style.width = Math.max(2, pct) + '%'
    this.pill.hidden = false
  }

  hideStreamPill(): void {
    window.clearTimeout(this.pillHideTimer)
    this.pill.hidden = true
  }

  dispose(): void {
    window.clearTimeout(this.pillHideTimer)
    window.clearTimeout(this.fadeTimer)
    this.root.remove()
    this.pill.remove()
  }
}
