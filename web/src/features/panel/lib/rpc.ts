import type {
  DescMessage,
  DescMethodUnary,
  DescService,
  MessageInitShape,
  MessageShape,
} from "@bufbuild/protobuf"
import { createConnectQueryKey, useMutation } from "@connectrpc/connect-query"
import { useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { toastError } from "@/features/panel/lib/errors"

/** useInvalidate returns a function that refetches all queries of the given services. */
export function useInvalidate() {
  const queryClient = useQueryClient()
  return (...services: DescService[]) =>
    Promise.all(
      services.map((schema) =>
        queryClient.invalidateQueries({
          queryKey: createConnectQueryKey({ schema, cardinality: undefined }),
        })
      )
    )
}

type ActionOptions = {
  /** Services whose queries are refetched after success. */
  invalidate: DescService[]
  /** i18n key (full, with namespace) of the success toast. */
  success?: string
}

/**
 * useRpcAction wraps a mutation: on success it invalidates queries and shows a toast,
 * on failure it shows a toast with the mapped message. run() resolves to the response,
 * or undefined when the call failed.
 */
export function useRpcAction<I extends DescMessage, O extends DescMessage>(
  method: DescMethodUnary<I, O>,
  { invalidate, success }: ActionOptions
) {
  const { t } = useTranslation()
  const mutation = useMutation(method)
  const invalidateQueries = useInvalidate()

  async function run(
    input: MessageInitShape<I>
  ): Promise<MessageShape<O> | undefined> {
    try {
      const res = await mutation.mutateAsync(input)
      await invalidateQueries(...invalidate)
      if (success) toast.success(t(success))
      return res
    } catch (error) {
      toastError(error, t)
      return undefined
    }
  }

  return { run, isPending: mutation.isPending }
}
