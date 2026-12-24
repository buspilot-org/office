// Vuetify's own texts (empty lists, labels for screen readers). vuetify-nuxt-module
// reads them from vue-i18n under `$vuetify` and does not add them itself.
import { en } from 'vuetify/locale'

export default {
  $vuetify: { ...en, noDataText: 'Nothing found' },
}
