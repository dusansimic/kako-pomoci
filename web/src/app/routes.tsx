import type { RouteObject } from "react-router"

import type { AppContext } from "@/features/auth/api"
import { PANEL_ROUTE_ID } from "@/features/auth/paths"
import { i18n, loadNamespaces } from "@/lib/i18n"
import { PublicLayout } from "@/layouts/public-layout"
import { LoadingScreen } from "@/pages/loading-screen"
import { NotFoundPage, RouteError } from "@/pages/status-pages"

/** withNamespaces runs `load` together with the loading of i18n namespaces. */
async function withNamespaces<T>(
  names: string[],
  load: () => Promise<T>
): Promise<T> {
  const [result] = await Promise.all([load(), loadNamespaces(i18n, names)])
  return result
}

/** buildRoutes returns the route table (data mode). All routes of the app are listed here. */
export function buildRoutes(ctx: AppContext): RouteObject[] {
  return [
    {
      HydrateFallback: LoadingScreen,
      errorElement: (
        <PublicLayout>
          <RouteError />
        </PublicLayout>
      ),
      children: [
        // Public side
        {
          Component: PublicLayout,
          children: [
            {
              index: true,
              lazy: async () => ({
                Component: (await import("@/features/public/home-page"))
                  .HomePage,
              }),
            },
            {
              path: "v/:slug",
              lazy: async () => ({
                Component: (await import("@/features/public/emergency-page"))
                  .EmergencyPage,
              }),
            },
            {
              path: "v/:slug/pomoc",
              lazy: async () => ({
                Component: (await import("@/features/public/help-page"))
                  .HelpPage,
              }),
            },
            {
              path: "v/:slug/potrebna-pomoc",
              lazy: async () => ({
                Component: (await import("@/features/public/need-help-page"))
                  .NeedHelpPage,
              }),
            },
            {
              path: "v/:slug/lokacija/:id",
              lazy: async () => ({
                Component: (await import("@/features/public/location-page"))
                  .LocationPage,
              }),
            },
            {
              path: "prijava",
              lazy: async () => ({
                Component: (
                  await withNamespaces(
                    ["auth"],
                    () => import("@/features/auth/login-page")
                  )
                ).LoginPage,
              }),
            },
            { path: "*", Component: NotFoundPage },
          ],
        },
        // Panel (login required)
        {
          id: PANEL_ROUTE_ID,
          path: "panel",
          // Loaded on demand: the generated protobuf code stays out of the entry chunk.
          loader: async ({ request }) =>
            (await import("@/features/auth/api")).requireUser(ctx, request),
          lazy: async () => ({
            Component: (
              await withNamespaces(
                ["panel", "auth"],
                () => import("@/layouts/panel-layout")
              )
            ).PanelLayout,
          }),
          children: [
            {
              // Pathless route: errors in pages keep the sidebar.
              errorElement: <RouteError />,
              children: [
                {
                  index: true,
                  lazy: async () => ({
                    Component: (
                      await import("@/features/panel/pages/dashboard-page")
                    ).DashboardPage,
                  }),
                },
                {
                  path: "v/:id/lokacije",
                  lazy: async () => ({
                    Component: (
                      await import("@/features/panel/pages/sites-page")
                    ).SitesPage,
                  }),
                },
                {
                  path: "v/:id/potrebe",
                  lazy: async () => ({
                    Component: (
                      await import("@/features/panel/pages/requests-page")
                    ).RequestsPage,
                  }),
                },
                {
                  path: "v/:id/prijem",
                  lazy: async () => ({
                    Component: (
                      await import("@/features/panel/pages/intake-page")
                    ).IntakePage,
                  }),
                },
                {
                  path: "v/:id/zalihe",
                  lazy: async () => ({
                    Component: (
                      await import("@/features/panel/pages/stock-page")
                    ).StockPage,
                  }),
                },
                {
                  path: "v/:id/volonteri",
                  lazy: async () => ({
                    Component: (
                      await import("@/features/panel/pages/volunteers-page")
                    ).VolunteersPage,
                  }),
                },
                {
                  path: "vanredne-situacije",
                  lazy: async () => ({
                    Component: (
                      await import("@/features/panel/pages/emergencies-page")
                    ).EmergenciesPage,
                  }),
                },
                {
                  path: "lokacije",
                  lazy: async () => ({
                    Component: (
                      await import("@/features/panel/pages/locations-page")
                    ).LocationsPage,
                  }),
                },
                {
                  path: "artikli",
                  lazy: async () => ({
                    Component: (
                      await import("@/features/panel/pages/items-page")
                    ).ItemsPage,
                  }),
                },
                {
                  path: "nalog",
                  lazy: async () => ({
                    Component: (await import("@/features/auth/account-page"))
                      .AccountPage,
                  }),
                },
                {
                  path: "admin",
                  lazy: async () => ({
                    Component: (
                      await withNamespaces(
                        ["admin"],
                        () => import("@/features/auth/admin-guard")
                      )
                    ).AdminGuard,
                  }),
                  children: [
                    {
                      path: "korisnici",
                      lazy: async () => ({
                        Component: (await import("@/features/admin/users-page"))
                          .UsersPage,
                      }),
                    },
                    {
                      path: "sesije",
                      lazy: async () => ({
                        Component: (
                          await import("@/features/admin/sessions-page")
                        ).SessionsPage,
                      }),
                    },
                    {
                      path: "dnevnik",
                      lazy: async () => ({
                        Component: (await import("@/features/admin/audit-page"))
                          .AuditPage,
                      }),
                    },
                  ],
                },
                { path: "*", Component: NotFoundPage },
              ],
            },
          ],
        },
      ],
    },
  ]
}
