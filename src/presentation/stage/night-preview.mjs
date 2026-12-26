// The direct preview borrows the battlefield canvas. Keep the command deck
// laid out so minimap and housing measurements survive the round trip.
const css = `
html.night-preview-clean :is(#arena, #labels) { --bottom:0px }
html.night-preview-clean #hud[data-relief]::after { content:none }
html.night-preview-clean #hud > :is(.hud-top, .hud-deck, .hud-relief, .hud-left-rail,
  .extra-groups, .match-tutorial, .lesson-marker, .ambush-edges) { visibility:hidden }
#environment-controls #night-preview-toggle, #environment-controls #storm-foundry-actions button {
  padding:6px 12px;
  color:#f6e5c7; background:#11171bd9; border:1px solid #e4c79c70;
  border-radius:4px; font:12px/1.5 system-ui,sans-serif; letter-spacing:.06em;
}
#night-preview-toggle, #storm-foundry-actions {position:fixed; top:66px; right:22px}
#storm-foundry-actions {display:flex; right:114px; gap:5px}
html.night-preview-clean #environment-controls :is(#night-preview-toggle,#storm-foundry-actions) { top:20px }
#environment-controls:has(#storm-foundry-actions) #night-preview-toggle {animation:none}
#environment-controls #storm-foundry-actions button:hover {border-color:#f5c280; background:#45321e}
#environment-controls:has(#storm-foundry-actions) :is(#night-preview-toggle,#storm-foundry-actions) {opacity:.83}
#environment-controls #night-preview-toggle:not(:hover):not(:focus-visible) {
  animation:night-preview-fade .6s ease-out 2.5s forwards;
}
@keyframes night-preview-fade { to { opacity:.06 } }
html:not(.night-preview-clean) #gm-toggle:not([hidden]) ~ :is(#night-preview-toggle,#storm-foundry-actions) { top:calc(var(--top) + 52px) }
body:has(> #battle-loader-overlay:not([hidden])) :is(#night-preview-toggle,#storm-foundry-actions),
#gm-panel:not([hidden]) ~ :is(#night-preview-toggle,#storm-foundry-actions),
#hud:has(.hud-modal:not([hidden]), .hud-guard-host:not([hidden])) ~ #environment-controls :is(#night-preview-toggle,#storm-foundry-actions) {
  display:none;
}
`

export class NightPreview {
  constructor(stage, foundry = false) {
    this.stage = stage
    this.style = document.createElement('style')
    this.style.textContent = css
    document.head.append(this.style)
    const toggle = this.toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.id = 'night-preview-toggle'
    toggle.setAttribute('aria-controls','hud')
    toggle.addEventListener('click', () => {
      this.setClean(!this.clean)
      toggle.blur()
    })
    // The existing controls container already isolates pointer/keyboard input.
    stage.controls.root.append(toggle)
    if (foundry) {
      const bar=this.actions=document.createElement('div')
      bar.id='storm-foundry-actions'
      bar.hidden=true
      bar.innerHTML='<button type="button" id="storm-foundry-compare">对照原厂</button><button type="button" id="storm-foundry-focus">定位厂房</button>'
      bar.querySelector('#storm-foundry-compare').onclick=()=>{
        stage.controls.root.querySelector('#environment-foundry-compare').click()
      }
      bar.querySelector('#storm-foundry-focus').onclick=()=>{
        const target=stage.environment?.foundryFocus()
        if(target)stage.locateStyle(target)
        stage.controls.refresh()
      }
      stage.controls.root.append(bar)
    }
    this.setClean(true)
  }
  setClean(clean) {
    this.clean = clean
    this.toggle.textContent = clean ? '显示界面' : '隐藏界面'
    document.documentElement.classList.toggle('night-preview-clean', clean)
    this.stage.resize()
  }
  dispose() {
    this.actions?.remove()
    this.toggle.remove()
    this.style.remove()
    document.documentElement.classList.remove('night-preview-clean')
    if (this.clean) this.stage.resize()
  }
}
