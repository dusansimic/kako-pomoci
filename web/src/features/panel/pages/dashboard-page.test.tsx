import { createRouterTransport } from "@connectrpc/connect"
import { screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import {
  EmergencyStatus,
  Priority,
  SiteStatus,
} from "@/gen/kakopomoci/v1/common_pb"
import { EmergencyService } from "@/gen/kakopomoci/v1/emergency_pb"
import { EMERGENCY_ID } from "@/test/panel-backend"
import { renderRoute } from "@/test/render-route"

import { DashboardPage } from "./dashboard-page"

describe("dashboard page", () => {
  it("shows stat cards for the active emergency", async () => {
    const requested: string[] = []
    const transport = createRouterTransport(({ service }) => {
      service(EmergencyService, {
        list: () => ({
          emergencies: [
            { id: "old", title: "Stara", status: EmergencyStatus.RESOLVED },
            {
              id: EMERGENCY_ID,
              title: "Poplave",
              status: EmergencyStatus.ACTIVE,
            },
          ],
        }),
        getStats: (req) => {
          requested.push(req.emergencyId)
          return {
            openRequestsByPriority: [{ priority: Priority.URGENT, count: 4 }],
            donationsLast24h: 17,
            donationsByDay: [{ date: "2026-12-11", count: 3 }],
            sitesByStatus: [{ status: SiteStatus.FULL, count: 2 }],
            openVolunteerNeeds: 6,
          }
        },
      })
    })
    renderRoute(<DashboardPage />, {
      transport,
      path: "/panel",
      route: "/panel",
    })

    const donations = await screen.findByTestId("stat-donations-24h")
    expect(within(donations).getByText("17")).toBeInTheDocument()
    expect(requested[0]).toBe(EMERGENCY_ID)
    expect(
      within(screen.getByTestId("stat-open-requests")).getByText("4")
    ).toBeInTheDocument()
    expect(
      within(screen.getByTestId("stat-sites")).getByText("2")
    ).toBeInTheDocument()
    expect(
      within(screen.getByTestId("stat-volunteer-needs")).getByText("6")
    ).toBeInTheDocument()
  })
})
