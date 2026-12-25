// Run by `pnpm db:types` after `supabase gen types`: corrects what the
// generator cannot see in the schema. Each fix must apply exactly once, so a
// schema or generator change that moves the text fails here instead of
// silently dropping the fix.
//
// - Insert: route.slug, stop.slug and print_sheet.code are NOT NULL without a
//   default, but a BEFORE INSERT trigger fills them, so Office leaves them
//   out. The same goes for gtfs_publication.feed_code, which staff cannot set.
// - Functions: set_staff_display_name takes and returns null (clears the
//   name), and list_staff returns null for people without a name, an email
//   or a sign-in yet. The same for API keys (server#451): no end, no maker,
//   never used. The generator types plain SQL function values as non-null.
import { readFileSync, writeFileSync } from 'node:fs'

const file = process.argv[2] ?? 'app/types/database.types.ts'
let text = readFileSync(file, 'utf8')

/** Replace `from` with `to` once, inside the block that starts at `anchor`. */
function fix(anchor, from, to) {
  const start = text.indexOf(anchor)
  if (start < 0 || text.indexOf(anchor, start + 1) >= 0) throw new Error(`db-types-fixups: anchor not found once: ${anchor}`)
  // The block ends at the next table or function.
  const next = text.slice(start + anchor.length).search(/\n\s*(?:\},)?"[a-z_]+": ?\{|\n"[a-z_]+":\n/)
  const end = next < 0 ? text.length : start + anchor.length + next
  const block = text.slice(start, end)
  const count = block.split(from).length - 1
  if (count !== 1) throw new Error(`db-types-fixups: expected one "${from}" after ${anchor}, found ${count}`)
  text = text.slice(0, start) + block.replace(from, to) + text.slice(end)
}

fix('"route": {', '"slug": string,"sort_order"?', '"slug"?: string,"sort_order"?')
fix('"stop": {', '"slug": string,"updated_at"?', '"slug"?: string,"updated_at"?')
fix('"print_sheet": {', 'Insert: {\n                    "code": string,', 'Insert: {\n                    "code"?: string,')
fix('"gtfs_publication": {', '"feed_code": string,"licence"?', '"feed_code"?: string,"licence"?')
fix('"set_staff_display_name":', '"p_display_name": string,', '"p_display_name": string | null,')
fix('"set_staff_display_name":', 'Returns: string\n', 'Returns: string | null\n')
fix('"list_staff":', '"display_name": string,', '"display_name": string | null,')
fix('"list_staff":', '"email": string,', '"email": string | null,')
fix('"list_staff":', '"signed_in": boolean,', '"signed_in": boolean | null,')
for (const column of ['created_by', 'created_by_name', 'ended_at', 'expires_at', 'last_used_on', 'replaced_by']) {
  fix('"list_api_keys":', `"${column}": string,`, `"${column}": string | null,`)
}
for (const column of ['by_name', 'by_user_id']) fix('"api_key_log":', `"${column}": string,`, `"${column}": string | null,`)
fix('"api_key_log":', '"changes": (string)[],', '"changes": (string)[] | null,')
fix('"api_key_log":', '"notice_id": string\n', '"notice_id": string | null\n')
fix('"update_api_key":', '"p_expires_at": string,', '"p_expires_at": string | null,')
// save_checklist takes null for a new checklist.
fix('"save_checklist":', '"p_updated_at": string,', '"p_updated_at": string | null,')

writeFileSync(file, text)
