import { spawnSync } from 'node:child_process'

// ponytail: Node's env-file parser does not expand ${VAR}. Restore dotenv-cli if an env file needs expansion.
const [file, separator, ...command] = process.argv.slice(2)

if (separator !== '--' || command.length === 0) {
  console.error('usage: with-env.mjs <file> -- <command> [args...]')
  process.exit(1)
}

process.loadEnvFile(file)

const result = spawnSync(command[0], command.slice(1), { stdio: 'inherit' })

if (result.error) {
  console.error(result.error.message)
  process.exit(1)
}

process.exit(result.status ?? 1)
