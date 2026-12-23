/**
 * Office was opened while offline: no operator could be read, so no page
 * could load (office#11). Back online, the operators are read again, a few
 * times while that fails; the one chosen then makes the pages load.
 */
export function useOperatorBackOnline() {
  const supabase = useSupabaseClient()
  const op = useOperator()

  async function read() {
    // From the client, as the auth middleware does: without a connection the
    // module's reactive user stays empty.
    const { data } = await supabase.auth.getSession()
    const userId = data.session?.user.id
    if (userId && !op.currentId.value) await op.load(userId)
  }

  onBackOnline((attempt) => {
    if (op.currentId.value) return
    void read().catch(() => {})
    return attempt < 4 ? 5_000 : undefined
  })
}
