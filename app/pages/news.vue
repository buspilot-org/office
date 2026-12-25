<script setup lang="ts">
// News: posts for riders, and links / contact information (operator_link).
import type { Database } from '~/types/database.types'

definePageMeta({ roles: ['owner', 'editor'] })

type T = Database['public']['Tables']
type PostRow = T['post']['Row']
// What the crew told a trip's riders about a delay is a post too
// (trip_instance_id, server#426); it is on Today, not here.
// The list shows no bodies: it reads these columns only, and the editor
// reads the whole post when it opens (office#118).
// api_notice: only for posts that came through the public API (office#209).
const POST_LIST_COLUMNS = 'id, title, category, audience_id, route_id, published_at, expires_at, send_push, created_at, api_notice(key_name)'
const WAITING_COLUMNS = 'id, title, category, audience_id, route_id, published_at, expires_at, send_push, created_at, api_notice!inner(key_name)'
type ApiNotice = { api_notice: { key_name: string } | null }
type PostListRow = Pick<PostRow, 'id' | 'title' | 'category' | 'audience_id' | 'route_id' | 'published_at' | 'expires_at' | 'send_push' | 'created_at'> & ApiNotice
// Drafts from the API that wait for a person, also when they are older than
// the posts listed.
const WAITING_MAX = 20
// Newest posts first, a page at a time.
const POST_PAGE = 50
type LinkRow = T['operator_link']['Row']

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const reference = useReferenceData()
const op = useOperator()
const text = useText()
const notify = useNotify()

const tab = ref<'posts' | 'links'>('posts')
const posts = shallowRef<PostListRow[]>([])
const morePosts = ref(false)
const waiting = shallowRef<PostListRow[]>([])
const waitingCount = ref(0)
// The operator whose posts are listed: a reload after a change keeps as
// many posts as were shown.
let postsOf: string | null = null
const links = shallowRef<LinkRow[]>([])
const audiences = shallowRef<{ id: string, name: unknown }[]>([])
const routes = shallowRef<{ id: string, name: unknown }[]>([])

const { loading, error, refresh } = useOperatorLoader(async (operatorId, isStale) => {
  const shown = postsOf === operatorId ? Math.max(POST_PAGE, posts.value.length) : POST_PAGE
  // Audiences and routes from the reference cache (office#143).
  const [p, w, l, a, r] = await Promise.all([
    postPage(operatorId, null, shown),
    supabase.from('post').select(WAITING_COLUMNS, { count: 'exact' }).eq('operator_id', operatorId).is('trip_instance_id', null)
      .is('published_at', null).order('created_at', { ascending: false }).order('id').limit(WAITING_MAX),
    supabase.from('operator_link').select('*').eq('operator_id', operatorId).order('sort_order'),
    reference.audiences(operatorId),
    reference.routes(operatorId),
  ])
  if (isStale()) return
  for (const res of [p, w, l]) if (res.error) throw res.error
  posts.value = (p.data ?? []).slice(0, shown)
  morePosts.value = (p.data?.length ?? 0) > shown
  postsOf = operatorId
  waiting.value = w.data ?? []
  waitingCount.value = w.count ?? waiting.value.length
  links.value = l.data ?? []
  audiences.value = [...a]
  routes.value = [...r]
})

// One row more than asked for tells whether older posts are left. The next
// page starts after the last post shown, by created_at and then id (posts
// saved in one transaction share created_at).
function postPage(operatorId: string, after: PostListRow | null, size = POST_PAGE) {
  let q = supabase.from('post').select(POST_LIST_COLUMNS).eq('operator_id', operatorId).is('trip_instance_id', null)
  if (after) q = q.or(`created_at.lt."${after.created_at}",and(created_at.eq."${after.created_at}",id.gt.${after.id})`)
  return q.order('created_at', { ascending: false }).order('id').limit(size + 1)
}
const loadingMore = ref(false)
async function loadMorePosts() {
  const operatorId = op.currentId.value
  const last = posts.value.at(-1)
  if (!operatorId || !last || loadingMore.value) return
  loadingMore.value = true
  const { data, error: err } = await postPage(operatorId, last)
  loadingMore.value = false
  if (op.currentId.value !== operatorId || posts.value.at(-1)?.id !== last.id) return
  if (err) return notify.error(err)
  posts.value = [...posts.value, ...(data ?? []).slice(0, POST_PAGE)]
  morePosts.value = (data?.length ?? 0) > POST_PAGE
}

