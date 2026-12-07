import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth'
import { DAY_NAMES, localDate, longDay, relDay, weekOf, timeAgo } from '../../lib/dates'
import { firstName, greeting } from '../../lib/util'
import { sum } from '../../lib/nutrition'
import { FORMAT_LABEL } from '../../lib/training'
import type { ClientWorkout, FoodLog, Message, Session, Targets, TasterSession, Workout } from '../../types'
import { MacroBar, PageHead, Ring, Tile } from '../../components/ui'
import { CheckinForm, Habits } from '../../components/Daily'
import Icon from '../../components/Icon'
import WeeklyCheckins from '../../components/WeeklyCheckins'
import ClientOnboarding from '../../components/ClientOnboarding'
import SessionBalance from '../../components/SessionBalance'

export default function Home() {
  const { profile } = useAuth()
  const [today] = useState(() => localDate())
  const [cws, setCws] = useState<ClientWorkout[]>([])
  const [workouts, setWorkouts] = useState<Record<string, Workout>>({})
  const [itemCounts, setItemCounts] = useState<Record<string, number>>({})
  const [targets, setTargets] = useState<Targets | null>(null)
  const [logs, setLogs] = useState<FoodLog[]>([])
  const [msg, setMsg] = useState<Message | null>(null)
  const [nextSession, setNextSession] = useState<Session | null>(null)
  const [taster, setTaster] = useState<TasterSession | null>(null)

  useEffect(() => {
    if (!profile) return
    const week = weekOf(today)
    ;(async () => {
      const [cw, t, fl, m, b, ts] = await Promise.all([
        supabase.from('client_workouts').select('*').eq('client_id', profile.id).gte('date', week[0]).order('date').limit(40),
        supabase.from('nutrition_targets').select('*').eq('client_id', profile.id).maybeSingle(),
        supabase.from('food_logs').select('*').eq('client_id', profile.id).eq('date', today),
        supabase.from('messages').select('*').neq('sender_id', profile.id).order('created_at', { ascending: false }).limit(1),
        supabase.from('bookings').select('session_id').eq('client_id', profile.id),
        supabase.from('taster_sessions').select('*').eq('client_id', profile.id).order('assessed_on', { ascending: false }).order('created_at', { ascending: false }).limit(1),
      ])
      const list = (cw.data ?? []) as ClientWorkout[]
      setCws(list); setTargets(t.data as Targets | null); setLogs((fl.data ?? []) as FoodLog[])
      setMsg(((m.data ?? []) as Message[])[0] ?? null)
      setTaster(((ts.data ?? []) as TasterSession[])[0] ?? null)
      const ids = [...new Set(list.map(x => x.workout_id))]
      if (ids.length) {
        const [w, it] = await Promise.all([
          supabase.from('workouts').select('*').in('id', ids),
          supabase.from('workout_items').select('workout_id').in('workout_id', ids),
        ])
        setWorkouts(Object.fromEntries(((w.data ?? []) as Workout[]).map(x => [x.id, x])))
        const counts: Record<string, number> = {}
        for (const r of (it.data ?? []) as { workout_id: string }[]) counts[r.workout_id] = (counts[r.workout_id] ?? 0) + 1
        setItemCounts(counts)
      }
      const sessionIds = ((b.data ?? []) as { session_id: string }[]).map(x => x.session_id)
      if (sessionIds.length) {
        const { data } = await supabase.from('sessions').select('*').in('id', sessionIds).gte('starts_at', new Date().toISOString()).order('starts_at').limit(1)
        setNextSession(((data ?? []) as Session[])[0] ?? null)
      }
    })()
  }, [profile, today])

  const week = weekOf(today)
  const todays = cws.filter(c => c.date === today)
  const todaysToDo = todays.filter(c => c.status !== 'done')
  const upcoming = cws.find(c => c.date > today && c.status === 'scheduled')
  const thisWeek = cws.filter(c => c.date >= week[0] && c.date <= week[6])
  const doneWeek = thisWeek.filter(c => c.status === 'done').length
  // One box for everything finished this week. It starts empty again each Monday because it only reads this week.
  const doneThisWeek = thisWeek.filter(c => c.status === 'done').sort((a, b) => a.date.localeCompare(b.date) || (a.completed_at ?? '').localeCompare(b.completed_at ?? ''))
  const eaten = sum(logs)

  return (
    <>
      <PageHead eyebrow={longDay(today)} title={`${greeting()}, ${firstName(profile?.full_name ?? '')}`} />

      <div className="card coach-card">
        <img src={import.meta.env.BASE_URL + 'brand/coach-card.webp'} alt="Pedro, your coach" width="84" height="112" />
        <div className="grow">
          <span className="eyebrow">Your coach</span>
          <h2 style={{ margin: '2px 0 4px' }}>Pedro</h2>
          <p className="mute" style={{ margin: '0 0 8px' }}>Questions about a session or an exercise? Message me any time.</p>
          <Link to="/chat" className="link">Message Pedro</Link>
        </div>
      </div>

      {taster && <div className="card goal-card">
        <span className="eyebrow">My fitness goal</span><h2>{taster.goal}</h2>
        <div className="row"><span className="badge red">Target {new Date(`${taster.target_date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
        {taster.client_summary && <><hr className="sep" /><p className="mute" style={{ margin: 0 }}>{taster.client_summary}</p></>}
        <Link to="/taster-session" className="link" style={{ display: 'inline-block', marginTop: 12 }}>View my taster session </Link>
      </div>}

      {todaysToDo.length > 0 ? todaysToDo.map(cw => {
        const w = workouts[cw.workout_id]
        return (
          <div key={cw.id} className="card hero">
            <div className="row between" style={{ marginBottom: 6 }}>
              <span className="badge red">Today's workout</span>
              {w && <span className="badge">{FORMAT_LABEL[w.format]}</span>}
            </div>
            <h2 style={{ fontSize: '1.5rem', margin: '6px 0 4px' }}>{w?.name ?? 'Workout'}</h2>
            <p className="mute" style={{ margin: '0 0 14px' }}>
              {itemCounts[cw.workout_id] ?? 0} exercises{w?.duration_min ? ` · about ${w.duration_min} min` : ''}
            </p>
            <Link to={`/workout/${cw.id}?returnTo=%2F`} className="btn block" style={{ minHeight: 50 }}>
              <Icon name="play" size={18} />Start workout
            </Link>
          </div>
        )
      }) : todays.length === 0 && (
        <div className="card hero">
          <span className="badge">Rest day</span>
          <h2 style={{ fontSize: '1.4rem', margin: '10px 0 4px' }}>Recover and refuel</h2>
          <p className="mute" style={{ margin: 0 }}>
            {upcoming ? <>Next up: <b style={{ color: 'var(--ink)' }}>{workouts[upcoming.workout_id]?.name ?? 'Workout'}</b> · {relDay(upcoming.date)}</> : 'No workouts scheduled yet. Your coach will add your programme here.'}
          </p>
        </div>
      )}

      {doneThisWeek.length > 0 && <section className="card" aria-label="Your week">
        <div className="row between" style={{ marginBottom: 6 }}>
          <span className="badge green">Your week</span>
          <span className="mute small">{doneThisWeek.length} workout{doneThisWeek.length === 1 ? '' : 's'} done</span>
        </div>
        {todays.length > 0 && todaysToDo.length === 0 && <p className="mute small" style={{ margin: '0 0 6px' }}>Today's training is done. Well done.</p>}
        <div className="list">
          {doneThisWeek.map(cw => {
            const w = workouts[cw.workout_id]
            return <Link key={cw.id} to={`/workout/${cw.id}?returnTo=%2F`} className="item">
              <span className="avatar" style={{ width: 36, height: 36, background: 'var(--green-soft)', color: 'var(--green)' }}><Icon name="check" size={16} /></span>
              <span className="grow"><span className="title">{w?.name ?? 'Workout'}</span><br /><span className="meta">{DAY_NAMES[(new Date(cw.date + 'T12:00:00').getDay() + 6) % 7]}{w ? ` · ${FORMAT_LABEL[w.format]}` : ''}{cw.rating ? ` · ${'\u2605'.repeat(cw.rating)}` : ''}</span></span>
              <Icon name="chev" />
            </Link>
          })}
        </div>
      </section>}

      <div className="grid g3" style={{ marginBottom: 12 }}>
        <Tile label="This week" value={`${doneWeek}/${thisWeek.length}`} foot="workouts done" />
        {profile && <SessionBalance clientId={profile.id} />}
        <Tile label="Calories" value={Math.round(eaten.kcal)} unit={targets?.kcal ? ` / ${targets.kcal}` : ' kcal'} foot="eaten today" />
      </div>

      <Link to="/nutrition" className="card click" style={{ display: 'flex', gap: 18, alignItems: 'center', color: 'var(--ink)' }}>
        <Ring value={eaten.kcal} max={targets?.kcal ?? 0} size={112} label={Math.round(eaten.kcal)} sub={targets?.kcal ? `of ${targets.kcal} kcal` : 'kcal'} />
        <div className="grow stack" style={{ gap: 12 }}>
          <MacroBar label="Protein" value={eaten.protein} target={targets?.protein ?? null} color="var(--protein)" />
          <MacroBar label="Carbs" value={eaten.carbs} target={targets?.carbs ?? null} color="var(--carbs)" />
          <MacroBar label="Fat" value={eaten.fat} target={targets?.fat ?? null} color="var(--fat)" />
        </div>
      </Link>

      {msg && (
        <Link to="/chat" className="card click" style={{ display: 'flex', gap: 12, alignItems: 'center', color: 'var(--ink)' }}>
          <span className="avatar" style={{ width: 40, height: 40, fontSize: 15 }}><Icon name="chat" size={18} /></span>
          <span className="grow">
            <span className="row between nowrap" style={{ marginBottom: 2 }}><b>Coach</b><span className="mute small">{timeAgo(msg.created_at)}</span></span>
            <span className="mute truncate" style={{ display: 'block' }}>{msg.body}</span>
          </span>
          {!msg.read_at && <span className="dot">1</span>}
        </Link>
      )}

      {nextSession && (
        <div className="card" style={{ display: 'flex', gap: 12, alignItems: 'center', color: 'var(--ink)' }}>
          <span className="avatar" style={{ width: 40, height: 40 }}><Icon name="calendar" size={18} /></span>
          <span className="grow"><b>{nextSession.title}</b><br /><span className="mute small">{new Date(nextSession.starts_at).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></span>
        </div>
      )}

      <Habits today={today} />
      <CheckinForm today={today} />
      {profile && <WeeklyCheckins clientId={profile.id} />}
      {profile && <ClientOnboarding key={profile.id} clientId={profile.id} />}
    </>
  )
}

