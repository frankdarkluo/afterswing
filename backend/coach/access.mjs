import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { closeSync, lstatSync, openSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const dayMs = 86_400_000
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const digest = (text) => createHash('sha256').update(text).digest()
const isToken = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)

export function openAccess(path = process.env.COACH_DB, now = Date.now) {
  if (path !== ':memory:') {
    if (typeof path !== 'string' || !isAbsolute(path)) throw Error('请将 COACH_DB 设为私有数据库的绝对路径。')
    const root = resolve(import.meta.dirname, '../..')
    const dir = realpathSync(dirname(path))
    if (dir === root || dir.startsWith(root + sep)) throw Error('请把 COACH_DB 放在代码和网页目录之外。')
    try {
      closeSync(openSync(path, 'wx', 0o600))
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      const file = lstatSync(path)
      if (!file.isFile() || (file.mode & 0o077) !== 0 || (process.getuid && file.uid !== process.getuid()))
        throw Error('COACH_DB 必须为仅服务账号可读写的普通文件。')
    }
  }
  const db = new DatabaseSync(path, { timeout: 5000 })
  db.exec(`
    CREATE TABLE IF NOT EXISTS grants (
      id TEXT PRIMARY KEY, invite BLOB UNIQUE, session BLOB UNIQUE, expires INTEGER NOT NULL,
      minute INTEGER, minute_used INTEGER, day INTEGER, day_used INTEGER,
      CHECK ((invite IS NULL) != (session IS NULL))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS budget (
      singleton INTEGER PRIMARY KEY CHECK (singleton = 1), total_day INTEGER, total_used INTEGER
    ) STRICT;
    INSERT OR IGNORE INTO budget(singleton) VALUES (1);
  `)
  const exchange = db.prepare('UPDATE grants SET invite=NULL, session=?, expires=? WHERE invite=? AND expires>?')
  const lookup = db.prepare(`
    SELECT id, minute, minute_used, day, day_used, total_day, total_used
    FROM grants CROSS JOIN budget WHERE session=? AND expires>?
  `)
  const charge = db.prepare('UPDATE grants SET minute=?, minute_used=?, day=?, day_used=? WHERE id=?')
  const chargeTotal = db.prepare('UPDATE budget SET total_day=?, total_used=?')

  // Acquire the writer lock before checking either the clock or the shared budget.
  function write(action) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = action(now())
      db.exec('COMMIT')
      return result
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw error
    }
  }

  return {
    issue() {
      const id = randomUUID()
      const secret = Array.from(randomBytes(20), (byte) => alphabet[byte & 31]).join('')
      return write((time) => {
        const expiresAt = time + 7 * dayMs
        db.prepare('DELETE FROM grants WHERE expires<=?').run(time)
        db.prepare('INSERT INTO grants(id,invite,expires) VALUES (?,?,?)').run(id, digest('AS' + secret), expiresAt)
        return { id, code: 'AS-' + secret.match(/.{4}/g).join('-'), expiresAt }
      })
    },
    redeem(code) {
      if (typeof code !== 'string' || code.length > 64) return null
      const compact = code.replace(/[- \t\r\n]/g, '')
      if (!/^AS[A-HJ-NP-Z2-9]{20}$/i.test(compact)) return null
      return write((time) => {
        const token = randomBytes(32).toString('base64url')
        const expiresAt = time + 30 * dayMs
        const { changes } = exchange.run(digest(token), expiresAt, digest(compact.toUpperCase()), time)
        return changes ? { token, expiresAt } : null
      })
    },
    reserve(token, { perMinute, perDay, totalPerDay }) {
      if (!isToken(token)) return 'unauthorized'
      return write((time) => {
        const row = lookup.get(digest(token), time)
        if (!row) return 'unauthorized'
        const minute = Math.floor(time / 60_000)
        const day = Math.floor(time / dayMs)
        const recent = row.minute === minute ? row.minute_used : 0
        const today = row.day === day ? row.day_used : 0
        const total = row.total_day === day ? row.total_used : 0
        if (![perMinute, perDay, totalPerDay].every((n) => Number.isSafeInteger(n) && n >= 0)) {
          throw Error('教练限额必须为非负整数。')
        }
        if (today >= perDay || total >= totalPerDay) return 'quota'
        if (recent >= perMinute) return 'rate'
        charge.run(minute, recent + 1, day, today + 1, row.id)
        chargeTotal.run(day, total + 1)
        return 'ok'
      })
    },
    revoke(id) {
      return typeof id === 'string' && db.prepare('DELETE FROM grants WHERE id=?').run(id).changes === 1
    },
    logout(token) {
      return isToken(token) && db.prepare('DELETE FROM grants WHERE session=? AND expires>?').run(digest(token), now()).changes === 1
    },
    close: () => db.close(),
  }
}
