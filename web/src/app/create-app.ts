import type { Transport } from "@connectrpc/connect"
import { createConnectTransport } from "@connectrpc/connect-web"
import {
  createBrowserRouter,
  createMemoryRouter,
  type DataRouter,
} from "react-router"

import { loginUrl } from "@/features/auth/paths"
import { createQueryClient } from "@/lib/query-client"

import { buildRoutes } from "./routes"

export function createDefaultTransport(): Transport {
  return createConnectTransport({ baseUrl: "/api", useHttpGet: true })
}

type Options = {
  transport: Transport
  /** Use a memory router (tests) with these history entries. */
  memory?: { initialEntries: string[] }
}

/**
 * createApp builds the query client and the data router. On Unauthenticated errors from
 * any panel query or mutation it clears the cache and sends the user to the login page.
 */
export function createApp({ transport, memory }: Options) {
  const ref: { router?: DataRouter } = {}

  const queryClient = createQueryClient({
    onUnauthenticated: () => {
      const router = ref.router
      if (!router) return
      const { location, navigation, initialized } = router.state
      // The route guard handles redirects while the router loads a page.
      if (!initialized || navigation.state !== "idle") return
      if (!location.pathname.startsWith("/panel")) return
      queryClient.clear()
      void router.navigate(loginUrl(location.pathname + location.search), {
        replace: true,
      })
    },
  })

  const routes = buildRoutes({ queryClient, transport })
  const router = memory
    ? createMemoryRouter(routes, { initialEntries: memory.initialEntries })
    : createBrowserRouter(routes)

  ref.router = router
  return { queryClient, router, transport }
}
