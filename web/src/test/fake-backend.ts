import { Code, ConnectError } from "@connectrpc/connect"
import { createRouterTransport } from "@connectrpc/connect"
import { create } from "@bufbuild/protobuf"

import { AuthService } from "@/gen/kakopomoci/v1/auth_pb"
import { UserRole, UserSchema } from "@/gen/kakopomoci/v1/common_pb"

export function makeUser(role: UserRole = UserRole.COORDINATOR) {
  return create(UserSchema, {
    id: "u1",
    username: role === UserRole.ADMIN ? "admin" : "koordinator",
    email: "k@example.org",
    displayName: "Petar Petrović",
    role,
    hasPassword: true,
  })
}

type Options = {
  /** Current user. null means signed out: Me answers Unauthenticated. */
  user: ReturnType<typeof makeUser> | null
  /** Accepted password for Login. Default "tajna-lozinka". */
  password?: string
}

/** fakeAuthBackend is a fake AuthService with a tiny session state. */
export function fakeAuthBackend({ user, password = "tajna-lozinka" }: Options) {
  let current = user
  const calls = { login: 0, logout: 0, me: 0 }
  const transport = createRouterTransport(({ service }) => {
    service(AuthService, {
      me: () => {
        calls.me++
        if (!current)
          throw new ConnectError("not signed in", Code.Unauthenticated)
        return { user: current }
      },
      login: (req) => {
        calls.login++
        if (req.password !== password)
          throw new ConnectError(
            "Pogrešno korisničko ime ili lozinka",
            Code.Unauthenticated
          )
        current = user ?? makeUser()
        return { user: current }
      },
      logout: () => {
        calls.logout++
        current = null
        return {}
      },
      listMySessions: () => ({ sessions: [] }),
    })
  })
  return { transport, calls }
}
