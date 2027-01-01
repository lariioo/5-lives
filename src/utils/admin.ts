/**
 * Checks whether the current URL enables admin mode (e.g. `?admin`, `?admin=1`, `?admin=true`).
 */
export function isAdminMode(search?: string): boolean {
  const rawSearch =
    search ?? (typeof window !== 'undefined' ? window.location.search : '')
  const params = new URLSearchParams(rawSearch)
  if (!params.has('admin')) return false
  const value = params.get('admin')?.trim().toLowerCase() ?? ''
  return value !== '0' && value !== 'false' && value !== 'no'
}
