import { useMutation } from "@connectrpc/connect-query"
import { useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router"
import { toast } from "sonner"

import { AuthService } from "@/gen/kakopomoci/v1/auth_pb"
import { LOGIN_PATH } from "@/features/auth/api"

/** useLogout returns a function that ends the session, clears the cache and opens the login page. */
export function useLogout() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const mutation = useMutation(AuthService.method.logout)

  return async () => {
    try {
      await mutation.mutateAsync({})
    } catch {
      toast.error(t("auth:logout.failed"))
    }
    queryClient.clear()
    await navigate(LOGIN_PATH, { replace: true })
  }
}
