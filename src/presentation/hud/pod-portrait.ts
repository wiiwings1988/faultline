// 04A. At squad size, the twin four-cell racks and the two violet lenses
// need distinct silhouettes. Use the same cropped bust for the larger HUD.
export type PodPose = 'folded' | 'ready' | 'aim'

const cache = new Map<string, string>()
export function podPortrait(team = 0, pose: PodPose = 'aim'): string {
  const enemy = team === 1
  const key = [enemy, pose].join('/')
  const cached = cache.get(key)
  if (cached) return cached

  const paint = enemy ? ['#ff9065', '#c53e29', '#571c1d'] : ['#779adb', '#224eae', '#142952']
  // Only the floating lid uses mercury. The suit keeps its enamel.
  const mercury = '<stop stop-color="#647b99"/><stop offset=".33" stop-color="#f0fbff"/><stop offset=".49" stop-color="#a5c9e1"/><stop offset=".51" stop-color="#101927"/><stop offset="1" stop-color="#6c7988"/>'
  const metal = '<stop stop-color="#fff5df"/><stop offset=".4" stop-color="#c7b8a4"/><stop offset="1" stop-color="#675950"/>'
  const rack = pose === 'folded' ? `
    <path fill="#474749" d="M6 10l7-6h21l6 6v73H7z"/>
    <path fill="url(#paint)" d="M7 16h24v55L6 81z"/>
    <path fill="url(#lid)" d="M6 9l5-7h23l6 6-6 6H11z"/>
    <path stroke="#dc9e52" stroke-width="2" d="M7 15v-4m32 4v-4"/>
    <path fill="#171a21" d="M32 21h7v43h-7z"/>
    <use href="#badge" transform="translate(9 30) scale(.87)"/>
    <path stroke="#f8a23b" stroke-width="3" d="M6 57l6 4m-6 2 6 4"/>` : `
    <path fill="#393a42" d="M14 37l12 2 17 28-9 5z"/>
    <path stroke="#dfa75c" stroke-width="5" d="M23 39l10 16"/>
    <path fill="url(#paint)" d="M2 10l18-6 25 9-4 31-18 5L3 37z"/>
    <path stroke="#ffcb6c" d="M4 36l11 5"/>
    <use href="#badge" transform="translate(3 17) skewY(12) scale(.66)"/>
    <path fill="url(#lid)" d="M16 12h27l4 4v25l-5 5H19l-4-5V17z"/>
    <use href="#warhead" x="25" y="23"/><use href="#warhead" x="37" y="23"/>
    <use href="#warhead" x="25" y="35"/><use href="#warhead" x="37" y="35"/>
    <path fill="none" stroke="#eab66d" d="M15 18v-6h6m20 0h6v6M15 40v6h6m20 0h6v-6"/>`
  const raised = pose === 'aim'
  const scopeY = raised ? 82 : 106
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
    <defs>
      <radialGradient id="well"><stop stop-color="#576b79"/><stop offset="1" stop-color="#0a111b"/></radialGradient>
      <linearGradient id="steel" x2=".18" y2="1">${metal}</linearGradient>
      <linearGradient id="lid" x2=".36" y2="1">${mercury}</linearGradient>
      <linearGradient id="paint" x2=".32" y2="1">
        <stop stop-color="${paint[0]}"/><stop offset=".5" stop-color="${paint[1]}"/><stop offset="1" stop-color="${paint[2]}"/>
      </linearGradient>
      <radialGradient id="nose" cx=".31" cy=".25" r=".73"><stop stop-color="#fff5cd"/><stop offset=".62" stop-color="#cca677"/><stop offset="1" stop-color="#65482e"/></radialGradient>
      <linearGradient id="visor" x2="1" y2="0">
        <stop stop-color="#a54308"/><stop offset=".29" stop-color="#ffab15"/><stop offset=".49" stop-color="#fffed9"/><stop offset=".7" stop-color="#ffbc23"/><stop offset="1" stop-color="#aa4907"/>
      </linearGradient>
      <radialGradient id="glass" cx=".3" cy=".3"><stop stop-color="#dfd2ff"/><stop offset=".34" stop-color="#846b93"/><stop offset="1" stop-color="#20192f"/></radialGradient>
      <path id="badge" stroke="none" fill="#fbf7e5" d="M0 0l10 6 10-6v6l-10 6L0 6zm2 10 8 5 8-5v5l-8 5-8-5z"/>
      <circle id="warhead" r="5.5" fill="url(#nose)" stroke="#201912" stroke-width="1"/>
      <g id="rack">${rack}</g>
      <g id="shoulder">
        <circle cx="30" cy="58" r="9" fill="#393a3c"/>
        <circle cx="30" cy="58" r="5" fill="url(#nose)"/>
        <path fill="#535256" d="M8 76l14-8 16 6-10 31-19-5z"/>
        <path fill="url(#steel)" d="M4 80q3-20 22-21l13 13-6 10-23 5z"/>
        <path fill="url(#paint)" d="M6 77q4-16 19-16l11 10-6 8-19 4z"/>
        <path fill="none" stroke="#6b8ac1" stroke-width="1" d="M16 65l6 6-2 10"/>
        <path fill="url(#steel)" d="M41 66l23 14v29L36 99l-7-14z"/>
        <path stroke="#323338" stroke-width="6" d="M36 62l12 20"/>
        <path stroke="#f09622" stroke-width="3" d="M37 84l9 4m-9 2 9 4"/>
      </g>
      <g id="forearm">
        <path fill="url(#steel)" d="M9 94l9-6 23 ${scopeY-95} 4 16L21 115l-10-3z"/>
        <path fill="#373a41" d="M28 ${scopeY-5}l9-6 9 3 1 15-10 6-9-5z"/>
        <path stroke="#928d84" stroke-width="3" d="M33 ${scopeY-4}l7-2m-7 6 7-2m-7 6 7-2"/>
      </g>
      <g id="optic">
        <circle cx="53" r="9" fill="#534e52"/>
        <circle cx="53" r="6.5" fill="url(#glass)"/>
      </g>
    </defs>
    <rect width="128" height="128" fill="url(#well)"/>
    <g stroke="#101219" stroke-width="2.2" stroke-linejoin="round">
      <use href="#rack"/><use href="#rack" transform="translate(128) scale(-1 1)"/>
      <path fill="#282a30" d="M28 78l15-25h42l15 25-10 50H38z"/>
      <path stroke="#474b51" stroke-width="4" d="M41 106h46m-46 8h46m-46 8h46"/>
      <use href="#shoulder"/><use href="#shoulder" transform="translate(128) scale(-1 1)"/>
      <path fill="url(#steel)" d="M41 56V41q2-16 23-16t23 16v15l-9 16-14 5-14-5z"/>
      <path fill="#55565a" d="M56 26h16l4 20H52z"/>
      <path fill="#1b1c21" d="M44 46l20 3 20-3-1 12-19 6-19-6z"/>
      <path fill="url(#visor)" stroke="none" d="M46 49l18 2 18-2-2 7-16 5-16-5z"/>
      <path fill="url(#steel)" d="M50 66l6-5h16l6 5-7 10H57z"/>
      <path stroke="#282936" stroke-width="3" d="M58 67h12m-10 5h8"/>
      <rect x="55" y="30" width="18" height="17" rx="4" fill="#3b3940"/>
      <path stroke="#e6aa58" stroke-width="4" stroke-linecap="round" d="M60 35h.1m7 0h.1m-7 7h.1m7 0h.1"/>
      <use href="#forearm"/><use href="#forearm" transform="translate(128) scale(-1 1)"/>
      <g transform="translate(0 ${scopeY})">
        <rect x="41" y="-11" width="46" height="23" rx="6" fill="#2e3039"/>
        <use href="#optic"/><use href="#optic" transform="translate(128) scale(-1 1)"/>
        <circle cy="-12" cx="64" r="5" fill="${raised ? '#ff4c28' : '#953b2f'}"/>
        <circle cy="-13" cx="63" r="1.7" stroke="none" fill="#ffdfc0"/>
      </g>
    </g>
  </svg>`
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  cache.set(key,url)
  return url
}
