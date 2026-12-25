import type { StaffRole } from '~/composables/useOperator'

export interface NavItem {
  to: string
  icon: string
  /** i18n key */
  label: string
  roles: StaffRole[]
  /** Not for Buspilot support working under a grant (the staff list stays closed to it, server#189). */
  notForSupport?: boolean
}

const EDITORS: StaffRole[] = ['owner', 'editor']

// Drivers see today's trips and the vehicle bookings only (admin-console.md,
// "Users and roles").
export const NAV_ITEMS: NavItem[] = [
  { to: '/', icon: 'mdi-calendar-today', label: 'nav.today', roles: ['owner', 'editor', 'driver'] },
  // Who uses which vehicle when (office#86): every staff member reads the
  // calendar; booking is checked on the page (canBook).
  { to: '/bookings', icon: 'mdi-calendar-clock', label: 'nav.bookings', roles: ['owner', 'editor', 'driver'] },
  // Is every bus visible to riders today? (office#22)
  { to: '/status', icon: 'mdi-shield-check-outline', label: 'nav.status', roles: EDITORS },
  { to: '/routes', icon: 'mdi-map-marker-path', label: 'nav.routes', roles: EDITORS },
  // Stops on their own, shared between routes (office#50).
  { to: '/stops', icon: 'mdi-bus-stop', label: 'nav.stops', roles: EDITORS },
  { to: '/schedule', icon: 'mdi-timetable', label: 'nav.schedule', roles: EDITORS },
  // Who drives what on a day (office#24); needs the staff list, like Drivers.
  { to: '/dispatch', icon: 'mdi-clipboard-account-outline', label: 'nav.dispatch', roles: EDITORS, notForSupport: true },
  { to: '/vehicles', icon: 'mdi-bus', label: 'nav.vehicles', roles: EDITORS },
  { to: '/drivers', icon: 'mdi-card-account-details-outline', label: 'nav.drivers', roles: EDITORS, notForSupport: true },
  // Notices to the crew (office#200); needs the staff list, and the server keeps them closed to support.
  { to: '/notices', icon: 'mdi-email-outline', label: 'nav.notices', roles: EDITORS, notForSupport: true },
  { to: '/checklists', icon: 'mdi-clipboard-check-outline', label: 'nav.checklists', roles: EDITORS },
  // When finished trips were at their stops (office#17); no names.
  { to: '/history', icon: 'mdi-history', label: 'nav.history', roles: EDITORS },
  // Personal data about employees: owners and editors only (server#29).
  { to: '/shifts', icon: 'mdi-account-clock', label: 'nav.shifts', roles: EDITORS },
  { to: '/audiences', icon: 'mdi-account-group', label: 'nav.audiences', roles: EDITORS },
  { to: '/news', icon: 'mdi-bullhorn', label: 'nav.news', roles: EDITORS },
  // The plan and what it uses (office#90).
  { to: '/plan', icon: 'mdi-card-text-outline', label: 'nav.plan', roles: EDITORS },
  // Let Buspilot support help, and what it changed (office#96).
  { to: '/support', icon: 'mdi-lifebuoy', label: 'nav.support', roles: ['owner'] },
  // Publishing the timetable as GTFS-JP (office#32).
  { to: '/gtfs', icon: 'mdi-earth', label: 'nav.gtfs', roles: ['owner'] },
  // Keys for the operator's own systems (office#208).
  { to: '/api-keys', icon: 'mdi-key-variant', label: 'nav.apiKeys', roles: ['owner'] },
  { to: '/settings', icon: 'mdi-cog', label: 'nav.settings', roles: ['owner'] },
]

/**
 * The menu for a role. `extra` are the entries a layer adds through the app
 * config (`office.extraNav`, office#125): they come after "Plan" and are
 * filtered like Office's own.
 */
export function navFor(role: StaffRole | null, support = false, extra: readonly NavItem[] = []): NavItem[] {
  if (!role) return []
  const plan = NAV_ITEMS.findIndex(item => item.to === '/plan') + 1
  const items = [...NAV_ITEMS.slice(0, plan), ...extra, ...NAV_ITEMS.slice(plan)]
  return items.filter(item => item.roles.includes(role) && !(support && item.notForSupport))
}
