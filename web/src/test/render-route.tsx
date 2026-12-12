import type { Transport } from "@connectrpc/connect"
import { render } from "@testing-library/react"
import type { ReactNode } from "react"
import { RouterProvider, createMemoryRouter } from "react-router"

import { Providers } from "@/app/providers"
import { createQueryClient } from "@/lib/query-client"

/**
 * renderRoute renders one element at a route pattern, for pages that read URL params,
 * for example path "/panel/v/:id/prijem" and route "/panel/v/e1/prijem".
 */
export function renderRoute(
  ui: ReactNode,
  {
    transport,
    path,
    route,
  }: { transport: Transport; path: string; route: string }
) {
  const queryClient = createQueryClient()
  const router = createMemoryRouter([{ path, element: ui }], {
    initialEntries: [route],
  })
  const result = render(
    <Providers transport={transport} queryClient={queryClient}>
      <RouterProvider router={router} />
    </Providers>
  )
  return { ...result, router, queryClient }
}
