import type {
  Evaluation,
  ListQuery,
  Measurements,
  Reading,
  TelemetryCreate,
  TelemetryPage,
} from './types'

// Relative URLs: Vite (dev) and nginx (Docker) proxy /telemetry to the API,
// so the browser never makes a cross-origin call and the API needs no CORS.
const BASE = '/telemetry'

export const UNREACHABLE =
  "Can't reach the telemetry API. Is the backend running?"

// Gateway statuses a proxy returns when it can't get an answer from the API.
const GATEWAY_STATUSES = new Set([502, 503, 504])

/** Any failed call. `status` is 0 when the request never got a response. */
export class ApiError extends Error {
  readonly status: number
  /** 422 messages keyed by body field, e.g. { altitude: 'Input should be greater than 0' }. */
  readonly fieldErrors: Record<string, string>

  constructor(
    status: number,
    message: string,
    fieldErrors: Record<string, string> = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

export function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

type ValidationIssue = { loc: (string | number)[]; msg: string; type: string }

async function toApiError(res: Response): Promise<ApiError> {
  const body: unknown = await res.json().catch(() => null)
  const detail = (body as { detail?: unknown } | null)?.detail

  // FastAPI 422 errors: {"detail": [{"loc": ["body", "altitude"], "msg": "..."}]}
  if (Array.isArray(detail)) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of detail as ValidationIssue[]) {
      const field = issue.loc.at(-1)
      if (issue.loc[0] === 'body' && typeof field === 'string')
        fieldErrors[field] ??= issue.msg
    }
    const message = (detail as ValidationIssue[]).map((i) => i.msg).join('; ')
    return new ApiError(res.status, message, fieldErrors)
  }

  // 404, 409: {"detail": "..."}
  if (typeof detail === 'string') return new ApiError(res.status, detail)

  // A gateway error with no JSON detail: the proxy couldn't reach the API.
  // Anything else (e.g. a plain 500 "Internal Server Error") means it's up.
  if (GATEWAY_STATUSES.has(res.status)) return new ApiError(res.status, UNREACHABLE)
  return new ApiError(res.status, `Request failed (${res.status}).`)
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(BASE + path, {
      ...init,
      headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
    })
  } catch (err) {
    if (isAbort(err)) throw err
    throw new ApiError(0, UNREACHABLE) // network error (e.g. server is down, DNS issues)
  }

  if (!res.ok) throw await toApiError(res)
  if (res.status === 204) return undefined as T
  try {
    return (await res.json()) as T
  } catch {
    // A 2xx that isn't JSON (e.g. a misrouted proxy serving index.html)
    // never came from the API.
    throw new ApiError(res.status, UNREACHABLE)
  }
}

export function listTelemetry(query: ListQuery, signal?: AbortSignal): Promise<TelemetryPage> {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }
  return request(`?${params}`, { signal })
}

export function evaluateReading(m: Measurements, signal?: AbortSignal): Promise<Evaluation> {
  return request('/evaluate', { method: 'POST', body: JSON.stringify(m), signal })
}

export function createReading(body: TelemetryCreate): Promise<Reading> {
  return request('', { method: 'POST', body: JSON.stringify(body) })
}

export function deleteReading(id: string): Promise<void> {
  return request(`/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
