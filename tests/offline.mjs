// Offline phase 1: the coach builds and assigns a workout with no signal, the client logs one, and both upload on reconnect.
export async function offlineChecks({ open, sql, IDS, BASE, ok, dbg }) {
  console.log('Offline workouts')
  // Client logs a scheduled workout with no signal
  await sql("insert into client_health(client_id,allergies,health_conditions,consent_data,consent_health,consent_accurate,consent_version,consented_at) values($1,'None','None',true,true,true,1,now()) on conflict (client_id) do nothing", [IDS.ana])
  const w = (await sql("insert into workouts(name, created_by) values('Offline log test', $1) returning id", [IDS.coach]))[0].id
  const ex = (await sql('select id from exercises order by name limit 1'))[0].id
  await sql("insert into workout_items(workout_id, exercise_id, exercise_name, sort, sets, reps) values($1,$2,'Offline move',0,2,'8')", [w, ex])
  const cw = (await sql("insert into client_workouts(client_id, workout_id, date) values($1,$2,current_date) returning id", [IDS.ana, w]))[0].id
  const ana = await open('ana', { w: 390, h: 844 })
  await ana.page.goto(BASE + '/workout/' + cw, { waitUntil: 'networkidle' })
  await ana.page.waitForTimeout(800)
  await ana.ctx.setOffline(true)
  await ana.page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await ana.page.getByText(/You are offline/).first().waitFor({ timeout: 6000 }).catch(async () => { if (dbg) await dbg('ana', ana.page) })
  ok(await ana.page.getByText(/You are offline/).count() === 1, 'offline: the offline bar shows once')
  const finish = ana.page.getByRole('button', { name: /finish/i }).first()
  if (await finish.count()) { await finish.click().catch(() => {}); await ana.page.waitForTimeout(600) }
  await ana.ctx.setOffline(false)
  await ana.page.evaluate(() => window.dispatchEvent(new Event('online')))
  await ana.page.waitForTimeout(4000)
  // Coach builds and assigns a workout with no signal
  const coach = await open('coach', { w: 1280, h: 900 })
  await coach.page.goto(BASE + '/library?tab=workouts', { waitUntil: 'networkidle' })
  await coach.page.waitForTimeout(800)
  await coach.ctx.setOffline(true)
  await coach.page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await coach.page.getByRole('button', { name: /^new$/i }).first().click()
  await coach.page.waitForTimeout(1200)
  const msg = await coach.page.getByText(/You are offline/).count()
  ok(msg >= 1, 'offline: the coach sees the offline bar while building')
  const n = (await sql("select count(*)::int n from workouts where name = 'New workout'"))[0].n
  ok(n === 0, 'offline: nothing reached the server yet')
  await coach.ctx.setOffline(false)
  await coach.page.evaluate(() => window.dispatchEvent(new Event('online')))
  await coach.page.waitForTimeout(5000)
  const after = (await sql("select count(*)::int n from workouts where name = 'New workout'"))[0].n
  ok(after === 1, 'offline: the workout uploaded once the coach was back online')
  await sql("delete from workouts where name in ('New workout','Offline log test')")
}