const nameOf = (list: { id: string, name: unknown }[], id: string | null) => (id ? text(list.find(x => x.id === id)?.name) : null)
const statusColor: Record<PostStatus, string> = { draft: 'default', scheduled: 'info', published: 'success', expired: 'default' }
const fmt = (iso: string | null) => (iso ? `${dateInTimeZone(new Date(iso), op.timezone.value)} ${formatClock(iso, op.timezone.value)}` : '—')

// Posts
const categoryFilter = ref<PostCategory[]>([])
const visiblePosts = computed(() =>
  categoryFilter.value.length === 0 ? posts.value : posts.value.filter(p => categoryFilter.value.includes(p.category)),
)
const postDialog = ref(false)
const postSelected = ref<PostRow | null>(null)
const postKeyName = ref<string | null>(null)
const openingPost = ref<string | null>(null)
// A newer click drops an older click's read: the editor never gets a post
// other than the one last asked for.
let openSeq = 0
async function openPost(p: PostListRow | null) {
  const mine = ++openSeq
  openingPost.value = null
  if (!p) {
    postSelected.value = null
    postKeyName.value = null
    postDialog.value = true
    return
  }
  const operatorId = op.currentId.value
  openingPost.value = p.id
  const { data, error: err } = await supabase.from('post').select('*').eq('id', p.id).single()
  if (mine !== openSeq) return
  openingPost.value = null
  if (postDialog.value || op.currentId.value !== operatorId) return
  if (err) return notify.error(err)
  postSelected.value = data
  postKeyName.value = p.api_notice?.key_name ?? null
  postDialog.value = true
}
const deletingPost = ref<PostListRow | null>(null)
const deletePostOpen = computed({ get: () => !!deletingPost.value, set: (v) => { if (!v) deletingPost.value = null } })
const busy = ref(false)
async function deletePost() {
  if (!deletingPost.value) return
  busy.value = true
  const { error: err } = await supabase.from('post').delete().eq('id', deletingPost.value.id)
  busy.value = false
  if (err) return notify.error(err)
  deletingPost.value = null
  await refresh()
}

// Links
const linkDialog = ref(false)
const linkEditing = ref<LinkRow | null>(null)
const linkLabel = ref<I18nText>({})
const linkUrl = ref('')
const linkOrder = ref('0')
function openLink(l: LinkRow | null) {
  linkEditing.value = l
  linkLabel.value = i18nFormValue(l?.label, op.languages.value)
  linkUrl.value = l?.url ?? 'https://'
  linkOrder.value = String(l?.sort_order ?? (links.value.length + 1))
  linkDialog.value = true
}
const linkValid = computed(() => !!cleanI18nText(linkLabel.value) && isValidLinkUrl(linkUrl.value) && Number.isInteger(Number(linkOrder.value)))
async function saveLink() {
  if (!linkValid.value || !op.currentId.value) return
  busy.value = true
  const values = { label: cleanI18nText(linkLabel.value)!, url: linkUrl.value.trim(), sort_order: Number(linkOrder.value) }
  const { error: err } = linkEditing.value
    ? await supabase.from('operator_link').update(values).eq('id', linkEditing.value.id)
    : await supabase.from('operator_link').insert({ ...values, operator_id: op.currentId.value })
  busy.value = false
  if (err) return notify.error(err)
  linkDialog.value = false
  notify.success(t('common.saved'))
  await refresh()
}
async function deleteLink(l: LinkRow) {
  const { error: err } = await supabase.from('operator_link').delete().eq('id', l.id)
  if (err) return notify.error(err)
  await refresh()
}
</script>

