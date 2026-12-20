import { createClient } from '@supabase/supabase-js'
import { configureSync, createOfflineFetch } from './offline'

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()

// Empty or malformed values (e.g. unset GitHub variables) must show the setup
// message instead of crashing createClient on load.
function validUrl(value: string | undefined) {
  try { return Boolean(value && /^https?:$/.test(new URL(value).protocol)) } catch { return false }
}

export const configured = validUrl(url) && Boolean(key)
const restBase = configured ? url!.replace(/\/+$/, '') + '/rest/v1' : ''
// The offline layer saves what the app reads and queues workout changes made with no signal (see offline.ts).
export const supabase = createClient(configured ? url! : 'http://localhost', configured ? key! : 'missing', configured ? { global: { fetch: createOfflineFetch(restBase) } } : undefined)
if (configured) {
  configureSync({
    restBase, anonKey: key!,
    session: async () => { const { data } = await supabase.auth.getSession(); return data.session ? { token: data.session.access_token, uid: data.session.user.id } : null },
  })
}
