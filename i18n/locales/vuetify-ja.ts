// Vuetify's own texts (empty lists, labels for screen readers). vuetify-nuxt-module
// reads them from vue-i18n under `$vuetify` and does not add them itself.
import { ja } from 'vuetify/locale'

export default {
  $vuetify: {
    ...ja,
    noDataText: '該当する項目がありません',
    input: { ...ja.input, clear: '{0}を消去' },
  },
}
