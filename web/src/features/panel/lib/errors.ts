import { Code, ConnectError } from "@connectrpc/connect"
import type { TFunction } from "i18next"
import { toast } from "sonner"

/** panelErrorMessage maps a failed RPC to a Serbian message for the user. */
export function panelErrorMessage(error: unknown, t: TFunction): string {
  const err = ConnectError.from(error)
  switch (err.code) {
    case Code.AlreadyExists:
      return t("panel:errors.alreadyExists")
    case Code.InvalidArgument:
      return t("panel:errors.invalidArgument")
    case Code.PermissionDenied:
      return t("panel:errors.permissionDenied")
    case Code.NotFound:
      return t("panel:errors.notFound")
    case Code.FailedPrecondition:
      return t("panel:errors.failedPrecondition")
    case Code.Unauthenticated:
      return t("panel:errors.unauthenticated")
    case Code.Unavailable:
      return t("common:errors.network")
    default:
      return t("common:errors.generic")
  }
}

/** toastError shows an error toast with the mapped message. */
export function toastError(error: unknown, t: TFunction) {
  toast.error(panelErrorMessage(error, t))
}
