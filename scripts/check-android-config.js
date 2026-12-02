const configuredUrl = process.env.VITE_API_BASE_URL

if (!configuredUrl) {
  console.log('Android will use its local SQLite database. Set VITE_API_BASE_URL only when building for an external API.')
  process.exit(0)
}

let apiUrl
try {
  apiUrl = new URL(configuredUrl)
} catch {
  console.error('VITE_API_BASE_URL must be an absolute HTTPS URL.')
  process.exit(1)
}

if (apiUrl.protocol !== 'https:' || apiUrl.pathname.replace(/\/$/, '') !== '/api') {
  console.error('VITE_API_BASE_URL must use HTTPS and end with /api.')
  process.exit(1)
}

if (apiUrl.hostname.endsWith('.invalid')) {
  console.error('Replace the example API host with your deployed API host.')
  process.exit(1)
}

console.log(`Android API configured: ${apiUrl.origin}/api`)