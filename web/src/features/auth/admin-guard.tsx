import { Outlet, useRouteLoaderData } from "react-router"

import { PANEL_ROUTE_ID } from "@/features/auth/api"
import { UserRole, type User } from "@/gen/kakopomoci/v1/common_pb"
import { ForbiddenPage } from "@/pages/status-pages"

/** AdminGuard renders the 403 page unless the signed-in user is an admin. */
export function AdminGuard() {
  const user = useRouteLoaderData(PANEL_ROUTE_ID) as User | undefined
  if (user?.role !== UserRole.ADMIN) return <ForbiddenPage />
  return <Outlet />
}
