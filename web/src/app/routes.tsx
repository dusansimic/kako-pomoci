import type { RouteObject } from "react-router"

import { AdminGuard } from "@/features/auth/admin-guard"
import {
  PANEL_ROUTE_ID,
  requireUser,
  type AppContext,
} from "@/features/auth/api"
import { PublicLayout } from "@/layouts/public-layout"
import { LoadingScreen } from "@/pages/loading-screen"
import { PlaceholderPage } from "@/pages/placeholder-page"
import { NotFoundPage, RouteError } from "@/pages/status-pages"

function placeholder(titleKey: string): Pick<RouteObject, "element"> {
  return { element: <PlaceholderPage titleKey={titleKey} /> }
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
            { index: true, ...placeholder("public:pages.home.title") },
            { path: "v/:slug", ...placeholder("public:pages.emergency.title") },
            {
              path: "v/:slug/pomoc",
              ...placeholder("public:pages.help.title"),
            },
            {
              path: "v/:slug/potrebna-pomoc",
              ...placeholder("public:pages.needHelp.title"),
            },
            {
              path: "v/:slug/lokacija/:id",
              ...placeholder("public:pages.location.title"),
            },
            {
              path: "prijava",
              lazy: async () => ({
                Component: (await import("@/features/auth/login-page"))
                  .LoginPage,
              }),
            },
            { path: "*", Component: NotFoundPage },
          ],
        },
        // Panel (login required)
        {
          id: PANEL_ROUTE_ID,
          path: "panel",
          loader: ({ request }) => requireUser(ctx, request),
          lazy: async () => ({
            Component: (await import("@/layouts/panel-layout")).PanelLayout,
          }),
          children: [
            {
              // Pathless route: errors in pages keep the sidebar.
              errorElement: <RouteError />,
              children: [
                { index: true, ...placeholder("panel:pages.dashboard.title") },
                {
                  path: "v/:id/lokacije",
                  ...placeholder("panel:pages.sites.title"),
                },
                {
                  path: "v/:id/potrebe",
                  ...placeholder("panel:pages.requests.title"),
                },
                {
                  path: "v/:id/prijem",
                  ...placeholder("panel:pages.intake.title"),
                },
                {
                  path: "v/:id/zalihe",
                  ...placeholder("panel:pages.stock.title"),
                },
                {
                  path: "v/:id/volonteri",
                  ...placeholder("panel:pages.volunteers.title"),
                },
                {
                  path: "vanredne-situacije",
                  ...placeholder("panel:pages.emergencies.title"),
                },
                {
                  path: "lokacije",
                  ...placeholder("panel:pages.locations.title"),
                },
                { path: "artikli", ...placeholder("panel:pages.items.title") },
                {
                  path: "nalog",
                  lazy: async () => ({
                    Component: (await import("@/features/auth/account-page"))
                      .AccountPage,
                  }),
                },
                {
                  path: "admin",
                  Component: AdminGuard,
                  children: [
                    {
                      path: "korisnici",
                      ...placeholder("admin:pages.users.title"),
                    },
                    {
                      path: "sesije",
                      ...placeholder("admin:pages.sessions.title"),
                    },
                    {
                      path: "dnevnik",
                      ...placeholder("admin:pages.audit.title"),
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
