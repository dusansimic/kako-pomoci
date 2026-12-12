import type { APIRequestContext } from "@playwright/test"

export const PASSWORD = "e2e-password-123"

type Json = Record<string, unknown>

/**
 * Api calls the Connect JSON endpoints with the cookies of a request context.
 * Tests use it only to prepare data. The behavior under test goes through the UI.
 */
export class Api {
  private readonly request: APIRequestContext

  constructor(request: APIRequestContext) {
    this.request = request
  }

  async call<T = Json>(
    service: string,
    method: string,
    body: Json = {}
  ): Promise<T> {
    const res = await this.request.post(
      `/api/kakopomoci.v1.${service}/${method}`,
      { data: body }
    )
    if (!res.ok()) {
      throw new Error(
        `${service}/${method} failed: ${res.status()} ${await res.text()}`
      )
    }
    return (await res.json()) as T
  }

  async login(login: string, password = PASSWORD): Promise<void> {
    await this.call("AuthService", "Login", { login, password })
  }

  async me(): Promise<number> {
    const res = await this.request.post("/api/kakopomoci.v1.AuthService/Me", {
      data: {},
    })
    return res.status()
  }
}

export type Emergency = { id: string; slug: string; title: string }
export type Location = { id: string; name: string }
export type Item = { id: string; name: string; unit: string }

type Position = { lat: number; lng: number }

/** Entity creation helpers on top of Api. */
export class Setup {
  readonly api: Api

  constructor(api: Api) {
    this.api = api
  }

  async emergency(
    title: string,
    slug: string,
    status = "EMERGENCY_STATUS_ACTIVE"
  ): Promise<Emergency> {
    const res = await this.api.call<{ emergency: Emergency }>(
      "EmergencyService",
      "Create",
      {
        status,
        emergency: {
          slug,
          title,
          summary: "E2E test",
          description: "",
          kind: "flood",
          center: { lat: 45.2671, lng: 19.8335 },
          defaultZoom: 12,
        },
      }
    )
    return res.emergency
  }

  async location(
    name: string,
    kind: string,
    position: Position = { lat: 45.25, lng: 19.84 }
  ): Promise<Location> {
    const res = await this.api.call<{ location: Location }>(
      "LocationService",
      "Create",
      {
        location: {
          name,
          kind,
          address: "Test ulica 1",
          city: "Novi Sad",
          position,
          phone: "",
          email: "",
          website: "",
          openingHours: "",
          description: "",
          isPermanent: false,
        },
      }
    )
    return res.location
  }

  async attach(
    emergencyId: string,
    locationId: string,
    site: Json = {}
  ): Promise<void> {
    await this.api.call("EmergencyService", "AttachLocation", {
      emergencyId,
      locationId,
      site: { status: "SITE_STATUS_OPEN", ...site },
    })
  }

  /** item finds a catalog item by name. The catalog is seeded by the migrations. */
  async item(name: string): Promise<Item> {
    const res = await this.api.call<{ items: Item[] }>(
      "SupplyService",
      "ListItems",
      { query: name }
    )
    const item = res.items.find((i) => i.name === name)
    if (!item) throw new Error(`catalog item ${name} not found`)
    return item
  }

  async request(
    emergencyId: string,
    locationId: string,
    itemId: string,
    priority: string,
    quantityNeeded?: string
  ): Promise<string> {
    const res = await this.api.call<{ request: { id: string } }>(
      "SupplyService",
      "CreateRequest",
      {
        emergencyId,
        locationId,
        itemId,
        priority,
        publicNote: "",
        ...(quantityNeeded ? { quantityNeeded } : {}),
      }
    )
    return res.request.id
  }

  async donate(
    emergencyId: string,
    locationId: string,
    itemId: string,
    quantity: string
  ): Promise<void> {
    await this.api.call("SupplyService", "RecordMovement", {
      emergencyId,
      locationId,
      itemId,
      kind: "MOVEMENT_KIND_DONATION_IN",
      quantity,
      donorName: "",
      note: "",
    })
  }

  async user(
    username: string,
    role = "USER_ROLE_COORDINATOR"
  ): Promise<{ id: string; username: string }> {
    const res = await this.api.call<{ user: { id: string; username: string } }>(
      "AdminService",
      "CreateUser",
      {
        username,
        email: `${username}@example.org`,
        displayName: username,
        role,
        password: PASSWORD,
      }
    )
    return res.user
  }
}
