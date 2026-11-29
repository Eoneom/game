/** A failed API call (slice 063): a `nok` answer with its `error_code`, or a request that did not complete. */
export interface ApiCallFailure {
  method: string
  /** Path without query string. */
  path: string
  error_code: string | null
  /** Network or parse error message when there is no `error_code`. */
  message?: string
}

export class Fetcher {
  private base_url: string
  private on_error?: (failure: ApiCallFailure) => void

  constructor({ base_url, on_error }: { base_url: string, on_error?: (failure: ApiCallFailure) => void }) {
    this.base_url = base_url
    this.on_error = on_error
  }

  public async get<T>(
    path: string,
    { token, searchParams, cache }: {
      token: string
      searchParams?: Record<string, string | number>
      /** Browser cache mode; `no-cache` revalidates a stored response with the server before using it. */
      cache?: RequestCache
    }
  ): Promise<T> {
    return this.request({
      method: 'GET',
      path,
      token,
      searchParams,
      cache
    })
  }

  public async post<T>(path: string, {
    body,
    token
  }: {
    body?: unknown
    token?: string
  }): Promise<T> {
    return this.request({
      method: 'POST',
      path,
      body,
      token
    })
  }

  public async put<T>(path: string, {
    body,
    token
  }: {
    body?: unknown
    token?: string
  }): Promise<T> {
    return this.request({
      method: 'PUT',
      path,
      body,
      token
    })
  }

  public async delete<T>(path: string, {
    token
  }: {
    token?: string
  }): Promise<T> {
    return this.request({
      method: 'DELETE',
      path,
      token
    })
  }

  private async request<T>({
    method,
    path,
    body,
    token,
    searchParams,
    cache
  }: {
    method: string,
    path: string,
    body?: unknown
    token?: string
    searchParams?: Record<string, string | number>
    cache?: RequestCache
  }): Promise<T> {
    const url = this.getUrl(path, searchParams)
    const headers = new Headers({ 'Content-Type': 'application/json' })
    if (token) {
      headers.append('Authorization', token)
    }
    return fetch(url, {
      method,
      headers,
      body: JSON.stringify(body),
      ...(cache ? { cache } : {})
    }).then(data => data.json()).then(
      (json: T) => {
        const answer = json as { status?: unknown, error_code?: unknown } | null
        if (this.on_error && answer?.status === 'nok') {
          this.notifyError({
            method,
            path,
            error_code: typeof answer.error_code === 'string' ? answer.error_code : null,
          })
        }
        return json
      },
      (err: unknown) => {
        this.notifyError({
          method,
          path,
          error_code: null,
          message: err instanceof Error ? err.message : String(err),
        })
        throw err
      }
    )
  }

  /** The listener never breaks the call it observes. */
  private notifyError(failure: ApiCallFailure): void {
    try {
      this.on_error?.(failure)
    } catch {
      // ignored
    }
  }

  private getUrl(path: string, searchParams?: Record<string, string | number>) {
    const base = `${this.base_url}${path}`
    if (!searchParams || Object.keys(searchParams).length === 0) {
      return base
    }
    const query = new URLSearchParams(
      Object.entries(searchParams).map(([key, value]) => [key, String(value)])
    ).toString()
    return `${base}?${query}`
  }
}
