import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const localCache = fileURLToPath(new URL('../.playwright', import.meta.url))
const cli = fileURLToPath(new URL('../node_modules/@playwright/test/cli.js', import.meta.url))
const run = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH ?? localCache },
})
if (run.error) console.error(run.error.message)
process.exitCode = run.status ?? 1
