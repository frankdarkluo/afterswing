import { openAccess } from './access.mjs'

process.umask(0o077)
const [command, id, ...extra] = process.argv.slice(2)
let access
try {
  const valid = (command === 'issue' && id === undefined) || (command === 'revoke' && id)
  if (extra.length || !valid) {
    throw Error('用法：node backend/coach/admin.mjs issue 或 revoke <id>')
  }
  if (process.env.COACH_DB === ':memory:') throw Error('管理命令需要持久化的私有数据库。')
  access = openAccess()
  if (command === 'issue') {
    console.log(JSON.stringify(access.issue()))
  } else {
    if (!access.revoke(id)) throw Error('未找到该邀请码或会话。')
    console.log('已撤销。')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  access?.close()
}
