// All namespaces in one place. For tests only: the app loads panel, admin and auth
// namespaces on demand (see loadNamespaces in i18n.ts).
import admin from "@/locales/sr-Latn/admin.json"
import auth from "@/locales/sr-Latn/auth.json"
import common from "@/locales/sr-Latn/common.json"
import panel from "@/locales/sr-Latn/panel.json"
import publicNs from "@/locales/sr-Latn/public.json"

export const srLatn = { common, public: publicNs, panel, admin, auth }
