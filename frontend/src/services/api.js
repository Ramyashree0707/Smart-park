import { auth } from './firebase'
const base = import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000/api'
export async function api(path, options = {}) {
  const token = auth?.currentUser ? await auth.currentUser.getIdToken(true) : null
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20000)
  try {
    const response = await fetch(base + path, { ...options, signal: controller.signal, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...options.headers } })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.error || 'Request failed (' + response.status + ')')
    return data
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('The request took too long. Check that Flask and Firebase are running, then try again.')
    if (error instanceof TypeError) throw new Error('Cannot reach the Parkwise API. Check that Flask is running at ' + base + '.')
    throw error
  } finally {
    clearTimeout(timeout)
  }
}
