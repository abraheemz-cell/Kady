import { provisionUser } from './auth.js'
import { stdin, stdout } from 'node:process'

const { COURT_USERNAME: username, COURT_ROLE: role } = process.env

if (!username || !role) {
  console.error('Set COURT_USERNAME and COURT_ROLE=admin|clerk|judge; the password can be entered at the hidden prompt.')
  process.exit(1)
}

async function readHiddenPassword(prompt) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    throw new Error('Run this command in an interactive terminal or set COURT_PASSWORD through a protected secret manager.')
  }

  stdout.write(prompt)
  stdin.setRawMode(true)
  stdin.resume()
  let value = ''

  try {
    return await new Promise((resolve, reject) => {
      const onData = (chunk) => {
        const character = chunk.toString('utf8')
        if (character === '\u0003') {
          stdin.off('data', onData)
          reject(new Error('Account creation cancelled.'))
        } else if (character === '\r' || character === '\n') {
          stdin.off('data', onData)
          resolve(value)
        } else if (character === '\u007f' || character === '\b') {
          value = value.slice(0, -1)
        } else {
          value += character
        }
      }
      stdin.on('data', onData)
    })
  } finally {
    stdin.setRawMode(false)
    stdout.write('\n')
  }
}

try {
  const password = process.env.COURT_PASSWORD || await readHiddenPassword('Enter a new password (4+ characters): ')
  const confirmation = process.env.COURT_PASSWORD ? password : await readHiddenPassword('Confirm the new password: ')
  if (password !== confirmation) throw new Error('Passwords do not match.')
  const user = provisionUser({ username, password, role })
  console.log(`Created ${user.role} account: ${user.username}`)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}