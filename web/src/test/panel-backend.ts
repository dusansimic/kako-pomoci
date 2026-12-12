import { create } from "@bufbuild/protobuf"
import { createRouterTransport } from "@connectrpc/connect"

import {
  EmergencySchema,
  LocationKind,
  LocationSchema,
  SiteSchema,
  SiteStatus,
  SupplyItemSchema,
  EmergencyStatus,
} from "@/gen/kakopomoci/v1/common_pb"
import { EmergencyService } from "@/gen/kakopomoci/v1/emergency_pb"
import {
  SupplyService,
  type RecordMovementRequest,
  type TransferRequest,
} from "@/gen/kakopomoci/v1/supply_pb"

export const SITE_A = "11111111-1111-4111-8111-111111111111"
export const SITE_B = "22222222-2222-4222-8222-222222222222"
export const EMERGENCY_ID = "33333333-3333-4333-8333-333333333333"
export const ITEM_WATER = "44444444-4444-4444-8444-444444444444"

export const water = create(SupplyItemSchema, {
  id: ITEM_WATER,
  name: "Voda",
  unit: "l",
  categoryId: "cat-1",
})

function site(id: string, name: string) {
  return create(SiteSchema, {
    emergencyId: EMERGENCY_ID,
    status: SiteStatus.OPEN,
    location: create(LocationSchema, {
      id,
      name,
      kind: LocationKind.DONATION_POINT,
    }),
  })
}

/** Fake emergency and supply services for panel page tests. Records the calls. */
export function panelBackend() {
  const movements: RecordMovementRequest[] = []
  const transfers: TransferRequest[] = []
  const transport = createRouterTransport(({ service }) => {
    service(EmergencyService, {
      get: () => ({
        emergency: create(EmergencySchema, {
          id: EMERGENCY_ID,
          title: "Poplave",
          status: EmergencyStatus.ACTIVE,
        }),
        sites: [site(SITE_A, "Sala A"), site(SITE_B, "Sala B")],
      }),
    })
    service(SupplyService, {
      listItems: (req) => ({
        items: [water].filter((i) =>
          i.name.toLowerCase().includes(req.query.toLowerCase())
        ),
      }),
      listCategories: () => ({
        categories: [{ id: "cat-1", slug: "voda", name: "Voda i pića" }],
      }),
      recordMovement: (req) => {
        movements.push(req)
        return {
          movement: { id: `m${movements.length}`, quantity: req.quantity },
        }
      },
      transfer: (req) => {
        transfers.push(req)
        return { transferGroupId: "g1" }
      },
      listMovements: () => ({ movements: [] }),
    })
  })
  return { transport, movements, transfers }
}
