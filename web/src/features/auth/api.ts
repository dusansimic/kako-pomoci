import { Code, ConnectError, type Transport } from "@connectrpc/connect"
import { createQueryOptions } from "@connectrpc/connect-query"
import type { QueryClient } from "@tanstack/react-query"
import { redirect } from "react-router"

import { AuthService } from "@/gen/kakopomoci/v1/auth_pb"
import type { User } from "@/gen/kakopomoci/v1/common_pb"

export type AppContext = {
  queryClient: QueryClient
  transport: Transport
}

export const LOGIN_PATH = "/prijava"

/** Route id of the panel route. Its loader data is the signed-in user. */
export const PANEL_ROUTE_ID = "panel"

/** safeNext returns a same-origin path, or "/panel" when the value is not safe. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return "/panel"
  if (next.startsWith("/\\")) return "/panel"
  return next
}

export function loginUrl(next?: string): string {
  if (!next || next === "/panel") return LOGIN_PATH
  return `${LOGIN_PATH}?next=${encodeURIComponent(next)}`
}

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
