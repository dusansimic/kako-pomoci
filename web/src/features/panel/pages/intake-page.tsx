import { useTranslation } from "react-i18next"
import { Link, useParams } from "react-router"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { IntakeForm } from "@/features/panel/components/intake-form"
import { MovementsList } from "@/features/panel/components/movements-list"
import {
  PageHeader,
  QueryBoundary,
} from "@/features/panel/components/page-parts"
import { useEmergencySites } from "@/features/panel/lib/use-sites"
import { MovementKind } from "@/gen/kakopomoci/v1/common_pb"
import { Tx } from "@/lib/tx"

/** IntakePage: fast donation intake (phone-first). Route /panel/v/:id/prijem. */
export function IntakePage() {
  const { t } = useTranslation()
  const { id = "" } = useParams()
  const { query, emergency, options } = useEmergencySites(id)

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={t("panel:pages.intake.title")}
        description={emergency ? <Tx>{emergency.title}</Tx> : null}
      />
      <QueryBoundary query={query}>
        {() =>
          options.length === 0 ? (
            <Alert>
              <AlertDescription>
                {t("panel:intake.noSites")}{" "}
                <Link className="underline" to={`/panel/v/${id}/lokacije`}>
                  {t("panel:nav.sites")}
                </Link>
              </AlertDescription>
            </Alert>
          ) : (
            <IntakeForm emergencyId={id} siteOptions={options} />
          )
        }
      </QueryBoundary>
      <section className="mt-8" aria-labelledby="intake-recent">
        <h2 id="intake-recent" className="mb-3 text-lg font-semibold">
          {t("panel:intake.recent")}
        </h2>
        <MovementsList
          emergencyId={id}
          kinds={[MovementKind.DONATION_IN]}
          pageSize={10}
          recentOnly
          testId="recent-donations"
        />
      </section>
    </div>
  )
}
