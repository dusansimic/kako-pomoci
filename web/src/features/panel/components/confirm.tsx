import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

export type ConfirmOptions = {
  title: string
  description?: ReactNode
  /** Label of the confirm button. Default: "Potvrdi". */
  confirmLabel?: string
  destructive?: boolean
  onConfirm: () => void | Promise<void>
}

/**
 * useConfirm gives ask(options) and a dialog element to render once in the page.
 * ask() opens the confirm dialog. onConfirm runs when the user agrees.
 */
export function useConfirm() {
  const { t } = useTranslation()
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const [busy, setBusy] = useState(false)

  const dialog = (
    <AlertDialog
      open={options !== null}
      onOpenChange={(open) => {
        if (!open && !busy) setOptions(null)
      }}
    >
      <AlertDialogContent data-testid="confirm-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{options?.title}</AlertDialogTitle>
          {options?.description ? (
            <AlertDialogDescription>
              {options.description}
            </AlertDialogDescription>
          ) : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="confirm-cancel">
            {t("panel:common.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            data-testid="confirm-accept"
            variant={options?.destructive ? "destructive" : "default"}
            disabled={busy}
            onClick={async () => {
              if (!options) return
              setBusy(true)
              try {
                await options.onConfirm()
              } finally {
                setBusy(false)
                setOptions(null)
              }
            }}
          >
            {options?.confirmLabel ?? t("panel:common.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { ask: setOptions, dialog }
}
