import { FunctionsHttpError } from '@supabase/supabase-js'

/** The JSON an Edge Function answered with an error status, or null (no answer, or not JSON). */
export async function functionAnswer(error: unknown): Promise<Record<string, unknown> | null> {
  if (!(error instanceof FunctionsHttpError)) return null
  try {
    return await error.context.json()
  }
  catch {
    return null
  }
}
