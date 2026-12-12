import { Code, ConnectError } from "@connectrpc/connect"
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query"

/** Options for queries of public pages: fresh for 30 s, refetch every 60 s and on focus. */
export const publicQueryOptions = {
  staleTime: 30_000,
  refetchInterval: 60_000,
  refetchOnWindowFocus: true,
} as const

const NO_RETRY_CODES = new Set<Code>([
  Code.Unauthenticated,
  Code.PermissionDenied,
  Code.NotFound,
  Code.InvalidArgument,
  Code.FailedPrecondition,
  Code.AlreadyExists,
])

export function isUnauthenticated(error: unknown): boolean {
  return ConnectError.from(error).code === Code.Unauthenticated
}

type Options = {
  /** Called when any query or mutation fails with Unauthenticated. */
  onUnauthenticated?: (error: ConnectError) => void
}

export function createQueryClient({ onUnauthenticated }: Options = {}) {
  const handle = (error: unknown) => {
    if (isUnauthenticated(error)) onUnauthenticated?.(ConnectError.from(error))
  }
  return new QueryClient({
    queryCache: new QueryCache({ onError: handle }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (count, error) =>
          count < 2 && !NO_RETRY_CODES.has(ConnectError.from(error).code),
      },
      mutations: { retry: false },
    },
  })
}
