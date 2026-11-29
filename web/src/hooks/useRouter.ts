import { useCallback, useEffect, useState } from 'react'

export type RouteMatch =
  | { page: 'home' }
  | { page: 'projects'; projectId: string | null }
  | { page: 'experience' }
  | { page: 'credentials' }
  | { page: 'stack' }
  | { page: 'blog'; slug: string | null }
  | { page: 'contact' }
  | { page: 'gate' }

const GATE_PATH_DIGEST = '54becc74297d73c973386a5915af36f48447f7fefadec5bf6decdbae39aae235'

function normalizePath(raw: string): string {
  const cleaned = raw.replace(/^#/, '').trim()
  if (!cleaned || cleaned === '/') return '/'
  const withSlash = cleaned.startsWith('/') ? cleaned : `/${cleaned}`
  return withSlash.replace(/\/+$/, '') || '/'
}

function getInitialRoutePath(): string {
  if (typeof window === 'undefined') return '/'
  const fromHash = window.location.hash.replace(/^#/, '').trim()
  if (fromHash && fromHash !== '/') {
    return normalizePath(fromHash)
  }
  const fromPathname = window.location.pathname.replace(/\/+$/, '')
  if (fromPathname && fromPathname !== '/' && fromPathname !== '/index.html') {
    return normalizePath(fromPathname)
  }
  return '/'
}

async function matchesGateDigest(normalizedPath: string): Promise<boolean> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return false
  const parts = normalizedPath.split('/').filter(Boolean)
  if (parts.length !== 3) return false
  try {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(normalizedPath)
    )
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
    if (hex.length !== GATE_PATH_DIGEST.length) return false
    let diff = 0
    for (let i = 0; i < hex.length; i++) {
      diff |= hex.charCodeAt(i) ^ GATE_PATH_DIGEST.charCodeAt(i)
    }
    return diff === 0
  } catch {
    return false
  }
}

export function parseRoute(path: string): RouteMatch {
  const normalized = normalizePath(path)
  const parts = normalized.split('/').filter(Boolean)

  if (parts.length === 0) return { page: 'home' }

  const [section, param] = parts
  switch (section) {
    case 'projects':
      return { page: 'projects', projectId: param ?? null }
    case 'experience':
      return { page: 'experience' }
    case 'credentials':
      return { page: 'credentials' }
    case 'stack':
      return { page: 'stack' }
    case 'blog':
      return { page: 'blog', slug: param ?? null }
    case 'contact':
      return { page: 'contact' }
    default:
      return { page: 'home' }
  }
}

export function useRouter() {
  const [path, setPath] = useState<string>(getInitialRoutePath)
  const [isGateMatched, setIsGateMatched] = useState<boolean>(false)

  useEffect(() => {
    let active = true
    const normalized = normalizePath(path)
    const parts = normalized.split('/').filter(Boolean)
    if (parts.length !== 3) {
      setIsGateMatched(false)
      return
    }
    matchesGateDigest(normalized).then((matched) => {
      if (active) setIsGateMatched(matched)
    })
    return () => {
      active = false
    }
  }, [path])

  useEffect(() => {
    const onHashChange = () => {
      setPath(normalizePath(window.location.hash))
      window.scrollTo({ top: 0, behavior: 'auto' })
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const navigate = useCallback((nextPath: string) => {
    const target = normalizePath(nextPath)
    if (normalizePath(window.location.hash) === target) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    window.location.hash = target
  }, [])

  const route: RouteMatch = isGateMatched ? { page: 'gate' } : parseRoute(path)

  return {
    path,
    route,
    navigate,
  }
}
