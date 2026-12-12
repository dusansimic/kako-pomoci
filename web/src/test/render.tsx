import type { Transport } from "@connectrpc/connect"
import { render } from "@testing-library/react"
import type { ReactNode } from "react"
import { RouterProvider, createMemoryRouter } from "react-router"

import { createApp } from "@/app/create-app"
import { Providers } from "@/app/providers"
import { createQueryClient } from "@/lib/query-client"

type Options = {
  /** Fake backend, made with createRouterTransport(). */
  transport: Transport
  /** Start URL. Default "/". */
  route?: string
}

/**
 * renderApp renders the whole app (all routes, guards, layouts) on a memory router.
 * Returns the render result plus the router and the query client.
 */
export function renderApp({ transport, route = "/" }: Options) {
  const app = createApp({ transport, memory: { initialEntries: [route] } })
  const result = render(
    <Providers transport={transport} queryClient={app.queryClient}>
      <RouterProvider router={app.router} />
    </Providers>
  )
  return { ...result, router: app.router, queryClient: app.queryClient }
}

/**
 * renderWithProviders renders one element with all providers (transport, query client,
 * i18n, theme, router). Use renderApp to test routes and guards.
 */
export function renderWithProviders(
  ui: ReactNode,
  { transport, route = "/" }: Options
) {
  const queryClient = createQueryClient()
  const router = createMemoryRouter([{ path: "*", element: ui }], {
    initialEntries: [route],
  })
  const result = render(
    <Providers transport={transport} queryClient={queryClient}>
      <RouterProvider router={router} />
    </Providers>
  )
  return { ...result, router, queryClient }
}
