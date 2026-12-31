import type {UiSoundLevel} from '../../../application/contracts.ts'
import {uiSoundLevels} from './audio.ts'
import type {HotkeyPreset, VoiceLang} from '../../../domain/shared.ts'
import {
  getSupportedDisplayResolutions,
  GRAPHICS_PRESETS,
  graphicsQuality,
  resolveActiveResolutionId,
  type GraphicsQualitySnapshot,
} from '../../quality.ts'
import type {AssetCacheStatus, AssetLoadPolicy, SettingsTabId} from '../types.ts'

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function fmtMb(bytes: number): string {
  return (bytes / 1048576).toFixed(0) + ' MB'
}

function fmtSpeed(bps?: number): string {
  if (!bps || bps <= 0) return ''
  return ' · ' + (bps / 1048576).toFixed(1) + ' MB/s'
}

export type SettingHelpSpec = {
  readonly title: string
  readonly desc: string
  readonly timing: 'instant' | 'next-match'
  readonly timingText: string
}

export const SETTINGS_HELP_MAP: Readonly<Record<string, SettingHelpSpec>> = {
  'tab:graphics': {
    title: '画面与性能',
    desc: '调节总体画质档位、分辨率或单独开关阴影、后处理、天气粒子与贴图画质。将鼠标移到任意选项上可查看说明。',
    timing: 'instant',
    timingText: '实时生效',
  },
  'tab:controls': {
    title: '按键与操控',
    desc: '选择适合操作习惯的快捷键预设方案，修改自动保存并立即生效。',
    timing: 'instant',
    timingText: '局内外实时生效',
  },
  'tab:audio': {
    title: '音频与语音',
    desc: '控制全局声音、界面音效和单位语音语言。',
    timing: 'instant',
    timingText: '实时生效',
  },
  'tab:storage': {
    title: '装载与缓存',
    desc: '决定进入对局前是按需分包极速进局，还是全量预读参战阵营的全部二三本科技与阵亡资源。',
    timing: 'next-match',
    timingText: '下次进局生效',
  },
  'graphics:preset': {
    title: '画质预设档位',
    desc: '自动模式按硬件选档，以 60 帧为目标。持续掉帧时降低画质，稳定后可恢复，最高升至极高。电影档仅手动可选。重新选档会清除自定义微调。',
    timing: 'instant',
    timingText: '实时生效',
  },
  'graphics:resolution': {
    title: '分辨率',
    desc: '列出当前显示器支持的标准分辨率。降低渲染分辨率是最直接的帧率提升方式，2D 界面与血条仍保持清晰。',
    timing: 'instant',
    timingText: '实时生效',
  },
  'graphics:shadows': {
    title: '实时太阳阴影',
    desc: '控制战场地形与单位的动态平行光投影。关闭后可显著提升老款核显的流畅度。',
    timing: 'instant',
    timingText: '实时生效',
  },
  'graphics:postDetail': {
    title: '后处理特效（泛光 / AO / 水镜）',
    desc: '包含 HDR 泛光、接地环境光遮蔽与雨洼镜面反射。切至「精简」将跳过这些特效，但保留色调映射、地貌雾效与战争迷雾。',
    timing: 'instant',
    timingText: '实时生效',
  },
  'graphics:weatherLite': {
    title: '天气粒子与植被',
    desc: '「极简」模式会精简雨雪粒子与沙暴体积层数，并关闭动态雪地脚印与默认摇曳草旗，缓解暴雪与沙尘暴下的画面压力。',
    timing: 'instant',
    timingText: '实时生效',
  },
  'graphics:lowVram': {
    title: '贴图画质',
    desc: '「标清」会锁定标清基础贴图并暂停后台高清贴图升档，减少内存与带宽占用；切回「高清」会自动补刷高清贴图。',
    timing: 'instant',
    timingText: '实时生效',
  },
  'controls:preset': {
    title: '快捷键预设方案',
    desc: '切换「左手分区」或「星际标准」快捷键预设方案，局内外实时生效。',
    timing: 'instant',
    timingText: '实时生效',
  },
  'audio:mute': {
    title: '全局音效与配乐',
    desc: '一键开启或静音游戏内所有背景音乐、战斗音效与单位语音应答。',
    timing: 'instant',
    timingText: '实时生效',
  },
  'audio:ui': {
    title: '界面音效',
    desc: '调整菜单、选族、战场指令面板和聊天提示的音量。音乐、单位语音和战斗声保持原有音量。全局静音时所有声音都关闭。',
    timing: 'instant',
    timingText: '本机保存',
  },
  'audio:voiceLang': {
    title: '单位语音语言',
    desc: '切换三族单位与指挥官应答语音为英文原声或中文配音，覆盖出兵、指令、受击与阵亡语音。',
    timing: 'instant',
    timingText: '实时生效',
  },
  'storage:loadMode': {
    title: '战场资产装载策略',
    desc: '「首屏分包」仅在进局前加载基地与初始部队并配合后台静默预载实现秒进；「战前全量」在揭开画面前将本局参战阵营全部模型与阵亡包一次读入内存。',
    timing: 'next-match',
    timingText: '下次进局生效',
  },
  'storage:cache': {
    title: '本地持久缓存',
    desc: '利用浏览器持久存储缓存资源包，下次访问免重复下载；点击右侧按钮可在后台静默拉取全三族完整资源包。',
    timing: 'instant',
    timingText: '后台静默执行',
  },
}

