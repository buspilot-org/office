// The photos of one checklist record (server#32). They are private: the
// server lists them only for the operator's owners and editors and the
// person who took them, and each picture is read through a link that ends
// after a minute, made when it is shown.
import type { Database } from '~/types/database.types'

export const CHECKLIST_PHOTO_BUCKET = 'checklist-photos'
const LINK_SECONDS = 60

/** `deleted`: named in the answer, but its time to be kept is over. */
export type ChecklistPhotoState = 'here' | 'waiting' | 'missing' | 'deleted'
export interface ChecklistPhoto {
  state: ChecklistPhotoState
  path: string | null
  url: string | null
}
const DELETED: ChecklistPhoto = { state: 'deleted', path: null, url: null }

export function useChecklistPhotos(recordId: () => string) {
  const supabase = useSupabaseClient<Database>()
  const photos = shallowRef<Map<string, ChecklistPhoto>>(new Map())
  const status = ref<'idle' | 'loading' | 'ready' | 'notAllowed' | 'failed'>('idle')

  async function load() {
    if (status.value === 'loading') return
    status.value = 'loading'
    const { data, error } = await supabase.rpc('checklist_photos', { p_record_id: recordId() })
    // Buspilot's support reads the record, but never the photos.
    if (error) {
      status.value = error.code === '42501' ? 'notAllowed' : 'failed'
      return
    }
    const here = data.filter(p => p.state === 'here').map(p => p.path)
    const links = new Map<string, string>()
    if (here.length > 0) {
      const signed = await supabase.storage.from(CHECKLIST_PHOTO_BUCKET).createSignedUrls(here, LINK_SECONDS)
      if (signed.error) {
        status.value = 'failed'
        return
      }
      for (const s of signed.data) if (s.path && s.signedUrl) links.set(s.path, s.signedUrl)
    }
    photos.value = new Map(data.map(p => [p.photo_id, { state: p.state as ChecklistPhotoState, path: p.path, url: links.get(p.path) ?? null }]))
    status.value = 'ready'
  }

  /** A new link: the one of the small picture may have ended. */
  async function link(id: string): Promise<string | null> {
    const path = photos.value.get(id)?.path
    if (!path) return null
    const { data } = await supabase.storage.from(CHECKLIST_PHOTO_BUCKET).createSignedUrl(path, LINK_SECONDS)
    return data?.signedUrl ?? null
  }

  const photo = (id: string) => photos.value.get(id) ?? DELETED
  return { status, load, link, photo }
}
