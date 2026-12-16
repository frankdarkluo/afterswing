// Private Node 24 CLI. Never copy environment values into the Expo client or Pages.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  askModel,
  availableModels,
  credential,
  defaultModel,
  google,
  problem,
  testQuestion,
} from '../apps/app/src/coach/api.ts'

const envFile = join(import.meta.dirname, '..', '.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)
const task = process.argv[2]
const key = process.env.GEMINI_API_KEY?.trim()
if (!key) {
  console.error('请在本机 .env 或环境变量中设置 GEMINI_API_KEY。')
  process.exitCode = 1
} else {
  try {
    const connection = credential({
      provider: 'gemini',
      base: google,
      enabled: true,
      model: process.env.GEMINI_MODEL?.trim() || defaultModel,
      key,
    })
    if (task === 'models') {
      console.log((await availableModels(connection)).join('\n'))
    } else if (task === 'check') {
      await askModel(connection, [], testQuestion)
      console.log('已连接', connection.model)
    } else {
      console.error('请选择 npm run coach:models 或 npm run coach:check。')
      process.exitCode = 1
    }
  } catch (error) {
    console.error(problem(error))
    process.exitCode = 1
  }
}
