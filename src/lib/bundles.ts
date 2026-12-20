import { supabase } from './supabase'
import { addDays, localDate } from './dates'
import type { ClientWorkout, OneRepMax, Profile, Workout, WorkoutItem, WorkoutLog } from '../types'

/** Everything the workout builder needs for one workout. The same requests are made to get ready for offline use. */
export async function fetchBuilder(id: string) {
  const [a, b] = await Promise.all([
    supabase.from('workouts').select('*').eq('id', id).maybeSingle(),
    supabase.from('workout_items').select('*').eq('workout_id', id).order('sort'),
  ])
  const items = (b.data ?? []) as WorkoutItem[]
  const ids = [...new Set(items.map(r => r.exercise_id).filter(Boolean))] as string[]
  const cats = new Map<string, string>()
  if (ids.length) for (const e of (await supabase.from('exercises').select('id, category').in('id', ids)).data ?? []) cats.set(e.id as string, e.category as string)
  return { workout: a.data as Workout | null, items, cats }
}

/** Everything the workout player needs for one scheduled workout. */
export async function fetchPlayer(id: string) {
  const { data: c } = await supabase.from('client_workouts').select('*').eq('id', id).maybeSingle()
  const row = c as ClientWorkout | null
  if (!row) return null
  const [wk, it, mx, pv] = await Promise.all([
    supabase.from('workouts').select('*').eq('id', row.workout_id).maybeSingle(),
    supabase.from('workout_items').select('*').eq('workout_id', row.workout_id).order('sort'),
    supabase.from('one_rep_maxes').select('*').eq('client_id', row.client_id).order('date', { ascending: false }).order('created_at', { ascending: false }),
    supabase.from('client_workouts').select('log').eq('client_id', row.client_id).eq('workout_id', row.workout_id).eq('status', 'done').neq('id', row.id).order('date', { ascending: false }).limit(1),
  ])
  const list = (it.data ?? []) as WorkoutItem[]
  const exIds = [...new Set(list.map(i => i.exercise_id).filter(Boolean))] as string[]
  const cats = new Map<string, string>()
  if (exIds.length) for (const e of (await supabase.from('exercises').select('id, category').in('id', exIds)).data ?? []) cats.set(e.id as string, e.category as string)
  return {
    row, workout: wk.data as Workout | null, list, maxes: (mx.data ?? []) as OneRepMax[],
    prev: ((pv.data ?? []) as { log: WorkoutLog }[])[0]?.log ?? null, cats,
  }
}

/** The client's own plan list, as the Train screen asks for it. */
export async function fetchPlan(clientId: string) {
  const { data } = await supabase.from('client_workouts').select('*').eq('client_id', clientId).order('date')
  const list = (data ?? []) as ClientWorkout[]
  const ids = [...new Set(list.map(c => c.workout_id))]
  if (ids.length) await supabase.from('workouts').select('*').in('id', ids)
  return list
}

/**
 * While there is a connection, save what a phone will need with none: the coach's exercise library, client list and
 * workouts, and the client's coming workouts. Each piece is the same request the screens make, so it is found offline.
 */
export async function warmOfflineData(profile: Profile) {
  if (!navigator.onLine) return
  const key = 'ptpn:warmed:' + profile.id
  try { if (Date.now() - Number(localStorage.getItem(key) ?? 0) < 20 * 60 * 1000) return; localStorage.setItem(key, String(Date.now())) } catch { /* still works without the throttle */ }
  try {
    if (profile.role === 'coach') {
      await supabase.from('exercises').select('*').order('name')
      await supabase.from('profiles').select('*').eq('role', 'client').order('full_name')
      const { data } = await supabase.from('workouts').select('*').order('name')
      await supabase.from('workout_items').select('workout_id')
      for (const w of ((data ?? []) as Workout[]).slice(0, 25)) await fetchBuilder(w.id)
    } else {
      const today = localDate()
      const list = await fetchPlan(profile.id)
      const soon = list.filter(c => c.status === 'scheduled' && c.date >= addDays(today, -1) && c.date <= addDays(today, 14)).slice(0, 15)
      for (const c of soon) await fetchPlayer(c.id)
    }
  } catch { /* getting ready is best effort */ }
}
