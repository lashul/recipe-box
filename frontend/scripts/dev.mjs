import { spawn } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const frontend = join(here, '..')
const repo = join(frontend, '..')
const viteBin = join(frontend, 'node_modules', 'vite', 'bin', 'vite.js')
const python = process.env.PYTHON || 'python'
const viteArgs = process.argv.slice(2)

console.log('Starting the recipe API and the Vite dev server...')

const api = spawn(python, [join(repo, 'scripts', 'server.py')], {
  cwd: repo,
  stdio: 'inherit',
  env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
})

const web = spawn(process.execPath, [viteBin, ...viteArgs], {
  cwd: frontend,
  stdio: 'inherit',
})

let closing = false
function shutdown(code) {
  if (closing) return
  closing = true
  api.kill()
  web.kill()
  process.exit(typeof code === 'number' ? code : 0)
}

api.on('error', (error) => {
  console.error(
    `Could not start the recipe API (${error.message}). Browsing still works; adding recipes needs Python.`,
  )
})

api.on('exit', (code) => {
  if (!closing) {
    console.error('Recipe API stopped. Shutting down the dev server.')
    shutdown(code)
  }
})

web.on('exit', (code) => {
  if (!closing) shutdown(code)
})

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))
