import { compare, describeMatcher, mismatch } from '#match'
import type { Mismatch } from '#types/mismatch'
import type { ResponseCheck } from '#types/response-check'
import type { SeenResponse } from '#types/seen-response'
import type { TextMatcher } from '#types/text-matcher'

/**
 * Starts keeping the responses to the page's own requests (fetch, XHR and documents), with their bodies. The body is
 * read at once, because the browser can drop it when the page changes. The listener sits in Playwright, outside the
 * page, so the app is not changed. A listener that is already there is replaced, so each step starts empty.
 */
export const LISTEN = `async (page) => {
  if (page.__dejavu) page.off('response', page.__dejavu.listener)
  const seen = []
  const listener = async (response) => {
    const request = response.request()
    if (!['fetch', 'xhr', 'document'].includes(request.resourceType())) return
    let body = null
    try {
      const text = await response.text()
      try { body = JSON.parse(text) } catch { body = text.slice(0, 100000) }
    } catch {}
    seen.push({ method: request.method(), url: response.url(), status: response.status(), body })
  }
  page.__dejavu = { seen, listener }
  page.on('response', listener)
  return true
}`

export const READ = 'async (page) => (page.__dejavu ? page.__dejavu.seen : null)'

export const STOP = `async (page) => {
  if (page.__dejavu) page.off('response', page.__dejavu.listener)
  delete page.__dejavu
  return true
}`

const isPath = (text: unknown): text is string => typeof text === 'string' && text.startsWith('/')

/** What the URL must be. A bare path, such as /api/orders, compares the path only, without the query. */
function urlMismatch(href: string, matcher: string | TextMatcher): string | null {
  const url = new URL(href)
  if (typeof matcher === 'string') {
    return mismatch(isPath(matcher) ? url.pathname : href, { equals: matcher })
  }
  const { equals, ...rest } = matcher
  return (
    [
      equals !== undefined && mismatch(isPath(equals) ? url.pathname + url.search : href, { equals }),
      mismatch(href, rest),
    ]
      .filter(Boolean)
      .join(' and ') || null
  )
}

const describeUrl = (url: string | TextMatcher) => (typeof url === 'string' ? url : describeMatcher(url))

/** Such as `POST /api/checkout`. */
export const describeRequest = ({ method, url }: ResponseCheck) => `${method ?? 'a request to'} ${describeUrl(url)}`

const shortUrl = (href: string) => {
  const url = new URL(href)
  return url.pathname + url.search
}

/** One line per response, such as `POST /api/checkout 201`, for a failure or while recording. */
export const listResponses = (seen: SeenResponse[]) =>
  seen.map(({ method, url, status }) => `${method} ${shortUrl(url)} ${status}`)

const SECRET_KEY = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|card/i
const BODY_LIMIT = 2000

/** Hides values under names that suggest a secret, such as password or token. */
function hideSecrets(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(hideSecrets)
  }
  if (value === null || typeof value !== 'object') {
    return value
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [
      key,
      SECRET_KEY.test(key) && inner !== null && typeof inner !== 'object' ? '***' : hideSecrets(inner),
    ]),
  )
}

function formatBody(body: unknown): string {
  if (body === null) {
    return '(no body)'
  }
  return typeof body === 'string' ? body : JSON.stringify(hideSecrets(body), null, 2)
}

/** The response a failure is about, for the report: its status line and its body, readable and cut when long. */
export function formatResponse({ method, url, status, body }: SeenResponse): string {
  const text = formatBody(body)
  const cut =
    text.length > BODY_LIMIT
      ? `${text.slice(0, BODY_LIMIT)}\n… cut, ${text.length.toLocaleString('en')} characters in all`
      : text
  return [`${method} ${shortUrl(url)} ${status}`, ...cut.split('\n')].join('\n')
}

/**
 * Passes when any response to the request fits. Otherwise it names the fields of the last one that do not, and only
 * those, so the report shows no more of the body than the check is about.
 */
/** The responses to requests with the check's method, or all of them when it names none. */
const sameMethod = (check: ResponseCheck, seen: SeenResponse[]) =>
  seen.filter((response) => check.method === undefined || response.method === check.method.toUpperCase())

/** The responses to the request that the check is about, oldest first. */
export const matchingResponses = (check: ResponseCheck, seen: SeenResponse[]) =>
  sameMethod(check, seen).filter((response) => urlMismatch(response.url, check.url) === null)

export function judgeResponse(check: ResponseCheck, seen: SeenResponse[] | null): Mismatch[] {
  const about = describeRequest(check)
  if (seen === null) {
    return [{ path: about, expected: 'responses being watched', actual: 'the page was not being watched' }]
  }
  const sent = matchingResponses(check, seen)
  if (!sent.length) {
    const other = listResponses(sameMethod(check, seen))
    return [
      {
        path: about,
        expected: 'a response',
        actual: `none was sent${other.length ? `. Sent: ${other.slice(-5).join(', ')}` : ''}`,
      },
    ]
  }
  let last: Mismatch[] = []
  for (const response of sent) {
    const status = check.status === undefined ? null : mismatch(response.status, check.status)
    last = [
      ...(status === null ? [] : [{ path: `${about} status`, expected: status, actual: response.status }]),
      ...compare(response.body, check.body ?? {}).map((found) => ({ ...found, path: `${about} body.${found.path}` })),
    ]
    if (!last.length) {
      return []
    }
  }
  return last
}
