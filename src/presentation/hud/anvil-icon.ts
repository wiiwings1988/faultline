// Front view at command-card scale. The two rows of knuckles, amber
// visor and shoulder intakes stay legible when shrunk to a squad tile.
function draw(enemy: boolean, mirror: boolean): string {
  const paint = enemy ? ['#ff9e78','#dc341c','#6f1515'] : ['#76bfff','#215edc','#092967']
  const shoulder = mirror
    ? '<stop stop-color="#6584ab"/><stop offset=".38" stop-color="#e0f5ff"/><stop offset=".47" stop-color="#ffffff"/><stop offset=".50" stop-color="#17222e"/><stop offset="1" stop-color="#050910"/>'
    : '<stop stop-color="#fff8e4"/><stop offset=".42" stop-color="#d9d5ca"/><stop offset="1" stop-color="#69635e"/>'
  const art = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
    <defs>
      <radialGradient id="well"><stop stop-color="#3a5062"/><stop offset="1" stop-color="#080f17"/></radialGradient>
      <linearGradient id="armour" x2="0" y2="1">${shoulder}</linearGradient>
      <linearGradient id="team" x2=".25" y2="1">
        <stop stop-color="${paint[0]}"/><stop offset=".4" stop-color="${paint[1]}"/><stop offset="1" stop-color="${paint[2]}"/>
      </linearGradient>
      <radialGradient id="glass" cx=".32" cy=".22" r=".8">
        <stop stop-color="#fffed7"/><stop offset=".25" stop-color="#ffcf4c"/><stop offset=".6" stop-color="#cd650a"/><stop offset="1" stop-color="#48220d"/>
      </radialGradient>
      <g id="side" stroke="#090e15" stroke-width="3" stroke-linejoin="round">
        <path fill="#535966" d="M20 25l6-16h16l6 17v53H19z"/>
        <path stroke="#161c26" d="M27 15h13m-15 6h17"/>
        <path fill="url(#armour)" d="M4 51l8-21 13-6 27-2-2 31-12 9H11z"/>
        <path fill="url(#team)" d="M4 51l8-21 9-4-6 21 3 15h-7z"/>
        <path fill="#17202b" d="M23 39h17l-3 13H21z"/>
        <path stroke="#8995a1" stroke-width="2" d="M25 43h12m-13 5h12"/>
        <path fill="url(#team)" d="M7 85l9-23 19-5 15 15-6 28-25 3z"/>
        <path fill="#333841" d="M3 88l10-12 28-4 11 11 1 20-11 13-29-1-9-9z"/>
        <g fill="#e7dfcd">
          <path d="M5 90l4-6 8-1 2 21-11 1z"/>
          <path d="M17 83l5-5 9-1 2 25-14 2z"/>
          <path d="M31 77l8-1 5 4 2 20-13 2z"/>
        </g>
        <path stroke="#79592c" stroke-width="5" d="M10 98l5-1m7-2 7-1m7-2 6-1"/>
      </g>
    </defs>
    <rect width="128" height="128" fill="url(#well)"/>
    <path d="M30 46h68v56l-34 21-34-21z" fill="#121822" stroke="#737983" stroke-width="3"/>
    <path stroke="#454d59" stroke-width="5" d="M46 90h36m-36 10h36m-32 10h28"/>
    <use href="#side"/><use href="#side" transform="translate(128) scale(-1 1)"/>
    <g stroke="#10151c" stroke-width="3" stroke-linejoin="round">
      <path fill="url(#armour)" d="M38 39l9-18h34l9 18-5 26-12 17H55L43 65z"/>
      <path fill="url(#team)" d="M53 14h22l4 20H49zM47 59l17 7 17-7-10 18H57z"/>
      <path fill="url(#glass)" d="M47 43l5-10h24l5 10-6 20-11 4-11-4z"/>
    </g>
  </svg>`
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art)
}

const portraits = [draw(false,false), draw(true,false), draw(false,true), draw(true,true)]
export function anvilPortrait(team = 0, mirror = false): string {
  return portraits[(team === 1 ? 1 : 0) + (mirror ? 2 : 0)]
}
