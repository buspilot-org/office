// Extension points for a build that uses Office as a Nuxt layer (office#125).
// Empty here: Office on its own adds nothing. A layer sets them in its own
// app.config.ts; Nuxt merges the layers' app configs.
import type { NavItem } from './utils/navigation'

export default defineAppConfig({
  office: {
    /** Menu entries after "Plan", filtered by role like Office's own. Labels are i18n keys from the layer's locale files. */
    extraNav: [] as NavItem[],
  },
})
