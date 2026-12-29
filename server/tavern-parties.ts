import type {TavernIdentity} from '../src/application/tavern.ts'

const PARTY_LIMIT = 8
const INVITE_MS = 120_000
const RECONNECT_MS = 90_000
type Party = Map<string,TavernIdentity>

// Party membership belongs to account ids, never to a line, room or army side.
// Map insertion order also defines the next leader after an explicit departure.
export class TavernParties {
  private readonly groups = new Map<string,Party>()
  private readonly invitations = new Map<string,Map<string,number>>()
  private readonly grace = new Map<string,number>()

  members(id: string): TavernIdentity[] {
    return Array.from(this.groups.get(id)?.values() ?? [])
  }

  invites(id: string): string[] {
    return Array.from(this.invitations.get(id)?.keys() ?? [])
  }

  private withdraw(id: string): void {
    for (const [target,inbox] of this.invitations) {
      inbox.delete(id)
      if (!inbox.size) this.invitations.delete(target)
    }
  }

  invite(sender: string, target: string): string | undefined {
    const party = this.groups.get(sender)
    if (party && party.keys().next().value !== sender) return '请由队长邀请新成员'
    if (party?.size === PARTY_LIMIT) return '队伍已满'
    if (this.groups.has(target)) return '对方已在队伍中'
    const inbox = this.invitations.get(target) ?? new Map<string,number>()
    if (inbox.has(sender)) return '你已邀请过对方'
    inbox.set(sender, Date.now() + INVITE_MS)
    this.invitations.set(target, inbox)
  }

  respond(me: TavernIdentity, sender: TavernIdentity, accept: boolean): string | undefined {
    const inbox = this.invitations.get(me.id)
    const until = inbox?.get(sender.id)
    if (!inbox || !until) return '邀请已撤回或失效'
    inbox.delete(sender.id)
    if (!inbox.size) this.invitations.delete(me.id)
    if (!accept) return
    if (until <= Date.now()) return '组队邀请已过期'
    if (this.groups.has(me.id)) return '请先离开当前队伍'
    const party = this.groups.get(sender.id) ?? new Map([[sender.id,sender]])
    if (party.keys().next().value !== sender.id) return '对方已不再是队长'
    if (party.size >= PARTY_LIMIT) return '队伍已满'
    party.set(me.id, me)
    this.groups.set(sender.id, party)
    this.groups.set(me.id, party)
    this.invitations.delete(me.id)
    this.invitations.delete(sender.id)
    this.withdraw(me.id)
    if (party.size === PARTY_LIMIT) this.withdraw(sender.id)
  }

  leave(id: string): void {
    this.withdraw(id)
    this.grace.delete(id)
    const party = this.groups.get(id)
    if (!party) return
    party.delete(id)
    this.groups.delete(id)
    if (party.size === 1) {
      for (const remaining of party.keys()) {
        this.groups.delete(remaining)
        this.grace.delete(remaining)
      }
    }
  }

  connected(identity: TavernIdentity): void {
    this.grace.delete(identity.id)
    this.groups.get(identity.id)?.set(identity.id, identity)
  }

  disconnected(id: string): void {
    this.withdraw(id)
    this.invitations.delete(id)
    if (this.groups.has(id)) this.grace.set(id, Date.now() + RECONNECT_MS)
  }

  sweep(now: number): boolean {
    let changed = false
    for (const [id,deadline] of this.grace) {
      if (now > deadline) {
        this.leave(id)
        changed = true
      }
    }
    for (const [id,inbox] of this.invitations) {
      for (const [sender,deadline] of inbox) {
        if (now > deadline) {
          inbox.delete(sender)
          changed = true
        }
      }
      if (!inbox.size) this.invitations.delete(id)
    }
    return changed
  }

  clear(): void {
    this.groups.clear()
    this.invitations.clear()
    this.grace.clear()
  }
}
