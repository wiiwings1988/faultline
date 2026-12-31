import {createHash, randomBytes} from 'node:crypto'
import {closeSync, mkdirSync, openSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath} from 'node:url'
import type {TavernIdentity} from '../src/application/tavern.ts'
import {regularProfiles} from '../src/application/tavern-regulars.ts'
import {TavernStats} from './tavern-stats.ts'

export type Friendship = TavernIdentity & {kind:'friends'|'incoming'|'outgoing'}
export type FriendAction = 'friend'|'accept'|'decline'|'remove'

const defaultFile = fileURLToPath(new URL('../.work/tavern/accounts.sqlite', import.meta.url))
export const tavernFile = () => process.env.TAVERN_DB === ':memory:' ? ':memory:' :
  resolve(process.env.TAVERN_DB || defaultFile)

function digest(ticket: string): string {
  return createHash('sha256').update(ticket).digest('hex')
}

// Only explicit public columns leave the account store. The room's short-lived
// session token cannot be used to recover an account or to edit friendships.
export class TavernAccounts {
  private readonly db: DatabaseSync
  readonly stats: TavernStats

  constructor() {
    const path = tavernFile()
    if (path !== ':memory:') {
      mkdirSync(dirname(path), {recursive:true, mode:0o700})
      // Set the mode on creation without changing permissions on existing files.
      closeSync(openSync(path, 'a', 0o600))
    }
    this.db = new DatabaseSync(path)
    try {
      this.db.exec(`
        PRAGMA foreign_keys=ON;
        CREATE TABLE IF NOT EXISTS tavern_accounts(
          id TEXT PRIMARY KEY, ticket_hash TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL, avatar TEXT NOT NULL
        ) STRICT;
        CREATE TABLE IF NOT EXISTS tavern_friends(
          lo TEXT NOT NULL REFERENCES tavern_accounts(id),
          hi TEXT NOT NULL REFERENCES tavern_accounts(id),
          sender TEXT NOT NULL, accepted INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY(lo, hi), CHECK(lo < hi), CHECK(sender IN (lo, hi)),
          CHECK(accepted IN (0, 1))
        ) STRICT;
        CREATE INDEX IF NOT EXISTS tavern_friends_hi ON tavern_friends(hi);
        CREATE TABLE IF NOT EXISTS tavern_regular_friends(
          owner TEXT NOT NULL REFERENCES tavern_accounts(id),
          regular TEXT NOT NULL,
          PRIMARY KEY(owner,regular)
        ) STRICT;
      `)
      this.stats = new TavernStats(this.db)
    } catch (err) {
      this.db.close()
      throw err
    }
  }

  register(name: string, avatar: string) {
    const ticket = randomBytes(32).toString('hex')
    const id = randomBytes(12).toString('hex')
    this.db.prepare('INSERT INTO tavern_accounts(id, ticket_hash, name, avatar) VALUES(?, ?, ?, ?)')
      .run(id, digest(ticket), name, avatar)
    return {ticket, profile:{id, name, avatar}}
  }

  authenticate(ticket: string): TavernIdentity | undefined {
    if (typeof ticket !== 'string' || !/^[0-9a-f]{64}$/.test(ticket)) return
    return this.db.prepare('SELECT id,name,avatar FROM tavern_accounts WHERE ticket_hash=?')
      .get(digest(ticket)) as TavernIdentity | undefined
  }

  update({id,name,avatar}: TavernIdentity): void {
    this.db.prepare('UPDATE tavern_accounts SET name=?, avatar=? WHERE id=?').run(name,avatar,id)
  }

  links(id: string): Friendship[] {
    const links = this.db.prepare(`
      SELECT a.id, a.name, a.avatar, CASE
        WHEN f.accepted=1 THEN 'friends' WHEN f.sender=? THEN 'outgoing' ELSE 'incoming' END AS kind
      FROM tavern_friends f
      JOIN tavern_accounts a ON a.id=CASE WHEN f.lo=? THEN f.hi ELSE f.lo END
      WHERE f.lo=? OR f.hi=? ORDER BY a.name, a.id
    `).all(id,id,id,id) as Friendship[]
    for (const row of this.db.prepare('SELECT regular FROM tavern_regular_friends WHERE owner=?').all(id)) {
      const profile = regularProfiles.get(String(row.regular))
      if (profile) links.push({...profile,kind:'friends'})
    }
    return links
  }

  // Regulars are durable public profiles with no login secret. No fabricated
  // reciprocal request, incoming notification or row in the human accounts.
  changeRegular(me:string, id:string, add:boolean):boolean {
    if (!regularProfiles.has(id)) return false
    const sql = add
      ? 'INSERT INTO tavern_regular_friends(owner,regular) VALUES(?,?) ON CONFLICT DO NOTHING'
      : 'DELETE FROM tavern_regular_friends WHERE owner=? AND regular=?'
    return !!this.db.prepare(sql).run(me,id).changes
  }

  // A canonical pair has exactly one row, including while the request is pending.
  // Only its recipient can accept/decline; only its sender can cancel.
  change(action: FriendAction, me: string, other: string): boolean {
    const [lo,hi] = me < other ? [me,other] : [other,me]
    switch (action) {
      case 'friend':
        return !!this.db.prepare(`INSERT INTO tavern_friends(lo,hi,sender)
          SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM tavern_accounts WHERE id=?)
          ON CONFLICT(lo,hi) DO NOTHING`).run(lo,hi,me,other).changes
      case 'accept':
        return !!this.db.prepare('UPDATE tavern_friends SET accepted=1 WHERE lo=? AND hi=? AND accepted=0 AND sender=?')
          .run(lo,hi,other).changes
      case 'decline':
        return !!this.db.prepare('DELETE FROM tavern_friends WHERE lo=? AND hi=? AND accepted=0 AND sender=?')
          .run(lo,hi,other).changes
      case 'remove':
        return !!this.db.prepare('DELETE FROM tavern_friends WHERE lo=? AND hi=? AND (accepted=1 OR sender=?)')
          .run(lo,hi,me).changes
    }
  }

  close(): void {
    this.db.close()
  }
}