export function renderInspectorContent(spec: SettingHelpSpec): string {
  return `<div class="sg-aside-kicker">选项说明</div>
    <h3 class="sg-aside-title">${escapeHtml(spec.title)}</h3>
    <p class="sg-aside-desc">${escapeHtml(spec.desc)}</p>
    <div class="sg-meta-grid">
      <div class="sg-meta-row"><span>生效时机</span><em class="sg-timing ${spec.timing}">${escapeHtml(spec.timingText)}</em></div>
    </div>`
}

const NAV_ICONS: Record<SettingsTabId, string> = {
  graphics: `<svg viewBox="0 0 20 20" class="sg-nav-ico" aria-hidden="true"><rect x="2.2" y="3.2" width="15.6" height="10.4" rx="1.4"/><path d="M7 16.8h6M10 13.6v3.2"/></svg>`,
  controls: `<svg viewBox="0 0 20 20" class="sg-nav-ico" aria-hidden="true"><rect x="2" y="4.5" width="16" height="11" rx="1.5"/><path d="M5.2 8h1.6m2.4 0h1.6m2.4 0h1.6M5.2 11.8h9.6"/></svg>`,
  audio: `<svg viewBox="0 0 20 20" class="sg-nav-ico" aria-hidden="true"><path d="M3 7.5h3.4L11 3.8v12.4l-4.6-3.7H3z"/><path d="M14.2 7.2a4.2 4.2 0 0 1 0 5.6M16.4 4.8a7.4 7.4 0 0 1 0 10.4"/></svg>`,
  storage: `<svg viewBox="0 0 20 20" class="sg-nav-ico" aria-hidden="true"><rect x="2.8" y="3.2" width="14.4" height="5.4" rx="1.2"/><rect x="2.8" y="11.4" width="14.4" height="5.4" rx="1.2"/><circle cx="6" cy="5.9" r=".9" fill="currentColor" stroke="none"/><circle cx="6" cy="14.1" r=".9" fill="currentColor" stroke="none"/></svg>`,
}

const TAB_TITLES: Record<SettingsTabId, string> = {
  graphics: '画面与性能',
  controls: '按键与操控',
  audio: '音频与语音',
  storage: '装载与缓存',
}

