// Dedicated Warcraft four-faction weapon trajectories, secondary ricochet and
// pierce segments, hero orb discharges, and scale-invariant blade tracks.
// All ages and offsets are deterministic functions of match or clip time so
// pausing and showcase scrubbing reconstruct identical geometry.
import {sat} from './brush.mjs'
import {drawClaw,drawCleave,drawSlash,drawTwin} from './weapon-melee.mjs'
import {
  drawArrow,drawAxe,drawBomb,drawBullet,drawCannon,
  drawFlask,drawGlaive,drawSpear,drawStone,drawWeb,
} from './weapon-ranged.mjs'
import {
  drawAcid,drawArcWeapon,drawChaos,drawFlameWeapon,drawFrostWeapon,
  drawHeroOrb,drawLocust,drawMagicBolt,drawPierce,drawShriek,drawWater,
} from './weapon-magic.mjs'

/** Scale-invariant blade trail shared by battle and showcase. Samples are
 * ordered {tip, root, t} poses for a single blade. Slow wind-up poses stay
 * dark; only fast swings within windowSec emit a thin, short razor ribbon. */
export function drawBladeTrack(b,frames,pal,opts={}) {
  if (!frames || frames.length < 2) return false
  const [hue,hot] = pal
  const now = opts.time ?? frames.at(-1).t
  const windowSec = opts.windowSec ?? .068
  const minSpeed = opts.minSpeed ?? 4.2
  const maxSpeed = opts.maxSpeed ?? 10.5
  const bladeSpan = opts.bladeSpan ?? .56
  let drew = false, prevTip, prevInner, prevStrength = 0
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], c = frames[i]
    const dt = c.t - a.t
    const age = now - c.t
    if (!(dt > 1e-5) || age < -1e-4 || age > windowSec) {
      prevTip = prevInner = undefined
      prevStrength = 0
      continue
    }
    const len = Math.max(1e-3, c.tip.distanceTo(c.root))
    const speed = c.tip.distanceTo(a.tip) / (dt * len)
    const fast = sat((speed - minSpeed) / Math.max(.1, maxSpeed - minSpeed))
    const fade = (1 - sat(age / windowSec)) ** 1.45
    const strength = fast * fade
    const inner = c.tip.clone().lerp(c.root, bladeSpan)
    if (strength > .02) {
      const aInner = prevInner ?? a.tip.clone().lerp(a.root, bladeSpan)
      const aTip = prevTip ?? a.tip
      const aStr = prevStrength > .02 ? prevStrength : strength * .55
      b.light.quad(aInner, aTip, c.tip, inner, hue, .44 * aStr, .44 * strength)
      b.line(aTip, c.tip, Math.max(.18, len * .045) * strength, hot, .94 * strength,
        Math.max(.14, len * .035) * aStr, .94 * aStr)
      drew = true
    }
    prevTip = c.tip
    prevInner = inner
    prevStrength = strength
  }
  return drew
}

export function drawWeaponProjectile(b,models,s,to,age,spark,bolt) {
  // Moving spells carry s.id (spellId) and stay on flight.mjs + spell-art.mjs.
  if (s.id) return false
  switch (s.plan.shape) {
    case 'cleave': drawCleave(b,s,to,age,spark,bolt); return true
    case 'claw': drawClaw(b,s,to,age,spark,bolt); return true
    case 'twin': drawTwin(b,s,to,age,spark,bolt); return true
    case 'slash': drawSlash(b,s,to,age,spark,bolt); return true
    case 'bullet': drawBullet(b,s,to,age,spark); return true
    case 'cannon': drawCannon(b,s,to,age,spark); return true
    case 'bomb': drawBomb(b,models,s,to,age,spark); return true
    case 'glaive': case 'bounce': drawGlaive(b,models,s,to,age,spark,bolt); return true
    case 'arrow': drawArrow(b,models,s,to,age,spark,bolt); return true
    case 'spear': drawSpear(b,models,s,to,age,spark,bolt); return true
    case 'axe': drawAxe(b,models,s,to,age,spark,bolt); return true
    case 'web': drawWeb(b,models,s,to,age,spark); return true
    case 'flask': drawFlask(b,models,s,to,age,spark,bolt); return true
    case 'stone': drawStone(b,models,s,to,age,spark); return true
    case 'acid': drawAcid(b,s,to,age); return true
    case 'locust': drawLocust(b,s,to,age); return true
    case 'pierce': drawPierce(b,models,s,to,age,bolt); return true
    case 'arc': drawArcWeapon(b,models,s,to,age,spark,bolt); return true
    case 'frost': drawFrostWeapon(b,s,to,age,spark,bolt); return true
    case 'flame': drawFlameWeapon(b,models,s,to,age,spark,bolt); return true
    case 'water': drawWater(b,s,to,age,spark); return true
    case 'shriek': drawShriek(b,s,to,age,spark); return true
    case 'chaos': drawChaos(b,s,to,age,spark,bolt); return true
    case 'bolt': case 'blight': drawMagicBolt(b,models,s,to,age,spark,bolt); return true
    case 'orb': case 'orb_ray': drawHeroOrb(b,s,to,age,spark,bolt); return true
    default: return false
  }
}
