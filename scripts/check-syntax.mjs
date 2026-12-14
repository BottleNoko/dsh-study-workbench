import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

function checkDirectory(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) checkDirectory(path)
    else if (entry.isFile() && /\.m?js$/.test(entry.name)) {
      execFileSync(process.execPath, ['--check', path], { stdio: 'inherit' })
    }
  }
}

for (const dir of ['src', 'bin']) checkDirectory(dir)
