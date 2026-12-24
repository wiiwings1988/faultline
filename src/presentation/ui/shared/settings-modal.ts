import type {HotkeyPreset, VoiceLang} from '../../../domain/shared.ts'
import type {AssetCacheStatus, AssetLoadPolicy} from '../types.ts'

function fmtMb(bytes: number): string {
  return (bytes / 1048576).toFixed(0) + ' MB'
}

function fmtSpeed(bps?: number): string {
  if (!bps || bps <= 0) return ''
  return ' · ' + (bps / 1048576).toFixed(1) + ' MB/s'
}

export function renderSettingsModal(
  open: boolean,
  preset: HotkeyPreset,
  voiceLang: VoiceLang,
  muted: boolean,
  assetLoadMode: AssetLoadPolicy = 'stream',
  cacheStatus?: AssetCacheStatus,
): string {
  if (!open) return ''
  const isGrid = preset === 'grid'
  const isStd = preset === 'standard'
  const isStreamLoad = assetLoadMode !== 'full'
  const isFullLoad = assetLoadMode === 'full'

  const bgHint = cacheStatus?.persistent
    ? cacheStatus.backgroundActive
      ? `后台线程静默预载中${fmtSpeed(cacheStatus.speedBps)}（不阻塞主界面帧率，二次进局秒进）`
      : '已启用浏览器落盘缓存（主界面后台静默预载，二次进局免下载秒进）'
    : '当前环境为本地离线模式'

  const cacheBlock = cacheStatus && cacheStatus.totalBytes > 0
    ? `<div class="settings-cache-bar" style="margin-top:10px;padding:9px 12px;border:1px solid #3c4b46;background:#0c1317d9;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
        <div style="font-size:12px;color:#b8c8c0;line-height:1.45">
          <b>本地持久缓存：${fmtMb(cacheStatus.cachedBytes)} / ${fmtMb(cacheStatus.totalBytes)}</b>
          <span style="margin-left:8px;color:#8aa097">${bgHint}</span>
        </div>
        ${cacheStatus.persistent ? `<button
          type="button"
          class="v19-btn${cacheStatus.fullCaching ? ' active' : ''}"
          data-ui-cmd="cache-full-client"
          ${cacheStatus.fullCaching || cacheStatus.cachedBytes >= cacheStatus.totalBytes * 0.96 ? 'disabled' : ''}
        >
          <span>${
            cacheStatus.fullCaching
              ? `正在后台缓存全三族包 · ${cacheStatus.fullCachePct}%`
              : cacheStatus.cachedBytes >= cacheStatus.totalBytes * 0.96
              ? '全三族资产已完整缓存'
              : '一键缓存全三族完整包'
          }</span>
        </button>` : ''}
      </div>`
    : ''

  return `<div class="shell-guide-backdrop shell-settings-backdrop" role="dialog" aria-modal="true" aria-label="游戏设置">
    <section class="shell-guide-dialog shell-settings-dialog v19-boiler-hazard">
      <header class="shell-guide-head">
        <h2>游戏设置 · 操控、音频与装载</h2>
        <button type="button" class="v19-btn" data-ui-cmd="toggle-settings">完成 · Esc</button>
      </header>

      <div class="shell-guide-crt shell-settings-crt v19-crt">
        <div class="settings-section">
          <div class="settings-sec-head">
            <b>战场资产装载策略</b>
            <span>默认启用开局首屏分包极速进局 · 主界面后台线程静默预载，进局后按科技树无感流式补齐</span>
          </div>

          <div class="settings-preset-grid" role="radiogroup" aria-label="资产装载策略选择">
            <button
              type="button"
              role="radio"
              aria-checked="${isStreamLoad}"
              class="settings-preset-card${isStreamLoad ? ' active' : ''}"
              data-ui-cmd="set-asset-load-mode"
              data-load-mode="stream"
            >
              <div class="preset-card-top">
                <b>开局首屏分包进局（默认推荐）</b>
                <em>${isStreamLoad ? '当前启用 · 默认推荐' : '默认推荐'}</em>
              </div>
              <p class="preset-card-sub">第一包仅装载开局首屏核心、地表与初始基地部队（配合主界面后台线程可秒进），二三本科技与阵亡包在局内后台子线程提前流式补齐</p>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked="${isFullLoad}"
              class="settings-preset-card${isFullLoad ? ' active' : ''}"
              data-ui-cmd="set-asset-load-mode"
              data-load-mode="full"
            >
              <div class="preset-card-top">
                <b>战前全科技树预载</b>
                <em>${isFullLoad ? '当前启用' : '全量预读'}</em>
              </div>
              <p class="preset-card-sub">战前将本局参战阵营全部二三本科技树、配音与阵亡模型 100% 装载入内存后再揭开战场画面</p>
            </button>
          </div>
          ${cacheBlock}
        </div>

        <div class="settings-section">
          <div class="settings-sec-head">
            <b>快捷键预设方案</b>
            <span>默认启用方案 A · 局内外实时生效并自动保存</span>
          </div>

          <div class="settings-preset-grid" role="radiogroup" aria-label="快捷键方案选择">
            <button
              type="button"
              role="radio"
              aria-checked="${isGrid}"
              class="settings-preset-card${isGrid ? ' active' : ''}"
              data-ui-cmd="set-hotkey-preset"
              data-preset="grid"
            >
              <div class="preset-card-top">
                <b>方案 A · 左手分区</b>
                <em>${isGrid ? '当前启用 · 默认' : '默认推荐'}</em>
              </div>
              <p class="preset-card-sub">MOBA + RTS 左手三排热区分工，三族通用盲按不跨区</p>
              <div class="preset-keyrows">
                <div><span>上排</span><kbd>Q</kbd><kbd>W</kbd><kbd>E</kbd><kbd>R</kbd><i>主动技能 · 建造 · 产兵</i></div>
                <div><span>中排</span><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><kbd>F</kbd><i>进攻 · 急停 · 坚守 · 巡逻</i></div>
                <div><span>下排</span><kbd>Z</kbd><kbd>X</kbd><kbd>C</kbd><kbd>V</kbd><i>挂件研发 · 撤销 · 起降升本</i></div>
              </div>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked="${isStd}"
              class="settings-preset-card${isStd ? ' active' : ''}"
              data-ui-cmd="set-hotkey-preset"
              data-preset="standard"
            >
              <div class="preset-card-top">
                <b>方案 B · 星际 II 标准</b>
                <em>${isStd ? '当前启用' : '经典原版'}</em>
              </div>
              <p class="preset-card-sub">星际争霸 II 原版英文首字母键位，还原老星际肌肉记忆</p>
              <div class="preset-keyrows">
                <div><span>基建</span><kbd>B</kbd><kbd>V</kbd><kbd>G</kbd><kbd>R</kbd><i>基础/高级建造 · 采集 · 维修</i></div>
                <div><span>战斗</span><kbd>A</kbd><kbd>M</kbd><kbd>S</kbd><kbd>H</kbd><kbd>P</kbd><i>进攻 · 移动 · 停止 · 坚守 · 巡逻</i></div>
                <div><span>招牌</span><kbd>T</kbd><kbd>B</kbd><kbd>V</kbd><kbd>E</kbd><i>兴奋剂/风暴 · 闪烁 · 注卵 · 变形</i></div>
              </div>
            </button>
          </div>
        </div>

        <div class="settings-section">
          <div class="settings-sec-head">
            <b>全局与编队热键（A / B 两套共用 · 零技能冲突）</b>
          </div>
          <div class="settings-global-grid">
            <div><kbd>~</kbd><span>生产调度台（轻按开关 / 按住快造）</span></div>
            <div><kbd>Tab</kbd><span>混编部队切换子兵种技能页</span></div>
            <div><kbd>空格</kbd><span>秒跳最近交战 / 遇袭警报点</span></div>
            <div><kbd>⌫</kbd><span>Backspace 循环定位主基地</span></div>
            <div><kbd>F1</kbd><span>选空闲工人（Ctrl+F1 全选）</span></div>
            <div><kbd>F2</kbd><span>选全军作战部队（双击定位）</span></div>
            <div><kbd>Shift+0–9</kbd><span>将当前单位增编至已有编队</span></div>
            <div><kbd>= / -</kbd><span>调倍速 · <kbd>F10</kbd> 菜单 · <kbd>F12</kbd> 手册</span></div>
          </div>
        </div>

        <div class="settings-section">
          <div class="settings-sec-head">
            <b>音频与语音</b>
          </div>
          <div class="settings-audio-grid">
            <button type="button" class="v19-btn${muted ? '' : ' active'}" data-ui-cmd="toggle-mute">
              <span>全局音效 · <b>${muted ? '已静音' : '开启'}</b></span>
            </button>
            <button type="button" class="v19-btn active" data-ui-cmd="toggle-voice-lang">
              <span>单位配音 · <b>${voiceLang === 'en' ? '英文原声' : '中文配音'}</b></span>
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>`
}
