import {
  Building2,
  ClipboardList,
  HandHeart,
  LayoutDashboard,
  LogOut,
  MapPin,
  Package,
  PackagePlus,
  ScrollText,
  ShieldAlert,
  User as UserIcon,
  Users,
  Warehouse,
  type LucideIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"
import {
  Link,
  Outlet,
  useLocation,
  useMatch,
  useRouteLoaderData,
} from "react-router"

import { ScriptToggle } from "@/components/script-toggle"
import { ThemeToggle } from "@/components/theme-toggle"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { UserRole, type User } from "@/gen/kakopomoci/v1/common_pb"
import { PANEL_ROUTE_ID } from "@/features/auth/api"
import { useLogout } from "@/features/auth/use-logout"
import { useTx } from "@/lib/tx"

type NavItem = {
  to: string
  labelKey: string
  icon: LucideIcon
  end?: boolean
}

const generalItems: NavItem[] = [
  {
    to: "/panel",
    labelKey: "panel:nav.home",
    icon: LayoutDashboard,
    end: true,
  },
  {
    to: "/panel/vanredne-situacije",
    labelKey: "panel:nav.emergencies",
    icon: ShieldAlert,
  },
  { to: "/panel/lokacije", labelKey: "panel:nav.locations", icon: MapPin },
  { to: "/panel/artikli", labelKey: "panel:nav.items", icon: Package },
]

function emergencyItems(id: string): NavItem[] {
  return [
    {
      to: `/panel/v/${id}/lokacije`,
      labelKey: "panel:nav.sites",
      icon: Building2,
    },
    {
      to: `/panel/v/${id}/potrebe`,
      labelKey: "panel:nav.requests",
      icon: ClipboardList,
    },
    {
      to: `/panel/v/${id}/prijem`,
      labelKey: "panel:nav.intake",
      icon: PackagePlus,
    },
    {
      to: `/panel/v/${id}/zalihe`,
      labelKey: "panel:nav.stock",
      icon: Warehouse,
    },
    {
      to: `/panel/v/${id}/volonteri`,
      labelKey: "panel:nav.volunteers",
      icon: HandHeart,
    },
  ]
}

const adminItems: NavItem[] = [
  { to: "/panel/admin/korisnici", labelKey: "admin:nav.users", icon: Users },
  { to: "/panel/admin/sesije", labelKey: "admin:nav.sessions", icon: UserIcon },
  { to: "/panel/admin/dnevnik", labelKey: "admin:nav.audit", icon: ScrollText },
]

function NavGroup({ label, items }: { label: string; items: NavItem[] }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => {
            const active = item.end
              ? pathname === item.to
              : pathname === item.to || pathname.startsWith(item.to + "/")
            return (
              <SidebarMenuItem key={item.to}>
                <SidebarMenuButton
                  isActive={active}
                  tooltip={t(item.labelKey)}
                  render={<Link to={item.to} />}
                >
                  <item.icon />
                  <span>{t(item.labelKey)}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

function UserMenu({ user }: { user: User }) {
  const { t } = useTranslation()
  const tx = useTx()
  const logout = useLogout()
  const name = user.displayName || user.username
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <SidebarMenuButton
            size="lg"
            aria-label={t("panel:user.menu")}
            data-testid="user-menu"
          />
        }
      >
        <Avatar className="size-8">
          <AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="grid flex-1 text-left text-sm leading-tight">
          <span className="truncate font-medium">{tx(name)}</span>
          <span className="truncate text-xs text-muted-foreground">
            {user.role === UserRole.ADMIN
              ? t("common:enums.userRole.admin")
              : t("common:enums.userRole.coordinator")}
          </span>
        </div>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{user.email || user.username}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link to="/panel/nalog" />}>
          <UserIcon /> {t("panel:user.account")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void logout()}>
          <LogOut /> {t("panel:user.logout")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** PanelLayout is the sidebar shell of the panel. Needs the route loader data of the panel route. */
export function PanelLayout() {
  const { t } = useTranslation()
  const user = useRouteLoaderData(PANEL_ROUTE_ID) as User | undefined
  const emergencyMatch = useMatch("/panel/v/:id/*")
  const emergencyId = emergencyMatch?.params.id

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" render={<Link to="/panel" />}>
                <span className="text-base font-semibold">
                  {t("common:app.name")}
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          <NavGroup label={t("panel:nav.general")} items={generalItems} />
          {emergencyId ? (
            <NavGroup
              label={t("panel:nav.emergency")}
              items={emergencyItems(emergencyId)}
            />
          ) : null}
          {user?.role === UserRole.ADMIN ? (
            <NavGroup label={t("admin:nav.group")} items={adminItems} />
          ) : null}
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              {user ? <UserMenu user={user} /> : null}
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger aria-label={t("panel:nav.toggle")} />
          <Separator orientation="vertical" className="h-4" />
          <div className="ml-auto flex items-center gap-2">
            <Link
              to="/"
              className="hidden text-sm text-muted-foreground hover:text-foreground sm:inline"
            >
              {t("panel:nav.openPublic")}
            </Link>
            <ScriptToggle />
            <ThemeToggle />
          </div>
        </header>
        <div className="flex-1 p-4">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
