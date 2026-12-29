import {GM_TECH_ABILITIES, GM_UPGRADE_CHAINS, STARCRAFT_CHEATS, gmAllowsUpgrade} from '../../domain/shared.ts'
import {FACTIONS} from '../../units/sc2-terran.ts'

const QUICK_CHEAT_IDS = [
  'show_me_the_money',
  'black_sheep_wall',
  'operation_cwal',
  'power_overwhelming',
  'food_for_thought',
  'modify_the_phase_variance',
  'the_gathering',
  'something_for_nothing',
  'medieval_man',
  'whats_mine_is_mine',
  'staying_alive',
  'there_is_no_cow_level',
]

const RACE_TABS = [
  ['terran', FACTIONS.terran+' Terran'],
  ['zerg', '异虫 Zerg'],
  ['protoss', '星灵 Protoss'],
]

export class CheatControl {
  constructor(panel, triggerCheat, options) {
    const quickSpecs = QUICK_CHEAT_IDS
      .map(id => STARCRAFT_CHEATS.find(c => c.id === id))
      .filter(Boolean)

    const buttonsHtml = quickSpecs.map(spec => `
      <button type="button" class="gm-cheat-btn" data-cheat-code="${spec.code}"
        ${spec.toggleKey ? `data-toggle-key="${spec.toggleKey}"` : ''}
        title="${spec.code} · ${spec.descZh}">
        <b>${spec.nameZh}</b>
        <small>${spec.code}</small>
      </button>`).join('')

    const root = document.createElement('div')
    root.id = 'gm-cheats-wrap'
    root.innerHTML = `<style>
#gm-cheats-panel,#gm-tech-panel{border-bottom:1px solid #556157;padding-bottom:10px;margin-bottom:10px}
#gm-cheats-panel summary,#gm-tech-panel summary{cursor:pointer;color:#d8c395;min-height:22px}
#gm-cheats-panel summary span,#gm-tech-panel summary span{float:right;color:#aab7a8;font-size:11px}
#gm-cheats-panel summary span[data-lit="true"],#gm-tech-panel summary span[data-lit="true"]{color:#f5d58e;font-weight:600}
#gm-cheats-panel[open] summary,#gm-tech-panel[open] summary{margin-bottom:7px}
#gm-cheats-panel .gm-cheat-form{display:grid;grid-template-columns:minmax(0,1fr) 54px;gap:5px;margin-bottom:7px}
#gm-cheats-panel #gm-cheat-input{width:100%;min-height:28px;padding:4px 7px;border:1px solid #637871;background:#19272a;color:#eef3ea;font:11.5px/1.3 "DIN Alternate","PingFang SC",system-ui,sans-serif;user-select:text;cursor:text!important}
#gm-cheats-panel #gm-cheat-input::placeholder{color:#859891}
#gm-cheats-panel #gm-cheat-run{min-height:28px;padding:3px 6px;border:1px solid #a6874e;background:linear-gradient(#534629,#362d1b);color:#f7e2ae;font-weight:700;font-size:11.5px}
#gm-cheats-panel .gm-cheat-grid,#gm-tech-panel .gm-tech-macro{display:grid;grid-template-columns:1fr 1fr;gap:5px}
#gm-cheats-panel .gm-cheat-btn,#gm-tech-panel .gm-tech-btn{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:1px;min-height:35px;padding:4px 7px;border:1px solid #566e69;background:linear-gradient(#25393c,#18272a);color:#dceee9;text-align:left}
#gm-cheats-panel .gm-cheat-btn b,#gm-tech-panel .gm-tech-btn b{font-size:11.5px;font-weight:600;color:#e6f2ed;line-height:1.2}
#gm-cheats-panel .gm-cheat-btn small,#gm-tech-panel .gm-tech-btn small{font-size:10px;color:#9cb3ad;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
#gm-cheats-panel .gm-cheat-btn[data-active="true"],#gm-tech-panel .gm-tech-btn[data-active="true"]{border-color:#cfa556;background:linear-gradient(#524222,#322815);box-shadow:inset 0 0 0 1px rgba(247,210,130,0.25)}
#gm-cheats-panel .gm-cheat-btn[data-active="true"] b,#gm-tech-panel .gm-tech-btn[data-active="true"] b{color:#ffe6ad}
#gm-cheats-panel .gm-cheat-btn[data-active="true"] b::before,#gm-tech-panel .gm-tech-btn[data-active="true"] b::before{content:"● ";color:#74f0a8}
#gm-cheats-panel .gm-cheat-btn[data-active="true"] small,#gm-tech-panel .gm-tech-btn[data-active="true"] small{color:#e2c68a}
#gm-tech-panel .gm-tech-btn.primary{border-color:#a8894c;background:linear-gradient(#4c3f24,#2e2616)}
#gm-tech-panel .gm-tech-btn.primary b{color:#fae3af}
#gm-tech-panel .gm-tech-tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin:8px 0 6px}
#gm-tech-panel .gm-tech-tab{min-height:25px;padding:2px 4px;border:1px solid #536964;background:#1b2a2d;color:#b8ccc5;font-size:11px}
#gm-tech-panel .gm-tech-tab[data-selected="true"]{border-color:#c6a25c;background:#3a321f;color:#ffe6b0;font-weight:700}
#gm-tech-panel .gm-tech-subhead{margin:6px 0 4px;font-size:10.5px;color:#b8c7bc;letter-spacing:.04em;display:flex;justify-content:space-between}
#gm-tech-panel .gm-tech-subhead em{font-style:normal;color:#93a79d;font-size:10px}
#gm-tech-panel .gm-tech-list{display:grid;grid-template-columns:1fr 1fr;gap:4px}
#gm-tech-panel .gm-chain-btn{display:flex;align-items:center;justify-content:space-between;gap:4px;min-height:28px;padding:3px 7px;border:1px solid #546c67;background:linear-gradient(#233639,#172528);color:#dceee9;font-size:11px}
#gm-tech-panel .gm-chain-btn i{font-style:normal;font-variant-numeric:tabular-nums;font-size:10.5px;padding:1px 5px;border-radius:3px;background:#101b1d;color:#a8c0b8;border:1px solid #3f5550}
#gm-tech-panel .gm-chain-btn[data-tier="1"],#gm-tech-panel .gm-chain-btn[data-tier="2"]{border-color:#8e8650;background:linear-gradient(#383622,#242317)}
#gm-tech-panel .gm-chain-btn[data-tier="1"] i,#gm-tech-panel .gm-chain-btn[data-tier="2"] i{color:#f7df9c;border-color:#9e884b}
#gm-tech-panel .gm-chain-btn[data-tier="3"]{border-color:#cfa556;background:linear-gradient(#524222,#322815)}
#gm-tech-panel .gm-chain-btn[data-tier="3"] span{color:#ffe6ad;font-weight:600}
#gm-tech-panel .gm-chain-btn[data-tier="3"] i{color:#74f0a8;border-color:#68b88a;background:#142820;font-weight:700}
#gm-cheats-wrap .gm-cheat-tip{margin:6px 0 0;font-size:10.5px;line-height:1.4;color:#9ab0a5}
#gm-cheats-wrap button:hover:enabled{filter:brightness(1.18)}
#gm-cheats-wrap button:disabled,#gm-cheats-wrap input:disabled{cursor:default;opacity:.5}
</style>
<details id="gm-cheats-panel" open>
  <summary>星际秘籍指令<span id="gm-cheats-badge">局内按 Enter 呼出</span></summary>
  <form class="gm-cheat-form" autocomplete="off">
    <input id="gm-cheat-input" type="text" placeholder="输入秘籍、美术场景或科技名（如 美术场景 / show me the money）…" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="输入星际秘籍、场景切换或科技指令">
    <button type="submit" id="gm-cheat-run">执行</button>
  </form>
  <div class="gm-cheat-grid">${buttonsHtml}</div>
  <p class="gm-cheat-tip">局内直接按 Enter 打开底部秘籍指令栏；开关型秘籍再次点击即可关闭。</p>
</details>
<details id="gm-tech-panel" open>
  <summary>科技快速解锁<span id="gm-tech-badge">三族全科技</span></summary>
  <div class="gm-tech-macro">
    <button type="button" class="gm-tech-btn primary" data-cheat-code="tech:all" title="一键解锁我方全部兵种技能、被动科技与 Lv.3 满级攻防护盾">
      <b>全满科技 (技能+Lv.3)</b><small>full tech · 一键毕业</small>
    </button>
    <button type="button" class="gm-tech-btn" data-cheat-code="tech:abilities" title="只解锁全部兵种主动技能与专属被动，保持 0/0 攻防便于测试基础数值">
      <b>全兵种技能与被动</b><small>medieval man · 不改攻防</small>
    </button>
    <button type="button" class="gm-tech-btn" data-cheat-code="tech:combat_step" id="gm-tech-step-btn" title="按星际原版逐级提升全系武器、护甲与护盾 +1 级（Lv.1 → Lv.2 → Lv.3）">
      <b>全系攻防护盾 +1级</b><small>something for nothing</small>
    </button>
    <button type="button" class="gm-tech-btn" data-cheat-code="tech:combat_max" title="直接将全系武器、护甲与护盾拉满至 Lv.3">
      <b>全系攻防护盾 Lv.3</b><small>3/3/3 · 满攻防</small>
    </button>
    <button type="button" class="gm-tech-btn" data-cheat-code="tech:finish_active" title="立即秒完我方当前所有施工建筑、在研科技、变形与产兵队列">
      <b>秒完在建 / 在研队列</b><small>instant finish · 秒完当前</small>
    </button>
    <button type="button" class="gm-tech-btn" data-cheat-code="tech:enemy_all" title="为敌方电脑 AI 一键解锁全套技能与 Lv.3 满攻防">
      <b>敌方电脑全满科技</b><small>enemy tech · 满配对手</small>
    </button>
  </div>
  <div class="gm-tech-tabs" role="tablist" aria-label="种族专项科技切换">
    ${RACE_TABS.map(([r, label]) => `<button type="button" class="gm-tech-tab" data-tech-race="${r}">${label}</button>`).join('')}
  </div>
  <div class="gm-tech-subhead"><span>兵种技能与专属被动</span><em>点击即解锁</em></div>
  <div class="gm-tech-list" id="gm-tech-abilities"></div>
  <div class="gm-tech-subhead"><span>武器 · 护甲 · 护盾等级</span><em>点击+1级 · Shift满级</em></div>
  <div class="gm-tech-list" id="gm-tech-chains"></div>
</details>`

    this.root = root
    this.triggerCheat = triggerCheat
    this.badge = root.querySelector('#gm-cheats-badge')
    this.techBadge = root.querySelector('#gm-tech-badge')
    this.form = root.querySelector('.gm-cheat-form')
    this.input = root.querySelector('#gm-cheat-input')
    this.cheatButtons = [...root.querySelectorAll('#gm-cheats-panel .gm-cheat-btn')]
    this.macroButtons = [...root.querySelectorAll('#gm-tech-panel .gm-tech-btn')]
    this.raceTabButtons = [...root.querySelectorAll('.gm-tech-tab')]
    this.abilitiesHost = root.querySelector('#gm-tech-abilities')
    this.chainsHost = root.querySelector('#gm-tech-chains')
    this.selectedRace = 'terran'
    this.lastPlayerRace = ''
    this.renderedRace = ''
    this.history = []
    this.historyIdx = -1

    this.form.addEventListener('submit', e => {
      e.preventDefault()
      const code = this.input.value.trim()
      if (!code) return
      if (this.history[0] !== code) this.history.unshift(code)
      if (this.history.length > 16) this.history.length = 16
      this.historyIdx = -1
      this.input.value = ''
      triggerCheat(code)
    }, options)

    this.input.addEventListener('keydown', e => {
      if (e.key === 'ArrowUp' && this.history.length > 0) {
        e.preventDefault()
        this.historyIdx = Math.min(this.history.length - 1, this.historyIdx + 1)
        this.input.value = this.history[this.historyIdx]
      } else if (e.key === 'ArrowDown' && this.history.length > 0) {
        e.preventDefault()
        this.historyIdx--
        if (this.historyIdx < 0) {
          this.historyIdx = -1
          this.input.value = ''
        } else {
          this.input.value = this.history[this.historyIdx]
        }
      }
    }, options)

    for (const btn of [...this.cheatButtons, ...this.macroButtons]) {
      btn.addEventListener('click', () => {
        const code = btn.dataset.cheatCode
        if (code) triggerCheat(code)
      }, options)
    }

    for (const tabBtn of this.raceTabButtons) {
      tabBtn.addEventListener('click', () => {
        this.selectedRace = tabBtn.dataset.techRace || 'terran'
        this.#renderRaceTechDom()
        if (this.lastView) this.render(this.lastView)
      }, options)
    }

    this.abilitiesHost.addEventListener('click', e => {
      const btn = e.target.closest('[data-upgrade-id]')
      if (btn && !btn.disabled) triggerCheat('tech:upgrade:' + btn.dataset.upgradeId)
    }, options)

    this.chainsHost.addEventListener('click', e => {
      const btn = e.target.closest('[data-chain-key]')
      if (btn && !btn.disabled) {
        const mode = e.shiftKey ? 'max' : 'step'
        triggerCheat(`tech:chain:${btn.dataset.chainKey}:${mode}`)
      }
    }, options)

    this.#renderRaceTechDom()

    const anchor = panel.querySelector('#gm-ai-panel') ?? panel.querySelector('#gm-marine') ?? panel.querySelector('header')
    anchor.after(root)
  }

