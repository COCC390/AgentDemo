const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '')
const configuredTimeout = Number(import.meta.env.VITE_API_TIMEOUT_MS || 360_000)
const timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0
  ? configuredTimeout
  : 360_000

export class ApiError extends Error {
  readonly status: number
  readonly details: unknown

  constructor(status: number, details: unknown) {
    super(`API request failed (${status})`)
    this.name = 'ApiError'
    this.status = status
    this.details = details
  }
}

type JsonRequestOptions = Omit<RequestInit, 'body'> & { body?: unknown }

/** JSON endpoints only. Add a streaming client when the backend supports streaming. */
export async function requestJson<T>(
  path: string,
  { body, headers, signal, ...options }: JsonRequestOptions = {},
): Promise<T> {
  const requestHeaders = new Headers(headers)
  requestHeaders.set('Accept', 'application/json')
  if (body !== undefined) requestHeaders.set('Content-Type', 'application/json')

  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  const response = await fetch(`${baseUrl}/${path.replace(/^\/+/, '')}`, {
    ...options,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal,
  })

  const text = await response.text()
  let data: unknown = undefined
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      if (!response.ok) throw new ApiError(response.status, text)
      throw new Error('API returned a non-JSON response')
    }
  }

  if (!response.ok) throw new ApiError(response.status, data)
  return data as T
}
