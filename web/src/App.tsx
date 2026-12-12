import { useState } from "react"
import { RouterProvider } from "react-router"

import { createApp, createDefaultTransport } from "@/app/create-app"
import { Providers } from "@/app/providers"

export function App() {
  const [app] = useState(() =>
    createApp({ transport: createDefaultTransport() })
  )
  return (
    <Providers transport={app.transport} queryClient={app.queryClient}>
      <RouterProvider router={app.router} />
    </Providers>
  )
}

export default App