  #renderRaceTechDom() {
    const view = this.lastView
    const roster = view?.scenario === 'sc2' ? view.frame?.rosterMode ?? view.rosterMode : undefined
    if (this.renderedRace === this.selectedRace && this.renderedRoster === roster) return
    this.renderedRace = this.selectedRace
    this.renderedRoster = roster
    for (const tabBtn of this.raceTabButtons) {
      tabBtn.dataset.selected = String(tabBtn.dataset.techRace === this.selectedRace)
    }
    const abilities = GM_TECH_ABILITIES.filter(a => a.race === this.selectedRace && gmAllowsUpgrade(a.id, roster))
    this.abilitiesHost.innerHTML = abilities.map(a => `
      <button type="button" class="gm-tech-btn" data-upgrade-id="${a.id}" title="点击立即解锁：${a.nameZh}（${a.unitZh}）· 指令：${a.aliases[0]}">
        <b>${a.nameZh}</b>
        <small>${a.unitZh}</small>
      </button>`).join('')

    const chains = GM_UPGRADE_CHAINS.filter(c => c.race === this.selectedRace)
    this.chainsHost.innerHTML = chains.map(c => `
      <button type="button" class="gm-chain-btn" data-chain-key="${c.key}" data-tier="0" title="左键 +1 级 · Shift+左键直达 Lv.3（${c.nameZh}）">
        <span>${c.nameZh}</span>
        <i>0/3</i>
      </button>`).join('')
  }

  render(view) {
    this.lastView = view
    const ended = view.frame?.winner !== null
    const cheats = view.frame?.cheats ?? {}
    const playerRace = view.frame?.playerRace ?? view.playerRace ?? 'terran'
    if (playerRace !== this.lastPlayerRace) {
      this.lastPlayerRace = playerRace
      this.selectedRace = playerRace
    }
    this.#renderRaceTechDom()

    let activeCount = 0
    for (const btn of this.cheatButtons) {
      const code = btn.dataset.cheatCode
      const isMatchOutcome = code === 'there is no cow level' || code === 'game over man'
      btn.disabled = isMatchOutcome && ended
      const tKey = btn.dataset.toggleKey
      if (tKey) {
        const on = Boolean(cheats[tKey])
        btn.dataset.active = String(on)
        if (on) activeCount++
      }
    }
    this.badge.dataset.lit = String(activeCount > 0)
    this.badge.textContent = activeCount > 0
      ? `已启用 ${activeCount} 项秘籍`
      : '局内按 Enter 呼出'

    const ups = new Set(view.frame?.upgrades ?? [])
    let unlockedSkills = 0
    for (const btn of this.abilitiesHost.querySelectorAll('[data-upgrade-id]')) {
      const id = btn.dataset.upgradeId
      const on = ups.has(id)
      btn.dataset.active = String(on)
      if (on) unlockedSkills++
    }

    const raceChains = GM_UPGRADE_CHAINS.filter(c => c.race === this.selectedRace)
    let totalLevels = 0
    for (const btn of this.chainsHost.querySelectorAll('[data-chain-key]')) {
      const ch = raceChains.find(c => c.key === btn.dataset.chainKey)
      if (!ch) continue
      let tier = 0
      for (let i = 0; i < ch.steps.length; i++) {
        if (ups.has(ch.steps[i])) tier = i + 1
      }
      totalLevels += tier
      btn.dataset.tier = String(tier)
      const badge = btn.querySelector('i')
      if (badge) badge.textContent = tier === 3 ? 'MAX' : `${tier}/3`
    }

    const totalPossible = this.abilitiesHost.childElementCount + raceChains.length * 3
    const currentTotal = unlockedSkills + totalLevels
    this.techBadge.dataset.lit = String(currentTotal > 0)
    this.techBadge.textContent = view.scenario === 'sc2'
      ? `已解锁 ${currentTotal}/${totalPossible}`
      : '经典模式科技'
  }
}