export function renderSettingsModal(
  open: boolean,
  preset: HotkeyPreset,
  voiceLang: VoiceLang,
  muted: boolean,
  assetLoadMode: AssetLoadPolicy = 'stream',
  cacheStatus?: AssetCacheStatus,
  qualitySnap: GraphicsQualitySnapshot = graphicsQuality.snapshot(),
  activeTab: SettingsTabId = 'graphics',
  uiLevel: UiSoundLevel = 'normal',
): string {
  if (!open) return ''
  const isGrid = preset === 'grid'
  const isStd = preset === 'standard'
  const isStreamLoad = assetLoadMode !== 'full'
  const isFullLoad = assetLoadMode === 'full'
  const qMode = qualitySnap.mode
  const p = qualitySnap.profile
  const weatherLite = p.weatherParticleScale <= 0.45 && !p.snowTracks && !p.vegetation
  const resOptions = getSupportedDisplayResolutions()
  const activeResId = resolveActiveResolutionId(qualitySnap, resOptions)
  const resOptionsHtml = resOptions
    .map(o => `<option value="${o.id}"${o.id === activeResId ? ' selected' : ''}>${escapeHtml(o.label)}</option>`)
    .join('')
  const backendBadge = qualitySnap.isWebGPU ? 'WebGPU' : 'WebGL2'

  const graphicsBadge = qualitySnap.hasOverrides
    ? `${p.label} · 自定义`
    : qMode === 'auto'
      ? `自动 · ${p.label}`
      : p.label

  const navItem = (id: SettingsTabId, label: string, sub: string) => {
    const active = activeTab === id
    return `<button
      type="button"
      role="tab"
      aria-selected="${active}"
      class="sg-nav-btn${active ? ' active' : ''}"
      data-ui-cmd="set-settings-tab"
      data-tab="${id}"
    >
      ${NAV_ICONS[id]}
      <span class="sg-nav-text"><b>${label}</b><i>${escapeHtml(sub)}</i></span>
    </button>`
  }

  const graphicsPanel = `<div class="sg-group">
      <div class="sg-group-title"><span>总体画质</span><i></i></div>
      <div class="sg-row" data-setting-help="graphics:preset" tabindex="0">
        <div class="sg-row-label">
          <b>画质预设</b>
          ${qualitySnap.hasOverrides ? '<em class="sg-tag warn">已自定义</em>' : qMode === 'auto' ? `<em class="sg-tag">${escapeHtml(p.label)}</em>` : ''}
        </div>
        <div class="sg-seg sg-quality-presets" role="radiogroup" aria-label="画质预设">
          ${GRAPHICS_PRESETS.map(({id, label, tip}) => {
            const selected = qMode === id && !qualitySnap.hasOverrides
            return `<button type="button" role="radio" aria-checked="${selected}" class="sg-seg-btn${selected ? ' active' : ''}" data-ui-cmd="set-graphics-quality" data-quality="${id}" title="${tip}">${label}</button>`
          }).join('')}
        </div>
      </div>
    </div>

    <div class="sg-group">
      <div class="sg-group-title"><span>显示与渲染</span><i></i></div>

      <div class="sg-row" data-setting-help="graphics:resolution" tabindex="0">
        <div class="sg-row-label">
          <b>分辨率</b>
        </div>
        <select class="sg-select" data-ui-cmd="set-graphics-resolution" aria-label="分辨率">${resOptionsHtml}</select>
      </div>

      <div class="sg-row" data-setting-help="graphics:shadows" tabindex="0">
        <div class="sg-row-label">
          <b>实时太阳阴影</b>
          ${p.shadows ? `<em class="sg-tag">${p.shadowMapSize}px</em>` : ''}
        </div>
        <div class="sg-seg" role="radiogroup" aria-label="实时太阳阴影">
          <button type="button" role="radio" aria-checked="${!p.shadows}" class="sg-seg-btn${!p.shadows ? ' active' : ''}" data-ui-cmd="set-graphics-override" data-key="shadows" data-val="false">关闭</button>
          <button type="button" role="radio" aria-checked="${p.shadows}" class="sg-seg-btn${p.shadows ? ' active' : ''}" data-ui-cmd="set-graphics-override" data-key="shadows" data-val="true">开启</button>
        </div>
      </div>

      <div class="sg-row" data-setting-help="graphics:postDetail" tabindex="0">
        <div class="sg-row-label">
          <b>后处理特效</b>
        </div>
        <div class="sg-seg" role="radiogroup" aria-label="后处理特效">
          <button type="button" role="radio" aria-checked="${p.postDetail <= 0.5}" class="sg-seg-btn${p.postDetail <= 0.5 ? ' active' : ''}" data-ui-cmd="set-graphics-override" data-key="postDetail" data-val="0">精简</button>
          <button type="button" role="radio" aria-checked="${p.postDetail > 0.5}" class="sg-seg-btn${p.postDetail > 0.5 ? ' active' : ''}" data-ui-cmd="set-graphics-override" data-key="postDetail" data-val="1">完整</button>
        </div>
      </div>
    </div>

    <div class="sg-group">
      <div class="sg-group-title"><span>场景与细节</span><i></i></div>

      <div class="sg-row" data-setting-help="graphics:weatherLite" tabindex="0">
        <div class="sg-row-label">
          <b>天气粒子与植被</b>
          ${!weatherLite ? `<em class="sg-tag">${Math.round(p.weatherParticleScale * 100)}%</em>` : ''}
        </div>
        <div class="sg-seg" role="radiogroup" aria-label="天气粒子与植被">
          <button type="button" role="radio" aria-checked="${weatherLite}" class="sg-seg-btn${weatherLite ? ' active' : ''}" data-ui-cmd="set-graphics-override" data-key="weatherLite" data-val="true">极简</button>
          <button type="button" role="radio" aria-checked="${!weatherLite}" class="sg-seg-btn${!weatherLite ? ' active' : ''}" data-ui-cmd="set-graphics-override" data-key="weatherLite" data-val="false">标准</button>
        </div>
      </div>

      <div class="sg-row" data-setting-help="graphics:lowVram" tabindex="0">
        <div class="sg-row-label">
          <b>贴图画质</b>
        </div>
        <div class="sg-seg" role="radiogroup" aria-label="贴图画质">
          <button type="button" role="radio" aria-checked="${p.lowVram}" class="sg-seg-btn${p.lowVram ? ' active' : ''}" data-ui-cmd="set-graphics-override" data-key="lowVram" data-val="true">标清</button>
          <button type="button" role="radio" aria-checked="${!p.lowVram}" class="sg-seg-btn${!p.lowVram ? ' active' : ''}" data-ui-cmd="set-graphics-override" data-key="lowVram" data-val="false">高清</button>
        </div>
      </div>
    </div>`

  const controlsPanel = `<div class="sg-group">
      <div class="sg-group-title"><span>键位预设</span><i></i></div>
      <div class="sg-row" data-setting-help="controls:preset" tabindex="0">
        <div class="sg-row-label">
          <b>快捷键方案</b>
          <em class="sg-tag">${isGrid ? '默认推荐' : '经典原版'}</em>
        </div>
        <div class="sg-seg" role="radiogroup" aria-label="快捷键方案">
          <button type="button" role="radio" aria-checked="${isGrid}" class="sg-seg-btn${isGrid ? ' active' : ''}" data-ui-cmd="set-hotkey-preset" data-preset="grid">左手分区</button>
          <button type="button" role="radio" aria-checked="${isStd}" class="sg-seg-btn${isStd ? ' active' : ''}" data-ui-cmd="set-hotkey-preset" data-preset="standard">星际标准</button>
        </div>
      </div>
    </div>`

  const audioPanel = `<div class="sg-group">
      <div class="sg-group-title"><span>声音输出</span><i></i></div>
      <div class="sg-row" data-setting-help="audio:mute" tabindex="0">
        <div class="sg-row-label">
          <b>全局音效与音乐</b>
        </div>
        <div class="sg-seg" role="radiogroup" aria-label="全局音效">
          <button type="button" role="radio" aria-checked="${muted}" class="sg-seg-btn${muted ? ' active' : ''}" data-ui-cmd="set-mute" data-muted="true">静音</button>
          <button type="button" role="radio" aria-checked="${!muted}" class="sg-seg-btn${!muted ? ' active' : ''}" data-ui-cmd="set-mute" data-muted="false">开启</button>
        </div>
      </div>

      <div class="sg-row" data-setting-help="audio:ui" tabindex="0">
        <div class="sg-row-label"><b>界面音效</b></div>
        <div class="sg-seg" role="radiogroup" aria-label="界面音效">
          ${uiSoundLevels.map(({id, label}) =>
            `<button type="button" role="radio" aria-checked="${uiLevel === id}" class="sg-seg-btn${uiLevel === id ? ' active' : ''}" data-ui-cmd="set-ui-volume" data-level="${id}">${label}</button>`).join('')}
        </div>
      </div>

      <div class="sg-row" data-setting-help="audio:voiceLang" tabindex="0">
        <div class="sg-row-label">
          <b>单位语音语言</b>
        </div>
        <div class="sg-seg" role="radiogroup" aria-label="单位语音语言">
          <button type="button" role="radio" aria-checked="${voiceLang === 'en'}" class="sg-seg-btn${voiceLang === 'en' ? ' active' : ''}" data-ui-cmd="set-voice-lang" data-lang="en">英文原声</button>
          <button type="button" role="radio" aria-checked="${voiceLang === 'zh'}" class="sg-seg-btn${voiceLang === 'zh' ? ' active' : ''}" data-ui-cmd="set-voice-lang" data-lang="zh">中文配音</button>
        </div>
      </div>
    </div>`

  const cachePct = cacheStatus && cacheStatus.totalBytes > 0
    ? Math.min(100, Math.round((cacheStatus.cachedBytes / cacheStatus.totalBytes) * 100))
    : 0
  const cacheComplete = Boolean(cacheStatus && cacheStatus.totalBytes > 0 && cacheStatus.cachedBytes >= cacheStatus.totalBytes * 0.96)
  const cacheHint = cacheStatus?.persistent
    ? cacheStatus.backgroundActive
      ? `后台静默预载中${fmtSpeed(cacheStatus.speedBps)}，二次进局免下载秒进`
      : '已启用浏览器落盘缓存，二次进局免下载秒进'
    : '当前为本地离线直开模式，无需网络缓存'

  const storagePanel = `<div class="sg-group">
      <div class="sg-group-title"><span>进局装载策略</span><i></i></div>
      <div class="sg-row" data-setting-help="storage:loadMode" tabindex="0">
        <div class="sg-row-label">
          <b>资产加载方式</b>
          <em class="sg-tag">${isStreamLoad ? '默认推荐' : '全量预读'}</em>
        </div>
        <div class="sg-seg" role="radiogroup" aria-label="资产装载策略">
          <button type="button" role="radio" aria-checked="${isStreamLoad}" class="sg-seg-btn${isStreamLoad ? ' active' : ''}" data-ui-cmd="set-asset-load-mode" data-load-mode="stream">首屏分包</button>
          <button type="button" role="radio" aria-checked="${isFullLoad}" class="sg-seg-btn${isFullLoad ? ' active' : ''}" data-ui-cmd="set-asset-load-mode" data-load-mode="full">战前全量</button>
        </div>
      </div>
    </div>

    <div class="sg-group">
      <div class="sg-group-title"><span>本地持久缓存</span><i></i></div>
      <div class="sg-storage-card" data-setting-help="storage:cache" tabindex="0">
        <div class="sg-storage-top">
          <b>${cacheStatus && cacheStatus.totalBytes > 0 ? `${fmtMb(cacheStatus.cachedBytes)} / ${fmtMb(cacheStatus.totalBytes)}` : '本地离线资源就绪'}</b>
          <span>${cacheStatus && cacheStatus.totalBytes > 0 ? `${cachePct}%` : '100%'}</span>
        </div>
        <div class="sg-meter-track"><div class="sg-meter-fill tone-low" style="width:${cacheStatus && cacheStatus.totalBytes > 0 ? cachePct : 100}%"></div></div>
        <div class="sg-storage-foot">
          <span>${escapeHtml(cacheHint)}</span>
          ${cacheStatus && cacheStatus.totalBytes > 0 && cacheStatus.persistent ? `<button
            type="button"
            class="sg-ghost-btn v19-btn${cacheStatus.fullCaching ? ' active' : ''}"
            data-ui-cmd="cache-full-client"
            ${cacheStatus.fullCaching || cacheComplete ? 'disabled' : ''}
          >${
            cacheStatus.fullCaching
              ? `缓存中 · ${cacheStatus.fullCachePct}%`
              : cacheComplete
                ? '已完整缓存'
                : '一键缓存全三族包'
          }</button>` : ''}
        </div>
      </div>
    </div>`

  const bodyHtml = activeTab === 'controls'
    ? controlsPanel
    : activeTab === 'audio'
      ? audioPanel
      : activeTab === 'storage'
        ? storagePanel
        : graphicsPanel

  const defaultHelpKey = activeTab === 'graphics'
    ? 'graphics:preset'
    : `tab:${activeTab}`
  const defaultHelp = SETTINGS_HELP_MAP[defaultHelpKey] ?? SETTINGS_HELP_MAP['tab:graphics']

  const canResetGraphics = activeTab === 'graphics' && (qMode !== 'auto' || qualitySnap.hasOverrides || qualitySnap.autoDowngraded)

  return `<div class="shell-guide-backdrop shell-settings-backdrop" role="dialog" aria-modal="true" aria-label="游戏设置">
    <section class="shell-guide-dialog shell-settings-dialog v19-plate-box">
      <header class="sg-header">
        <div class="sg-title-group">
          <h2>游戏设置</h2>
          <span class="sg-crumb">/ ${TAB_TITLES[activeTab]}</span>
        </div>
        <div class="sg-header-right">
          <span class="sg-hw-pill"><i></i>${backendBadge} · ${escapeHtml(p.label)}</span>
          <button type="button" class="sg-close-btn v19-btn" data-ui-cmd="toggle-settings" aria-label="关闭游戏设置" title="关闭 (Esc)">✕</button>
        </div>
      </header>

      <div class="settings-workspace">
        <nav class="sg-nav" role="tablist" aria-orientation="vertical" aria-label="设置分类">
          ${navItem('graphics', '画面与性能', graphicsBadge)}
          ${navItem('controls', '按键与操控', isStd ? '星际标准' : '左手分区')}
          ${navItem('audio', '音频与语音', muted ? '已静音' : (voiceLang === 'en' ? '开启 · 英文' : '开启 · 中文'))}
          ${navItem('storage', '装载与缓存', isFullLoad ? '战前全量' : '首屏分包')}
        </nav>

        <div class="sg-main" role="tabpanel" aria-label="${TAB_TITLES[activeTab]}">
          ${bodyHtml}
        </div>

        <aside class="sg-aside" aria-label="选项说明">
          <div class="sg-inspector" id="settings-inspector-card">
            ${renderInspectorContent(defaultHelp)}
          </div>
        </aside>
      </div>

      <footer class="sg-footer">
        <div class="sg-footer-note">
          <i class="sg-dot"></i>
          <span>${
            qualitySnap.safeBootRecovered
              ? '检测到上次高配置启动异常，已自动恢复本机推荐画质'
              : qualitySnap.hasOverrides
                ? '已启用自定义画面微调 · 修改已自动保存'
                : qMode === 'auto' ? '按本机硬件自动选优 · 修改已自动保存' : '修改已自动保存'
          }</span>
        </div>
        <div class="sg-footer-actions">
          ${activeTab === 'graphics' ? `<button
            type="button"
            class="sg-ghost-btn v19-btn"
            data-ui-cmd="reset-graphics-default"
            ${canResetGraphics ? '' : 'disabled'}
          >恢复自动推荐</button>` : ''}
          <button type="button" class="v19-btn amber sg-done-btn" data-ui-cmd="toggle-settings">完成 · Esc</button>
        </div>
      </footer>
    </section>
  </div>`
}
