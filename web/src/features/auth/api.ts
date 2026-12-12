import { Code, ConnectError, type Transport } from "@connectrpc/connect"
import { createQueryOptions } from "@connectrpc/connect-query"
import type { QueryClient } from "@tanstack/react-query"
import { redirect } from "react-router"

import { AuthService } from "@/gen/kakopomoci/v1/auth_pb"
import type { User } from "@/gen/kakopomoci/v1/common_pb"

import { loginUrl } from "./paths"

export type AppContext = {
  queryClient: QueryClient
  transport: Transport
}

export { LOGIN_PATH, PANEL_ROUTE_ID, loginUrl, safeNext } from "./paths"

export function meQueryOptions(transport: Transport) {
  return createQueryOptions(AuthService.method.me, {}, { transport })
}

/**
 * requireUser loads the signed-in user (cached). It throws a redirect to the login page
 * when the server answers Unauthenticated.
 */
export async function requireUser(
  { queryClient, transport }: AppContext,
  request: Request
): Promise<User> {
  try {
    const res = await queryClient.ensureQueryData({
      ...meQueryOptions(transport),
      retry: false,
    })
    if (!res.user) throw new ConnectError("no user", Code.Unauthenticated)
    return res.user
  } catch (error) {
    if (ConnectError.from(error).code === Code.Unauthenticated) {
      queryClient.clear()
      const url = new URL(request.url)
      throw redirect(loginUrl(url.pathname + url.search))
    }
    throw error
  }
}
