import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { transformSync } from 'esbuild'

const root = process.cwd()
const targets = ['src', 'server', 'scripts']
const errors = []

function walk(dir) {
  const entries = readdirSync(dir)
  for (const entry of entries) {
    const fullPath = join(dir, entry)
    const stats = statSync(fullPath)
    if (stats.isDirectory()) {
      if (entry === 'node_modules' || entry === 'dist') continue
      walk(fullPath)
    } else if (['.js', '.jsx', '.mjs'].includes(extname(entry))) {
      const code = readFileSync(fullPath, 'utf8')
      const loader = extname(entry) === '.jsx' ? 'jsx' : 'js'
      try {
        transformSync(code, { loader, sourcefile: fullPath })
      } catch (err) {
        errors.push(`${fullPath}: ${err.message}`)
      }
    }
  }
}

for (const folder of targets) {
  walk(resolve(root, folder))
}

if (errors.length > 0) {
  console.error(errors.join('\n'))
  process.exit(1)
}

console.log('Syntax and JSX check passed.')
