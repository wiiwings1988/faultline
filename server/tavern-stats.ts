import {randomUUID} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import type {TavernCard} from '../src/application/tavern.ts'
import type {MatchSeatSpec, PlayerSide, Sc2Race} from '../src/domain/shared.ts'

type Participant = {id:string; side:PlayerSide; race:Sc2Race}

// One game and its actual participants are the source of every card. No
// counters are accepted over the network or attached to a presence snapshot.
export class TavernStats {
  private readonly db: DatabaseSync

  constructor(db:DatabaseSync) {
    this.db = db
    db.exec(`
      CREATE TABLE IF NOT EXISTS tavern_signatures(
        owner TEXT PRIMARY KEY REFERENCES tavern_accounts(id),
        signature TEXT NOT NULL CHECK(length(signature)<=32)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS tavern_games(
        id INTEGER PRIMARY KEY, nonce TEXT UNIQUE NOT NULL,
        size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 4),
        winner INTEGER NOT NULL CHECK(winner IN (0,1))
      ) STRICT;
      CREATE TABLE IF NOT EXISTS tavern_game_players(
        account TEXT NOT NULL REFERENCES tavern_accounts(id),
        game INTEGER NOT NULL REFERENCES tavern_games(id),
        side INTEGER NOT NULL CHECK(side IN (0,1)),
        race TEXT NOT NULL,
        PRIMARY KEY(account,game)
      ) STRICT;
    `)
  }

  setSignature(owner:string, text:string): void {
    this.db.prepare(`
      INSERT INTO tavern_signatures(owner,signature) VALUES(?,?)
      ON CONFLICT(owner) DO UPDATE SET signature=excluded.signature
    `).run(owner,text)
  }

  // Capture identities and resolved races once at launch. A room reconnect
  // token cannot move these results to a different tavern account.
  track(seats:readonly MatchSeatSpec[], accountFor:(team:number)=>string|undefined) {
    const size = seats.length / 2
    if (size < 1 || size > 4 || seats.filter(s => s.side === 0).length !== size) return
    const players: Participant[] = []
    for (const seat of seats) {
      if (seat.kind !== 'human') return
      const id = accountFor(seat.team)
      if (!id || players.some(p => p.id === id)) return
      players.push({id, side:seat.side, race:seat.race})
    }
    const nonce = randomUUID()
    return (winner:PlayerSide) => {
      try {
        this.record(nonce,players,winner)
      } catch (err) {
        // A failed write must not interrupt match_ended or the return to lobby.
        console.error('[Tavern] Result write failed',err instanceof Error ? err.name : 'unknown')
      }
    }
  }

  private record(nonce:string, players:readonly Participant[], winner:PlayerSide): void {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const game = this.db.prepare(`
        INSERT INTO tavern_games(nonce,size,winner) VALUES(?,?,?) ON CONFLICT(nonce) DO NOTHING
      `).run(nonce,players.length/2,winner)
      if (game.changes) {
        const add = this.db.prepare('INSERT INTO tavern_game_players(account,game,side,race) VALUES(?,?,?,?)')
        for (const p of players) add.run(p.id,game.lastInsertRowid,p.side,p.race)
      }
      this.db.exec('COMMIT')
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }

  card(viewer:string, id:string): TavernCard | undefined {
    const profile = this.db.prepare(`
      SELECT a.id,a.name,a.avatar,COALESCE(s.signature,'') AS signature
      FROM tavern_accounts a LEFT JOIN tavern_signatures s ON s.owner=a.id WHERE a.id=?
    `).get(id) as Pick<TavernCard,'id'|'name'|'avatar'|'signature'> | undefined
    if (!profile) return
    // Game ids follow commit order, including several matches in the same ms.
    const races = this.db.prepare(`
      SELECT race, COUNT(*) AS games FROM tavern_game_players
      WHERE account=? GROUP BY race ORDER BY games DESC, MAX(game) DESC
    `).all(id) as TavernCard['races']
    const played = this.db.prepare(`
      WITH results AS (
        SELECT g.size AS teamSize, p.game, p.side=g.winner AS won,
          MAX(CASE WHEN p.side<>g.winner THEN p.game ELSE 0 END) OVER (PARTITION BY g.size) AS last_loss
        FROM tavern_game_players p JOIN tavern_games g ON g.id=p.game WHERE p.account=?
      )
      SELECT teamSize, COUNT(*) AS games, SUM(won) AS wins, SUM(game>last_loss) AS streak
      FROM results GROUP BY teamSize
    `).all(id) as TavernCard['modes']
    const modes = [1,2,3,4].map(teamSize => played.find(m => m.teamSize === teamSize) ??
      {teamSize,games:0,wins:0,streak:0})
    const level = 1 + Math.floor(played.reduce((sum,m) => sum+m.games,0) / 10)
    const rivalry = viewer === id ? {games:0,wins:0,together:0} : this.db.prepare(`
      SELECT COUNT(*) FILTER (WHERE me.side<>other.side) AS games,
        COUNT(*) FILTER (WHERE me.side<>other.side AND me.side=g.winner) AS wins,
        COUNT(*) FILTER (WHERE me.side=other.side) AS together
      FROM tavern_game_players me JOIN tavern_game_players other ON other.game=me.game
      JOIN tavern_games g ON g.id=me.game WHERE me.account=? AND other.account=?
    `).get(viewer,id) as TavernCard['rivalry']
    return {...profile,level,races,modes,rivalry}
  }
}
