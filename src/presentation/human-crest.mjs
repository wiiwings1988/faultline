// One selection for the HUD and offline armor/portrait exports. See assets/README.md.
const activeId = 'classic'

const profiles = {
  classic: {
    // The compact 24×24 HUD mark omits the outer wings of the casting.
    hud: '<path fill="currentColor" stroke="none" d="M0 21 10 3h5L5 21zm7 0 9-16 8 14h-5l-3-5-4 7z"/><path fill="#cfd4cc" stroke="none" d="m14 21 2-4 2 4z"/>',
    // Solid outlines, centered at the mount, +Y up. The suit owns fitting and depth.
    plates: [
      [[-13,-9],[-2,10],[2,10],[-9,-9]],
      [[-7,-9],[3,8],[13,-9],[1,-9],[-1,-5],[6,-5],[3,.2],[-2.5,-9]],
      [[-26,5],[-12,5],[-14.4,1],[-23,1]],
      [[-22,-1],[-15.5,-1],[-18,-5],[-19.2,-5]],
      [[6.9,5],[25.5,5],[22.7,1],[9.1,1]],
      [[10.4,-1],[21.3,-1],[18.1,-5],[12.7,-5]],
    ],
  },
}

export function selectHumanCrest(id) {
  const profile = profiles[id]
  if (!profile?.hud || !profile?.plates?.length) throw new Error('Unknown or incomplete human crest: ' + id)
  return profile
}

export const humanCrest = selectHumanCrest(activeId)
