/**
 * The sign-in page's address, with the page that was asked for (office#175).
 * Without its fragment: in a parameter it would reach the web server.
 */
export function signInPath(fullPath: string): string {
  const asked = fullPath.replace(/#.*$/, '')
  return asked === '/' ? '/login' : `/login?next=${encodeURIComponent(asked)}`
}

/**
 * The page to open after signing in, from the `next` parameter. Anyone can
 * write such a link, so only a page of this site counts; anything else opens
 * Today. The browser's own URL parser decides, because it also drops tabs and
 * line breaks and reads a backslash as a slash.
 */
export function signInTarget(next: unknown): string {
  if (typeof next !== 'string' || !next.startsWith('/')) return '/'
  let url: URL
  try {
    url = new URL(next, 'https://office.invalid')
  }
  catch {
    return '/'
  }
  if (url.origin !== 'https://office.invalid' || url.pathname.startsWith('//')) return '/'
  // The router ignores case and reads %6C as l.
  if (/^\/login(\/|$)/i.test(decoded(url.pathname))) return '/'
  return url.pathname + url.search
}

function decoded(path: string): string {
  try {
    return decodeURIComponent(path)
  }
  catch {
    return path
  }
}
