// Os componentes copiados do BIHoster chamam `api.get(...)` no formato do axios; aqui ele vira o fetch do taskhoster.
import { api as request } from '../api.ts'

type Params = Record<string, unknown>

function withQuery(path: string, params: Params = {}) {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined && item !== null && item !== '') query.append(name, String(item))
    }
  }
  return query.size ? `${path}?${query}` : path
}

const data = async <T>(path: string, method?: string, body?: unknown) => ({ data: await request<T>(path, method, body) })

export const api = {
  get: <T = any>(path: string, config?: { params?: any; paramsSerializer?: unknown }) => data<T>(withQuery(path, config?.params)),
  post: <T = any>(path: string, body?: unknown) => data<T>(path, 'POST', body),
  put: <T = any>(path: string, body?: unknown) => data<T>(path, 'PUT', body),
  delete: <T = any>(path: string) => data<T>(path, 'DELETE'),
}

export const extractErrorMessage = (err: unknown) => (err instanceof Error ? err.message : '')
export const assetUrl = (path: string) => path
