import type {Actor} from '../actor.ts'
import type {Pos} from '../shared.ts'
import {distance} from '../path.ts'
import {CAST_EXTENTS,HZ} from '../shared.ts'
import {WC3_ABILITIES} from '../../units/wc3-catalog.ts'
import {hashMix} from '../../units/det-math.ts'
import {temporaryUnit, type HeroHost} from './hero-state.ts'

/** Tree spells operate on the harvestable, blocking Actor. A crystal can be
 * gathered as lumber under the WC rule but cannot support an owl or treant. */
export class TreeSpells {
  private readonly w: HeroHost
  private readonly sentinels = new Map<number,Actor>()

  constructor(w: HeroHost) { this.w = w }

  private livingTrees(at:Pos, radius:number) {
    return this.w.actors.filter(tree => tree.resource?.appearance === 'tree' && tree.hp > 0 &&
      (tree.x - at.x) ** 2 + (tree.y - at.y) ** 2 <= radius ** 2)
  }

  private nearest(a:Actor, at:Pos, range:number) {
    const maxDist = range + CAST_EXTENTS.tree.snap
    return this.livingTrees(at,CAST_EXTENTS.tree.snap).filter(tree =>
      distance(a,tree) <= maxDist + (tree.resource?.radius ?? 0) &&
      this.w.sees(a.team,tree)).sort((l,r) => distance(l,at) - distance(r,at) || l.id-r.id)[0]
  }

  private removeSentinel(id:number) {
    const owl = this.sentinels.get(id)
    if (!owl) return
    owl.noKillCredit = true
    owl.fatalDeathType = 'remove'
    owl.hp = 0
    this.sentinels.delete(id)
  }

  perch(a:Actor,at:Pos,range:number):boolean {
    const tree = this.nearest(a,at,range)
    if (!tree || this.sentinels.has(tree.id)) return false
    const owl = this.w.add('wc3_nowl',a.team,tree)
    owl.uncommandable = true
    owl.unselectable = true
    owl.invulnerable = true
    owl.cloaked = true
    owl.customName = '哨兵'
    owl.enqueue({action:'hold'})
    owl.timedLifeTicks = owl.timedLifeMax = Number(WC3_ABILITIES.Aesn.levelStats[0].data.E) * HZ
    this.sentinels.set(tree.id,owl)
    return true
  }

  fell(a:Actor,at:Pos,range:number) {
    const tree = this.nearest(a,at,range)
    if (!tree) return false
    this.clear([tree])
    return true
  }

  private clear(trees:Actor[]) {
    if (!trees.length) return
    for (const tree of trees) {
      tree.hp = 0
      this.removeSentinel(tree.id)
    }
    this.w.refresh()
  }

  awaken(a:Actor, at:Pos, radius:number, count:number, seconds:number) {
    const trees = this.livingTrees(at,radius)
      .filter(tree => this.w.sees(a.team,tree))
      .sort((l,r) => distance(l,at) - distance(r,at) || l.id-r.id).slice(0,count)
    if (!trees.length) return false
    // A cleared disk inside a dense forest may still be unreachable. Only
    // consume the trees that actually yield a successful summon.
    const stocks = trees.map(tree => tree.hp)
    for (const tree of trees) tree.hp = 0
    this.w.refresh()
    let created = 0
    for (const [i,tree] of trees.entries()) {
      if (temporaryUnit(this.w,'wc3_efon',a.team,tree,seconds)) {
        this.removeSentinel(tree.id)
        created++
      } else tree.hp = stocks[i]
    }
    if (created < trees.length) this.w.refresh()
    return created > 0
  }

  // Dispel can remove an enemy's tree ward without consuming the resource.
  dispel(a:Actor,at:Pos,radius:number) {
    for (const [id,owl] of this.sentinels) {
      if (this.w.isEnemy(a.team,owl.team) && distance(owl,at) <= radius) this.removeSentinel(id)
    }
  }

  destroyArea(at:Pos,radius:number) {
    this.clear(this.livingTrees(at,radius))
  }

  step() {
    for (const [id,owl] of this.sentinels) {
      const tree = this.w.findAny(id)
      if (!tree || tree.resource?.appearance !== 'tree' || owl.hp <= 0) this.removeSentinel(id)
      else {
        owl.x = tree.x
        owl.y = tree.y
      }
    }
  }

  stateHash(h:number) {
    for (const [id,owl] of this.sentinels) h = hashMix(hashMix(h,id),owl.id)
    return h
  }
}
