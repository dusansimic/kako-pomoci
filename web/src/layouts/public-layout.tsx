import { lazy, Suspense, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link, Outlet } from "react-router"

import { ScriptToggle } from "@/components/script-toggle"
import { Button } from "@/components/ui/button"
import { Sun } from "lucide-react"

// The theme menu (Base UI menu + floating-ui) loads after first paint. A plain button of
// the same size holds its place until then.
const ThemeToggle = lazy(() =>
  import("@/components/theme-toggle").then((m) => ({ default: m.ThemeToggle }))
)

/** PublicLayout is the header + footer around public pages. */
export function PublicLayout({ children }: { children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-2 px-4">
          <Link to="/" className="text-lg font-semibold tracking-tight">
            {t("common:app.name")}
          </Link>
          <div className="flex items-center gap-2">
            <ScriptToggle />
            <Suspense
              fallback={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("common:theme.toggle")}
                >
                  <Sun className="size-4" />
                </Button>
              }
            >
              <ThemeToggle />
            </Suspense>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        {children ?? <Outlet />}
      </main>
      <footer className="border-t text-muted-foreground">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 py-4 text-sm sm:flex-row sm:justify-between">
          <span>{t("common:footer.text")}</span>
          <span>{t("common:footer.map")}</span>
        </div>
      </footer>
    </div>
  )
}
