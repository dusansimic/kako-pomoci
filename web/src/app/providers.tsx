import type { Transport } from "@connectrpc/connect"
import { TransportProvider } from "@connectrpc/connect-query"
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query"
import { lazy, Suspense, type ReactNode } from "react"
import { I18nextProvider } from "react-i18next"
import type { i18n as I18n } from "i18next"

import { ThemeProvider } from "@/components/theme-provider"
import { i18n as defaultI18n } from "@/lib/i18n"

// The toaster (sonner) is only needed once a toast shows. Load it after first paint.
const Toaster = lazy(() =>
  import("@/components/ui/sonner").then((m) => ({ default: m.Toaster }))
)

type Props = {
  transport: Transport
  queryClient: QueryClient
  i18n?: I18n
  children: ReactNode
}

/** Providers: theme, i18n, Connect transport, react-query. The router goes inside. */
export function Providers({
  transport,
  queryClient,
  i18n = defaultI18n,
  children,
}: Props) {
  return (
    <ThemeProvider>
      <I18nextProvider i18n={i18n}>
        <TransportProvider transport={transport}>
          <QueryClientProvider client={queryClient}>
            {children}
            <Suspense fallback={null}>
              <Toaster richColors closeButton />
            </Suspense>
          </QueryClientProvider>
        </TransportProvider>
      </I18nextProvider>
    </ThemeProvider>
  )
}