<template>
  <div>
    <PageHeader :title="t('news.title')" />
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>

    <v-tabs v-model="tab" class="mb-4">
      <v-tab value="posts">{{ t('news.tabs.posts') }}</v-tab>
      <v-tab value="links">{{ t('news.tabs.links') }}</v-tab>
    </v-tabs>

    <v-window v-model="tab">
      <v-window-item value="posts">
        <v-card v-if="waiting.length > 0" border flat class="waiting mb-4" data-testid="posts-waiting">
          <v-card-title class="text-subtitle-1 font-weight-bold text-wrap"><v-icon icon="mdi-key-variant" size="small" start color="warning" />{{ t('news.api.waiting', { n: waitingCount }, waitingCount) }}</v-card-title>
          <v-card-text class="pb-2">
            <p class="text-body-2 mb-2">{{ t('news.api.waitingHint') }}</p>
            <ul class="waiting-list">
              <li v-for="p in waiting" :key="p.id" class="d-flex flex-wrap align-center ga-2 py-2" data-testid="post-waiting">
                <div class="waiting-text">
                  <div class="font-weight-medium">{{ text(p.title) }}</div>
                  <div class="text-caption text-medium-emphasis">{{ [t('news.api.by', { name: p.api_notice?.key_name ?? '' }), nameOf(routes, p.route_id), fmt(p.created_at)].filter(Boolean).join(' · ') }}</div>
                  <div v-if="p.expires_at && new Date(p.expires_at) <= new Date()" class="text-caption text-warning" data-testid="post-ended">{{ t('news.api.ended') }}</div>
                </div>
                <v-btn size="small" variant="tonal" color="primary" :loading="openingPost === p.id" :aria-label="`${t('news.api.read')}: ${text(p.title)}`" data-testid="post-read" @click="openPost(p)">{{ t('news.api.read') }}</v-btn>
                <v-btn size="small" variant="text" icon="mdi-delete" :aria-label="`${t('common.delete')}: ${text(p.title)}`" data-testid="post-waiting-delete" @click="deletingPost = p" />
              </li>
            </ul>
            <p v-if="waitingCount > waiting.length" class="text-caption text-medium-emphasis">{{ t('news.api.waitingMore', { n: waiting.length }) }}</p>
          </v-card-text>
        </v-card>
        <div class="d-flex flex-wrap align-center ga-3 mb-3">
          <v-btn color="primary" prepend-icon="mdi-plus" @click="openPost(null)">{{ t('news.new') }}</v-btn>
          <v-chip-group v-if="posts.length > 0" v-model="categoryFilter" multiple column :aria-label="t('news.filterByCategory')" data-testid="category-filter">
            <v-chip v-for="c in POST_CATEGORIES" :key="c" :value="c" :prepend-icon="POST_CATEGORY_ICON[c]" filter variant="outlined" size="small">
              {{ t(`news.categories.${c}`) }}
            </v-chip>
          </v-chip-group>
        </div>
        <v-card v-if="visiblePosts.length > 0" border flat>
          <v-table data-testid="posts-table">
            <thead>
              <tr>
                <th>{{ t('news.postTitle') }}</th>
                <th>{{ t('news.category') }}</th>
                <th>{{ t('news.audience') }}</th>
                <th>{{ t('news.publishedAt') }}</th>
                <th>{{ t('news.expires') }}</th>
                <th>{{ t('news.status') }}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in visiblePosts" :key="p.id">
                <td>
                  {{ text(p.title) }}
                  <v-icon v-if="p.send_push" icon="mdi-bell-ring-outline" size="small" :title="t('news.sendPush')" />
                  <div v-if="p.route_id" class="text-caption text-medium-emphasis">{{ nameOf(routes, p.route_id) }}</div>
                  <div v-if="p.api_notice" class="text-caption text-medium-emphasis" data-testid="post-from-api">{{ t('news.api.by', { name: p.api_notice.key_name }) }}</div>
                </td>
                <td>
                  <v-chip size="small" variant="tonal" :color="POST_CATEGORY_COLOR[p.category]" :prepend-icon="POST_CATEGORY_ICON[p.category]">
                    {{ t(`news.categories.${p.category}`) }}
                  </v-chip>
                </td>
                <td>{{ nameOf(audiences, p.audience_id) ?? t('news.allMembers') }}</td>
                <td class="tabular">{{ fmt(p.published_at) }}</td>
                <td class="tabular">{{ fmt(p.expires_at) }}</td>
                <td><v-chip size="small" variant="tonal" :color="statusColor[postStatus(p)]">{{ t(`news.statuses.${postStatus(p)}`) }}</v-chip></td>
                <td class="text-right text-no-wrap">
                  <v-btn size="small" variant="text" icon="mdi-pencil" :aria-label="t('common.edit')" :loading="openingPost === p.id" @click="openPost(p)" />
                  <v-btn size="small" variant="text" icon="mdi-delete" :aria-label="t('common.delete')" @click="deletingPost = p" />
                </td>
              </tr>
            </tbody>
          </v-table>
        </v-card>
        <EmptyState v-else-if="!loading && posts.length > 0" icon="mdi-filter-off-outline" :title="t('news.noMatch')" :text="morePosts ? t('news.noMatchOlder') : undefined" />
        <EmptyState v-else-if="!loading" icon="mdi-bullhorn" :title="t('news.empty')" />
        <div v-if="morePosts" class="d-flex justify-center mt-3">
          <v-btn variant="text" prepend-icon="mdi-chevron-down" :loading="loadingMore" data-testid="posts-more" @click="loadMorePosts">{{ t('news.olderPosts') }}</v-btn>
        </div>
      </v-window-item>

      <v-window-item value="links">
        <div class="mb-3"><v-btn color="primary" prepend-icon="mdi-plus" @click="openLink(null)">{{ t('links.new') }}</v-btn></div>
        <v-card v-if="links.length > 0" border flat>
          <v-table>
            <thead>
              <tr>
                <th>{{ t('links.label') }}</th>
                <th>{{ t('links.url') }}</th>
                <th>{{ t('links.order') }}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              <tr v-for="l in links" :key="l.id">
                <td>{{ text(l.label) }}</td>
                <td class="text-break">{{ l.url }}</td>
                <td class="tabular">{{ l.sort_order }}</td>
                <td class="text-right text-no-wrap">
                  <v-btn size="small" variant="text" icon="mdi-pencil" :aria-label="t('common.edit')" @click="openLink(l)" />
                  <v-btn size="small" variant="text" icon="mdi-delete" :aria-label="t('common.delete')" @click="deleteLink(l)" />
                </td>
              </tr>
            </tbody>
          </v-table>
        </v-card>
        <EmptyState v-else-if="!loading" icon="mdi-link-variant" :title="t('links.empty')" />
      </v-window-item>
    </v-window>

    <PostDialog v-model="postDialog" :post="postSelected" :api-key-name="postKeyName" :audiences="audiences" :routes="routes" @saved="refresh" />
    <ConfirmDialog
      v-model="deletePostOpen"
      :title="t('news.deleteTitle')"
      :text="deletingPost ? text(deletingPost.title) : ''"
      :confirm-label="t('common.delete')"
      :busy="busy"
      @confirm="deletePost"
    />

    <v-dialog v-model="linkDialog" max-width="520">
      <v-card :title="linkEditing ? t('links.edit') : t('links.new')">
        <v-card-text>
          <I18nTextField v-model="linkLabel" :languages="op.languages.value" :label="t('links.label')" :maxlength="TEXT_MAX.name" required />
          <v-text-field v-model="linkUrl" :label="t('links.url')" :maxlength="TEXT_MAX.url" :hint="t('links.urlHint')" persistent-hint :error-messages="linkUrl && !isValidLinkUrl(linkUrl) ? [t('links.invalidUrl')] : []" />
          <v-text-field v-model="linkOrder" type="number" :label="t('links.order')" class="mt-2" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="linkDialog = false">{{ t('common.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="busy" :disabled="!linkValid" @click="saveLink">{{ t('common.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.waiting {
  border-inline-start: 4px solid rgb(var(--v-theme-warning)) !important;
}
.waiting-list {
  list-style: none;
  padding: 0;
}
.waiting-list li + li {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
.waiting-text {
  flex: 1 1 200px;
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
