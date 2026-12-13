import { useQuery } from '@tanstack/react-query'
import { api, ApiError, type Me } from './api'

export const meQuery = {
  queryKey: ['me'],
  queryFn: async () => {
    try {
      return await api<Me>('/me')
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return null
      throw error
    }
  },
  staleTime: 60_000,
}

export const useMe = () => useQuery(meQuery)

/** The signed-in person. Only for pages inside RequireSession, which has already loaded it. */
export function useSession(): Me {
  const { data } = useMe()
  if (!data) throw new Error('useSession outside RequireSession')
  return data
}

/** Where to go after signing in: only paths on this site, never another origin. */
export function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/'
}
