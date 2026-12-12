import { Code, ConnectError } from "@connectrpc/connect"
import type { TFunction } from "i18next"

/** errorMessage returns the message to show to the user for a failed RPC. */
export function errorMessage(error: unknown, t: TFunction): string {
  const err = ConnectError.from(error)
  if (err.code === Code.Unavailable) return t("common:errors.network")
  if (err.rawMessage) return err.rawMessage
  return t("common:errors.generic")
}
