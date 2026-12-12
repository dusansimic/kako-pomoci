import { HandHeart, LifeBuoy } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router"

import { EmergencyStatus } from "@/gen/kakopomoci/v1/common_pb"
import { Tx } from "@/lib/tx"

import { EmergencyBoundary } from "./components/emergency-boundary"
import { BackLink } from "./components/page-header"
import { UpdatedAt } from "./components/updated-at"

const CTA_CLASS =
  "flex min-h-32 flex-1 flex-col justify-center gap-2 rounded-3xl p-6 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:ring-offset-2"

/** EmergencyPage is the home of one emergency: summary and the two big buttons. */
export function EmergencyPage() {
  const { t } = useTranslation()
  return (
    <EmergencyBoundary>
      {(emergency, slug) => (
        <div className="flex flex-col gap-6">
          <BackLink to="/">{t("public:emergency.back")}</BackLink>
          <header className="flex flex-col gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">
              <Tx>{emergency.title}</Tx>
            </h1>
            {emergency.summary ? (
              <p className="text-lg text-muted-foreground">
                <Tx>{emergency.summary}</Tx>
              </p>
            ) : null}
            <UpdatedAt
              value={emergency.updatedAt}
              className="text-sm text-muted-foreground"
            />
            {emergency.status === EmergencyStatus.RESOLVED ? (
              <p role="status" className="text-sm font-medium">
                {t("public:emergency.ended")}
              </p>
            ) : null}
          </header>
          <nav className="flex flex-col gap-4 sm:flex-row">
            <Link
              to={`/v/${slug}/pomoc`}
              data-testid="cta-help"
              className={`${CTA_CLASS} bg-primary text-primary-foreground`}
            >
              <HandHeart className="size-8" aria-hidden />
              <span className="text-2xl font-semibold">
                {t("public:emergency.wantToHelp")}
              </span>
              <span className="text-sm opacity-90">
                {t("public:emergency.wantToHelpText")}
              </span>
            </Link>
            <Link
              to={`/v/${slug}/potrebna-pomoc`}
              data-testid="cta-need-help"
              className={`${CTA_CLASS} border-2 border-primary bg-card text-card-foreground`}
            >
              <LifeBuoy className="size-8" aria-hidden />
              <span className="text-2xl font-semibold">
                {t("public:emergency.needHelp")}
              </span>
              <span className="text-sm text-muted-foreground">
                {t("public:emergency.needHelpText")}
              </span>
            </Link>
          </nav>
          {emergency.description ? (
            <section className="max-w-prose whitespace-pre-line">
              <Tx>{emergency.description}</Tx>
            </section>
          ) : null}
        </div>
      )}
    </EmergencyBoundary>
  )
}
