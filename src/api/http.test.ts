import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, configureHttp, newIdempotencyKey, request } from './http'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** 一直挂着，直到信号取消；取消时按 fetch 的样子抛 AbortError，信号已经取消就马上抛 */
function hangingFetch() {
  return vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        const fail = () => reject(new DOMException('aborted', 'AbortError'))
        if (init.signal?.aborted) fail()
        else init.signal?.addEventListener('abort', fail)
      }),
  )
}

const missing = (name: string) => () => {
  throw new TypeError(`${name} is not a function`)
}

// 模拟 Chromium 116 以下的国产浏览器、内网 http 访问：这三个都用不了
beforeEach(() => {
  vi.spyOn(AbortSignal, 'any').mockImplementation(missing('AbortSignal.any'))
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(missing('AbortSignal.timeout'))
  vi.spyOn(crypto, 'randomUUID').mockImplementation(missing('crypto.randomUUID'))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  configureHttp({ baseUrl: '/api', timeoutMs: 30_000, getToken: () => null, getHeaders: () => ({}), onUnauthorized: () => {} })
})

describe('newIdempotencyKey', () => {
  it('是 v4 UUID，不依赖 randomUUID', () => {
    const keys = Array.from({ length: 200 }, newIdempotencyKey)
    for (const key of keys) expect(key).toMatch(UUID_V4)
    expect(new Set(keys).size).toBe(200)
  })
})

describe('request', () => {
  it('公共请求头每次都带，接口自己声明的同名头优先，令牌最后加', async () => {
    const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    configureHttp({ getToken: () => 't1', getHeaders: () => ({ 'X-Org': 'o1', 'Idempotency-Key': 'from-hook' }) })

    await expect(request('/x', { headers: { 'Idempotency-Key': 'k1' } })).resolves.toEqual({ ok: true })
    const headers = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Headers
    expect(headers.get('X-Org')).toBe('o1')
    expect(headers.get('Idempotency-Key')).toBe('k1')
    expect(headers.get('Authorization')).toBe('Bearer t1')
  })

  it('超时报 timeout（带外部信号也一样）', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    configureHttp({ timeoutMs: 20 })

    const error = await request('/x', { signal: new AbortController().signal }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).kind).toBe('timeout')
  })

  it('主动取消原样抛出，不当成网络错误', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    const outer = new AbortController()

    const pending = request('/x', { signal: outer.signal }).catch((e: unknown) => e)
    outer.abort()
    const error = await pending
    expect(error).not.toBeInstanceOf(ApiError)
    expect((error as DOMException).name).toBe('AbortError')
  })

  it('已经取消的信号进来，请求直接取消', async () => {
    const fetchMock = hangingFetch()
    vi.stubGlobal('fetch', fetchMock)
    const outer = new AbortController()
    outer.abort()

    const error = await request('/x', { signal: outer.signal }).catch((e: unknown) => e)
    expect(error).not.toBeInstanceOf(ApiError)
    expect((fetchMock.mock.calls[0]![1].signal as AbortSignal).aborted).toBe(true)
  })

  it('请求结束后不再挂在外部信号上', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    const outer = new AbortController()
    const remove = vi.spyOn(outer.signal, 'removeEventListener')

    await request('/x', { signal: outer.signal })
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function))
  })
})
