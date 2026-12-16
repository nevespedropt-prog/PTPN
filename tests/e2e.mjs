import { chromium } from 'playwright'
import { createDb, startServer, IDS } from './shim.mjs'
import fs from 'node:fs'
import { weeklyBrowserChecks } from './weekly-checkins.mjs'
import { quickMealBrowserChecks } from './quick-meals.mjs'
import { videoBrowserChecks } from './exercise-feedback.mjs'
import { bugReviewChecks } from './bug-review.mjs'
import { onboardingBrowserChecks } from './onboarding.mjs'
import { monthlyBrowserChecks } from './monthly.mjs'
import { alternativeBrowserChecks } from './alternatives.mjs'
import { workoutFormatChecks } from './workout-formats.mjs'
import { exerciseBoxChecks } from './exercise-boxes.mjs'
import { coachTrainingChecks, tabMemoryChecks } from './coach-training.mjs'
import { dashboardBrowserChecks } from './dashboard.mjs'
import { notificationBrowserChecks } from './notifications.mjs'
import { tasterSessionChecks } from './taster-session.mjs'
import { sessionBalanceChecks } from './session-balance.mjs'
import { sessionAssignChecks } from './session-assign.mjs'
import { clientSessionBrowserChecks } from './client-sessions.mjs'
import { trainingEditChecks } from './training-edit.mjs'
import { coachEditLogsBrowserChecks } from './coach-edit-logs.mjs'
import { coachEditHabitsBrowserChecks } from './coach-edit-habits.mjs'
import { coachEditProgressBrowserChecks } from './coach-edit-progress.mjs'
import { challengeIdeasBrowserChecks } from './challenge-ideas.mjs'
import { scrollLockChecks } from './scroll-lock.mjs'
import { chipScrollChecks } from './chip-scroll.mjs'
import { passwordEyeChecks } from './password-eye.mjs'
import { coachPhotoChecks } from './coach-photo.mjs'
import { setLineChecks } from './set-lines.mjs'
import { homeWeekChecks } from './home-week.mjs'
import { workoutHistoryChecks } from './workout-history.mjs'
import { trainWeekChecks } from './train-week.mjs'
import { workoutDateChecks } from './workout-date.mjs'
import { videoThumbChecks } from './video-thumbs.mjs'

const OUT = new URL('./.out', import.meta.url).pathname
const SHOTS = OUT + '/shots'
fs.mkdirSync(SHOTS, { recursive: true })
const PORT = 4180, BASE = `http://localhost:${PORT}`
const REF = 'localhost' // supabase-js storage key: sb-<hostname first label>-auth-token

const db = await createDb()
const { server } = await startServer(db, { port: PORT, dist: OUT + '/e2e-dist' })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })

let pass = 0, fail = 0
const problems = []
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log('  FAIL', label); problems.push(label) } }
const sql = async (q, p = []) => (await db.query(q, p)).rows

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
function sessionFor(id, email) {
  const exp = Math.floor(Date.now() / 1000) + 86400
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp })}.sig`
  return { access_token: jwt, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'r', user: { id, aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } }
}

async function open(who, { w = 390, h = 844 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
  const s = sessionFor(IDS[who], who + '@x.com')
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(s)])
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort())
  await ctx.route(/images\.pexels\.com/, r => r.fulfill({ contentType: 'image/gif', body: Buffer.from('R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs=', 'base64') }))
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error' && !/WebSocket|realtime|favicon|ERR_FAILED|Failed to load resource.*(404|406)/i.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)) })
  page.on('dialog', d => d.accept())
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  return { ctx, page, errors }
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })
const clean = (label, errors) => { ok(errors.length === 0, `${label}: no runtime errors${errors.length ? ' -> ' + errors.slice(0, 3).join(' | ') : ''}`); errors.length = 0 }
const tab = (page, name) => page.locator('nav a', { hasText: new RegExp('^\\s*' + name, 'i') }).first().click().then(() => page.waitForLoadState('networkidle'))
const today = new Date().toLocaleDateString('en-CA')
const addDaysISO = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA') }

await workoutFormatChecks({ open, sql, IDS, BASE, shot, clean, ok })
await exerciseBoxChecks({ open, sql, IDS, BASE, shot, clean, ok })
await coachTrainingChecks({ open, sql, IDS, BASE, shot, clean, ok })
await tabMemoryChecks({ open, sql, IDS, BASE, ok, clean })
await dashboardBrowserChecks({ open, sql, IDS, shot, clean, ok })
await notificationBrowserChecks({ open, sql, IDS, BASE, shot, clean, ok })
await tasterSessionChecks({ open, sql, IDS, BASE, shot, clean, ok })
await sessionBalanceChecks({ open, sql, IDS, BASE, clean, ok })
await sessionAssignChecks({ open, sql, IDS, BASE, shot, clean, ok })
await clientSessionBrowserChecks({ open, sql, IDS, BASE, shot, clean, ok })
await trainingEditChecks({ open, sql, IDS, BASE, shot, clean, ok })
await coachEditLogsBrowserChecks({ open, sql, IDS, BASE, shot, clean, ok })
await coachEditHabitsBrowserChecks({ open, sql, IDS, BASE, shot, clean, ok })
await coachEditProgressBrowserChecks({ open, sql, IDS, BASE, shot, clean, ok })
await challengeIdeasBrowserChecks({ open, sql, IDS, BASE, shot, ok })
await scrollLockChecks({ open, BASE, ok })
await chipScrollChecks({ open, BASE, shot, ok })
await passwordEyeChecks({ open, BASE, shot, ok })
await coachPhotoChecks({ open, sql, IDS, BASE, shot, ok })
await setLineChecks({ open, sql, IDS, BASE, shot, clean, ok })
await homeWeekChecks({ open, sql, IDS, BASE, shot, clean, ok })
await workoutHistoryChecks({ open, sql, IDS, BASE, shot, clean, ok })
await trainWeekChecks({ open, sql, IDS, BASE, shot, clean, ok })
await workoutDateChecks({ open, sql, IDS, BASE, shot, clean, ok })
await videoThumbChecks({ open, sql, IDS, BASE, shot, clean, ok })
await alternativeBrowserChecks({ open, sql, IDS, BASE, shot, clean, ok })
await monthlyBrowserChecks({ open, sql, IDS, BASE, shot, clean, ok })
await onboardingBrowserChecks({ open, sql, IDS, BASE, shot, clean, ok })
await videoBrowserChecks({ open, sql, IDS, BASE, shot, clean, ok })

// ================= COACH (desktop) =================
console.log('Coach flows')
{
  const { ctx, page, errors } = await open('coach', { w: 1280, h: 860 })
  await page.getByText('Dashboard').first().waitFor()
  await page.waitForTimeout(500)
  ok(await page.getByText(/Good (morning|afternoon|evening), Pedro/).count() === 1, 'dashboard greets the coach')
  const brandHref = await page.locator('.nav-head .brand-lockup image').getAttribute('href')
  ok(brandHref?.endsWith('brand/ptpn-gold-approved.webp'), 'desktop uses approved gold logo artwork')
  const brandResponse = await fetch(BASE + '/brand/ptpn-gold-approved.webp')
  ok(brandResponse.ok && brandResponse.headers.get('content-type') === 'image/webp', 'approved brand artwork is served locally')
  ok((await brandResponse.arrayBuffer()).byteLength > 1000, 'brand artwork contains image bytes')
  await shot(page, 'coach-dashboard'); clean('dashboard', errors)

  // clients list + add client through the edge function emulation
  await tab(page, 'Clients')
  ok(await page.getByText('Ana Silva').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'clients list shows Ana')
  await page.getByRole('button', { name: /Add client/ }).first().click()
  await page.getByPlaceholder('Full name').fill('Cara Test')
  await page.getByPlaceholder('Email').fill('cara@x.com')
  await page.getByPlaceholder(/Temporary password/).fill('secret1')
  await page.locator('.sheet button', { hasText: 'Add client' }).click()
  await page.getByText('Client added').waitFor()
  ok((await sql(`select role from public.profiles p join auth.users u on u.id = p.id where u.email = 'cara@x.com'`))[0]?.role === 'client', 'add client creates a client profile')
  await page.getByRole('button', { name: 'Done' }).click()
  await shot(page, 'coach-clients'); clean('clients', errors)

  // Delete a client added by mistake: needs the typed name, then removes the login and profile.
  await page.getByText('Cara Test').first().click()
  await page.getByRole('heading', { name: 'Cara Test' }).waitFor()
  await page.getByRole('button', { name: 'Delete client', exact: true }).click()
  const delBtn = page.getByRole('button', { name: 'Delete permanently', exact: true })
  ok(await delBtn.isDisabled(), 'delete client stays disabled until the name is typed')
  await page.getByPlaceholder('Cara Test').fill('Someone Else')
  ok(await delBtn.isDisabled(), 'delete client stays disabled for a wrong name')
  await page.getByPlaceholder('Cara Test').fill('cara test')
  await delBtn.click()
  await page.waitForURL(/\/clients$/)
  ok((await sql(`select count(*)::int n from auth.users where email = 'cara@x.com'`))[0].n === 0, 'delete client removes the login')
  ok((await sql(`select count(*)::int n from public.profiles where full_name = 'Cara Test'`))[0].n === 0, 'delete client removes the profile')
  await page.getByText('Cara Test').first().waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  ok(await page.getByText('Cara Test').count() === 0, 'deleted client is gone from the clients list')

  // Archive and restore a client, including persistence and mobile layout.
  await page.setViewportSize({ width: 390, height: 844 })
  ok(await page.locator('header.top .brand-lockup').isVisible(), 'phone header shows gold brand lockup')
  const activeClients = page.getByRole('region', { name: 'Active clients', exact: true })
  const archivedClients = page.getByRole('region', { name: 'Archived clients', exact: true })
  await activeClients.getByText('Ana Silva', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Archive Ana Silva', exact: true }).click()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  ok(await activeClients.getByText('Ana Silva', { exact: true }).count() === 1, 'cancelling archive keeps client active')
  await page.getByRole('button', { name: 'Archive Ana Silva', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm archive', exact: true }).click()
  await archivedClients.getByText('Ana Silva', { exact: true }).waitFor()
  ok(await activeClients.getByText('Ana Silva', { exact: true }).count() === 0, 'archived client leaves active list')
  ok((await sql(`select count(*)::int n from client_archives where client_id = '${IDS.ana}'`))[0].n === 1, 'archive saved in database')
  const activeBox = await activeClients.boundingBox(), archiveBox = await archivedClients.boundingBox()
  ok(!!activeBox && !!archiveBox && archiveBox.y > activeBox.y, 'archive displayed below active clients')
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'client archive fits phone width')
  await shot(page, 'coach-client-archive-phone')
  await page.reload({ waitUntil: 'networkidle' })
  await archivedClients.getByText('Ana Silva', { exact: true }).waitFor()
  ok(await archivedClients.getByText('Ana Silva', { exact: true }).count() === 1, 'archive survives reload')
  await page.getByPlaceholder('Search clients').fill('ana')
  await archivedClients.getByText('Ana Silva', { exact: true }).waitFor()
  ok(await activeClients.getByText('Bo Jones', { exact: true }).count() === 0, 'search filters both sections')
  await page.getByPlaceholder('Search clients').fill('')
  await page.getByRole('button', { name: 'Restore Ana Silva', exact: true }).click()
  await activeClients.getByText('Ana Silva', { exact: true }).waitFor()
  ok((await sql(`select count(*)::int n from client_archives where client_id = '${IDS.ana}'`))[0].n === 0, 'restore removes only archive marker')
  await page.reload({ waitUntil: 'networkidle' })
  await activeClients.getByText('Ana Silva', { exact: true }).waitFor()
  ok(await archivedClients.getByText('Ana Silva', { exact: true }).count() === 0, 'restored client stays active after reload')
  clean('archive and restore', errors)
  await page.setViewportSize({ width: 1280, height: 860 })

  // open Ana
  await page.getByText('Ana Silva').first().click()
  await page.getByRole('tab', { name: 'Training' }).click()

  // assign a programme
  await page.getByRole('button', { name: /Assign programme/ }).click()
  await page.locator('.sheet .item', { hasText: 'Beginner full body' }).click()
  await page.locator('.sheet button', { hasText: 'Assign programme' }).click()
  await page.getByText(/Scheduled \d+ workouts/).waitFor()
  const n = (await sql(`select count(*)::int n from client_workouts where client_id = '${IDS.ana}'`))[0].n
  ok(n > 0 && n <= 12, `programme expands into dated sessions (${n})`)
  await page.waitForTimeout(1300)

  // assign a single workout for TODAY so the client has something to do
  await page.getByRole('button', { name: /Assign workout/ }).click()
  await page.locator('.sheet .item', { hasText: 'Push' }).first().click()
  await page.locator('.sheet button', { hasText: 'Schedule' }).click()
  await page.getByText(/Scheduled 1 session/).waitFor()
  ok((await sql(`select count(*)::int n from client_workouts cw join workouts w on w.id = cw.workout_id where cw.client_id = '${IDS.ana}' and w.name = 'Push' and cw.date = '${today}'`))[0].n === 1, 'single workout scheduled for today')
  await page.waitForTimeout(1100)
  await shot(page, 'coach-client-training'); clean('client training tab', errors)

  // custom workout built just for this client, then assigned
  await page.getByRole('button', { name: /Custom workout/ }).click()
  await page.getByText('Add exercise').first().waitFor()
  ok(page.url().includes('assignTo='), 'custom workout opens the builder for this client')
  await page.getByRole('button', { name: /Add exercise/ }).click()
  await page.locator('.sheet .item').first().click()
  await page.getByRole('button', { name: /Save and assign to Ana/ }).click()
  await page.locator('.sheet input[type=date]').fill(addDaysISO(today, 6))
  await page.locator('.sheet button', { hasText: 'Schedule' }).click()
  await page.getByText(/Scheduled 1 session/).waitFor()
  await page.getByText('Upcoming').first().waitFor()
  ok((await sql(`select count(*)::int n from client_workouts cw join workouts w on w.id = cw.workout_id where cw.client_id = '${IDS.ana}' and w.name = 'Ana''s workout' and cw.date = '${addDaysISO(today, 6)}'`))[0].n === 1, 'custom workout saved and scheduled for the client')
  ok((await sql(`select count(*)::int n from workout_items wi join workouts w on w.id = wi.workout_id where w.name = 'Ana''s workout'`))[0].n === 1, 'custom workout has its exercise')
  await page.waitForTimeout(1100)

  // nutrition: targets, suggest split, generate week
  await page.getByRole('tab', { name: 'Nutrition' }).click()
  await page.getByLabel('Calories').fill('2200')
  await page.getByRole('button', { name: /Suggest split/ }).click()
  await page.getByRole('button', { name: 'Save targets' }).click()
  await page.getByText('Targets saved').waitFor()
  const t = (await sql(`select * from nutrition_targets where client_id = '${IDS.ana}'`))[0]
  ok(t && t.kcal === 2200 && t.protein === 150 && t.fat === 60, `targets saved with suggested split (${t?.protein}/${t?.carbs}/${t?.fat})`)
  await page.getByRole('button', { name: /Generate week/ }).click()
  await page.getByText(/Generated a 7-day plan/).waitFor()
  const items = await sql(`select mpi.day, mpi.meal_type, mpi.servings, r.kcal from meal_plan_items mpi join recipes r on r.id = mpi.recipe_id where client_id = '${IDS.ana}'`)
  ok(items.length === 28, `generated plan has 28 meals (${items.length})`)
  const perDay = [1, 2, 3, 4, 5, 6, 7].map(d => items.filter(i => i.day === d).reduce((a, i) => a + i.kcal * Number(i.servings), 0))
  ok(perDay.every(k => k > 1700 && k < 2800), `daily kcal near the 2200 target: ${perDay.map(Math.round).join(', ')}`)
  await shot(page, 'coach-nutrition'); clean('coach nutrition', errors)

  // habits + metric via existing components
  await page.getByRole('tab', { name: 'Habits' }).click()
  await page.getByPlaceholder(/New habit/).fill('Drink 3L water')
  await page.getByRole('button', { name: 'Add habit' }).click()
  await page.getByText('Drink 3L water').first().waitFor()
  ok((await sql(`select count(*)::int n from habits where client_id = '${IDS.ana}'`))[0].n === 1, 'habit added for client')
  await page.getByRole('tab', { name: 'Progress' }).click()
  await page.getByRole('tab', { name: 'Strength' }).click()
  await page.getByPlaceholder(/New metric/).fill('Vertical jump')
  await page.getByPlaceholder(/Unit/).fill('cm')
  await page.getByRole('button', { name: 'Add metric' }).click()
  await page.getByText('Vertical jump').first().waitFor()
  ok((await sql(`select count(*)::int n from metrics where client_id = '${IDS.ana}'`))[0].n === 1, 'metric added for client')
  clean('habits and metrics', errors)

  // library: build a workout
  await tab(page, 'Library')
  await page.getByRole('button', { name: /New/ }).first().click()
  await page.getByLabel('Name').first().fill('Coach leg day')
  await page.getByRole('button', { name: /Add exercise/ }).click()
  await page.getByPlaceholder(/Search 100/).fill('squat')
  await page.locator('.sheet .item', { hasText: 'Back squat' }).click()
  await page.getByRole('button', { name: /Add exercise/ }).click()
  await page.getByPlaceholder(/Search 100/).fill('Leg press')
  ok(await page.locator('.sheet').getByRole('link', { name: 'Watch Leg press on YouTube', exact: true }).count() === 1, 'exercise picker: each exercise has a YouTube play button')
  await page.locator('.sheet .exrow').filter({ has: page.getByText('Leg press', { exact: true }) }).locator('.item').click()
  await page.getByRole('button', { name: /Add exercise/ }).click()
  await page.getByPlaceholder(/Search 100/).fill('Treadmill run')
  await page.locator('.sheet .item', { hasText: 'Treadmill run' }).click()
  // Compact strength controls retain Weight without Effort or Group.
  ok(await page.getByText('%1RM').count() === 0 && await page.getByText('Load', { exact: true }).count() === 0, 'builder no longer shows %1RM or Load')
  ok(await page.getByText('Weight', { exact: true }).count() === 2 && await page.getByText('Effort', { exact: true }).count() === 0 && await page.getByLabel('Group', { exact: true }).count() === 0, 'builder shows Weight without Effort or Group')
  await page.getByPlaceholder('kg, or 75%').nth(0).fill('80')
  await page.getByPlaceholder('kg, or 75%').nth(1).fill('75%')
  // cardio exercise gets time, distance and speed instead of sets, reps and weight
  ok(await page.getByText('Distance (km)').count() === 1 && await page.getByText('Speed (km/h)').count() === 1, 'cardio exercise shows time, distance and speed fields')
  await page.getByPlaceholder('20:00 or 1:00').fill('20:00')
  await page.getByLabel('Distance (km)').fill('5')
  await page.getByRole('button', { name: 'Save workout' }).click()
  await page.getByText('Saved').first().waitFor()
  const wk = (await sql(`select w.id, count(i.id)::int n from workouts w join workout_items i on i.workout_id = w.id where w.name = 'Coach leg day' group by w.id`))[0]
  ok(wk?.n === 3, 'workout builder saved three exercises')
  const its = await sql(`select exercise_name, weight, percent_1rm, load, cardio_time, cardio_distance_km from workout_items where workout_id = '${wk.id}' order by sort`)
  ok(its[0].weight === '80' && its[0].percent_1rm === null && its[0].load === '', 'weight in kg saved without effort')
  ok(its[1].weight === '75%' && Number(its[1].percent_1rm) === 75, 'weight as a percent of max saved (still drives the working load)')
  ok(its[2].cardio_time === '20:00' && Number(its[2].cardio_distance_km) === 5, 'cardio time and distance saved')
  await shot(page, 'coach-workout-builder'); clean('workout builder', errors)

  // programme builder
  await tab(page, 'Library')
  await page.getByRole('tab', { name: 'Programmes' }).click()
  await page.getByRole('button', { name: /New/ }).first().click()
  await page.getByRole('button', { name: /Add/ }).first().click()
  await page.locator('.sheet .item', { hasText: 'Coach leg day' }).click()
  await page.waitForTimeout(400)
  ok((await sql(`select count(*)::int n from program_days pd join programs p on p.id = pd.program_id where p.name = 'New programme'`))[0].n === 1, 'programme builder added a day')
  await shot(page, 'coach-program-builder'); clean('program builder', errors)

  // community + resources + recipes
  await page.goto(BASE + '/community', { waitUntil: 'networkidle' })
  await page.getByPlaceholder(/Share an update/).fill('Welcome to PTPN, everyone!')
  await page.getByRole('button', { name: 'Post' }).click()
  await page.getByText('Welcome to PTPN, everyone!').waitFor()
  await page.getByRole('tab', { name: 'Challenges' }).click()
  await page.getByRole('button', { name: /New challenge/ }).click()
  await page.getByPlaceholder(/Name, e.g./).fill('October steps')
  await page.getByPlaceholder('steps, km, reps').fill('steps')
  await page.locator('.sheet button', { hasText: 'Create challenge' }).click()
  await page.getByText('October steps').first().waitFor()
  ok((await sql(`select count(*)::int n from challenges`))[0].n === 1, 'challenge created')
  await shot(page, 'coach-community'); clean('community', errors)
  await page.goto(BASE + '/resources', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Add/ }).first().click()
  await page.getByPlaceholder('Title').fill('Protein guide')
  await page.getByPlaceholder(/Link/).fill('example.com/protein')
  await page.locator('.sheet button', { hasText: 'Save' }).click()
  await page.getByText('Protein guide').waitFor()
  ok((await sql(`select url from resources`))[0]?.url === 'https://example.com/protein', 'resource saved with https prefix')
  await page.getByRole('button', { name: /Add/ }).first().click()
  await page.getByPlaceholder('Title').fill('Hip mobility reel')
  await page.getByPlaceholder(/Link/).fill('https://www.instagram.com/reel/ABC123xyz/?igsh=1')
  await page.locator('.sheet button', { hasText: 'Save' }).click()
  await page.getByText('Hip mobility reel').waitFor()
  ok(await page.locator('iframe.video-frame').count() === 0, 'instagram embed not loaded until tapped')
  await page.locator('.video-tile').first().click()
  ok((await page.locator('iframe.video-frame').getAttribute('src')) === 'https://www.instagram.com/reel/ABC123xyz/embed/', 'instagram reel embeds on tap')
  await sql(`delete from resources where title = 'Hip mobility reel'`)
  await page.goto(BASE + '/recipes', { waitUntil: 'networkidle' })
  ok(await page.locator('.recipe-card').count() === 105, 'coach sees all 105 recipes')
  await shot(page, 'coach-recipes'); clean('resources and recipes', errors)

  // exercise library includes the MyGym list
  await page.goto(BASE + '/library', { waitUntil: 'networkidle' })
  await page.getByRole('tab', { name: 'Exercises' }).click()
  await page.getByPlaceholder(/Search 677 exercises/).fill('turkish')
  await page.getByText('Turkish get-up').first().waitFor()
  ok(await page.getByText('Turkish get-up').count() === 1, 'library has the MyGym exercises (677 in total)')
  const demo = page.getByRole('link', { name: 'Watch Turkish get-up on YouTube', exact: true })
  ok(await demo.count() === 1 && (await demo.getAttribute('href')).startsWith('https://www.youtube.com/results?search_query=Turkish%20get-up') && await demo.getAttribute('target') === '_blank', 'library: every exercise row has a play button that opens it on YouTube')
  await page.getByPlaceholder(/Search 677 exercises/).fill('bicep')
  await page.getByText('Barbell bicep curl').first().waitFor()
  ok(await page.locator('.exrow').count() >= 25 && await page.getByText('Hammer bicep curl', { exact: true }).count() === 1 && await page.getByText('Lying leg curl', { exact: true }).count() === 0, 'library: typing a muscle lists every exercise for it')
  await page.getByPlaceholder(/Search 677 exercises/).fill('calf')
  await page.getByText('Standing calf raise').first().waitFor()
  ok(await page.locator('.exrow').count() >= 15, 'library: everyday muscle words (calf) work too')
  // curls: grouped by the muscle they train, the main muscle shown on every row
  await page.getByPlaceholder(/Search 677 exercises/).fill('curl')
  await page.getByText('Lying hamstring curl machine').first().waitFor()
  const curlHeads = await page.locator('.ex-group span:first-child').allTextContents()
  ok(curlHeads[0] === 'Biceps' && curlHeads.includes('Hamstrings') && curlHeads.includes('Forearms'), 'library: typing curl groups biceps, hamstring and forearm curls separately')
  ok(await page.locator('.exrow', { hasText: 'Lying hamstring curl machine' }).locator('.badge.gold', { hasText: 'Hamstrings' }).count() === 1, 'library: every row shows its main muscle in gold')
  await page.getByPlaceholder(/Search 677 exercises/).fill('leg curl')
  ok(await page.getByText('Seated hamstring curl machine').count() === 1 && await page.getByText('Barbell bicep curl').count() === 0, 'library: "leg curl" finds the hamstring curl machines only')
  await page.getByPlaceholder(/Search 677 exercises/).fill('pec dek')
  await page.getByText(/Did you mean/).waitFor()
  ok(await page.getByRole('button', { name: /Pec deck/ }).count() === 1, 'library: a typo suggests the standard machine (Pec deck)')
  await page.getByPlaceholder(/Search 677 exercises/).fill('')
  // browse by equipment first, then pick an exercise from the list
  await page.locator('.eq-tile').first().waitFor()
  const tiles = await page.locator('.eq-grid').first().locator('.name').allTextContents()
  ok(tiles.slice(0, 6).join('|') === 'No equipment|Dumbbells|Resistance bands|TRX|Machines|Barbells', 'library: the first row of tiles is equipment (none, dumbbells, bands, TRX, machines, barbells)')
  await page.locator('.eq-tile', { hasText: 'Machines' }).first().click()
  await page.getByText('Pec deck', { exact: true }).waitFor()
  ok(await page.locator('.exrow').count() >= 100 && await page.getByText('Seated row machine').count() === 1, 'library: the Machines tile lists machines, cables and Smith')
  await page.getByRole('button', { name: 'Gym machines' }).click()
  await page.getByText('Cable fly', { exact: true }).waitFor({ state: 'detached' })
  ok(await page.getByText('Cable fly', { exact: true }).count() === 0 && await page.getByText('Pec deck', { exact: true }).count() === 1, 'library: Gym machines narrows Machines to standard machines')
  await page.locator('.chips[aria-label="Muscle group"]').getByRole('button', { name: /^Back \d+$/ }).click()
  await page.getByText('Seated row machine').first().waitFor()
  await page.getByText('Leg press', { exact: true }).waitFor({ state: 'detached' })
  ok(await page.locator('.exrow').count() >= 7 && await page.getByText('Leg press', { exact: true }).count() === 0, 'library: equipment plus muscle shows only that muscle')
  await page.getByRole('button', { name: 'Back to all exercises' }).click()
  await page.locator('.eq-tile', { hasText: 'Chest' }).click()
  await page.getByText('Barbell bench press').first().waitFor()
  ok(await page.locator('.exrow').count() >= 40, 'library: a muscle tile lists every exercise for that muscle')
  await page.getByRole('button', { name: 'Back to all exercises' }).click()
  await page.getByPlaceholder(/Search 677 exercises/).fill('')

  // meal plan library: browse, shopping list, apply to a client
  await page.goto(BASE + '/meal-plans', { waitUntil: 'networkidle' })
  ok(await page.locator('.recipe-card').count() === 10, 'coach sees 10 meal plans')
  ok(await page.locator('.recipe-art .photo').count() === 10, 'meal plan banners use photos')
  await page.locator('.recipe-card', { hasText: 'Bowls and Cosy Soup Week' }).click()
  await page.getByText('Quinoa nourish bowl').first().waitFor()
  await shot(page, 'coach-mealplan')
  await page.locator('.sheet').getByRole('button', { name: /Shopping list/ }).click()
  await page.locator('.sheet ul.ingredients li').first().waitFor()
  ok(await page.locator('.sheet ul.ingredients li').count() > 20, 'shopping list has items')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('heading', { name: 'Seasonings and extras' }).scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await page.locator('.sheet').screenshot({ path: SHOTS + '/shopping-list-seasonings.png' })
  const shopText = await page.locator('.sheet').innerText()
  console.log(shopText.split('Seasonings and extras')[1]?.split('\n').slice(0, 14).join(' | '))
  ok(/Seasonings and extras/.test(shopText) && /\d+ cloves? garlic/.test(shopText), 'seasonings are totalled in the shopping list')
  await page.locator('.sheet select').selectOption({ index: 1 })
  await page.getByRole('button', { name: /Apply to weekly plan/ }).click()
  await page.getByText(/^Applied to/).waitFor()
  ok((await sql(`select count(*)::int n from meal_plan_items where client_id = '${IDS.ana}'`))[0].n === 28, 'template applied: 28 planned meals')
  await page.keyboard.press('Escape')
  clean('meal plans', errors)

  // chat: coach writes to Ana
  await page.goto(BASE + '/inbox', { waitUntil: 'networkidle' })
  await page.getByText('Ana Silva').first().click()
  await page.getByPlaceholder('Write a message').fill('Hi Ana, your plan is ready. Push day today!')
  await page.getByRole('button', { name: 'Send' }).click()
  await page.getByText('Hi Ana, your plan is ready').waitFor()
  ok((await sql(`select count(*)::int n from messages where client_id = '${IDS.ana}' and sender_id = '${IDS.coach}'`))[0].n === 1, 'coach message stored')
  clean('coach chat', errors)
  await ctx.close()
}

// ================= CLIENT (phone) =================
console.log('Client flows')
{
  const { ctx, page, errors } = await open('ana')
  // first sign-in: the health and data consent form comes before anything else
  await page.getByRole('heading', { name: 'Health and data consent' }).waitFor()
  await shot(page, 'client-consent')
  ok(await page.getByRole('button', { name: 'Save and continue' }).isDisabled(), 'consent: cannot continue before answering and ticking')
  await page.getByLabel(/Allergies/).fill('Peanuts')
  await page.getByRole('checkbox', { name: 'None' }).nth(1).check()
  for (const t of [/keeps my personal details/, /allergy and health information/, /information is correct/]) await page.getByText(t).click()
  await page.getByRole('button', { name: 'Save and continue' }).click()
  await page.getByText(/Good (morning|afternoon|evening), Ana/).waitFor()
  const h = (await sql(`select * from client_health where client_id = '${IDS.ana}'`))[0]
  ok(h && h.allergies === 'Peanuts' && h.health_conditions === 'None' && h.consent_data && h.consent_health && h.consent_accurate && h.consented_at, 'consent and health answers saved to the client profile')
  clean('consent form', errors)
  await page.waitForTimeout(500)
  ok(await page.getByText("Today's workout").count() >= 1, "home shows today's workout")
  ok(await page.getByText('Hi Ana, your plan is ready').count() === 1, 'home previews the coach message')
  ok(await page.locator('nav button.menu-btn .dot').count() >= 1, 'unread badge shows on the More button')
  await shot(page, 'client-home'); clean('client home', errors)

  // workout player
  await page.locator('.card', { hasText: 'Push' }).getByRole('link', { name: /Start workout/ }).first().click()
  await page.getByText('Barbell bench press').waitFor()
  await page.waitForLoadState('networkidle')
  ok(await page.getByText(/no max yet/).count() >= 1, 'player flags %1RM lifts without a recorded max')
  const weight = page.getByLabel('Set 1 weight').first()
  await weight.fill('60')
  await page.getByLabel('Set 1 reps').first().fill('8')
  await page.getByRole('button', { name: 'Complete set 1' }).first().click()
  ok(await page.getByRole('timer').count() === 0, 'Superset does not interrupt the exercise pair with rest')
  await page.locator('.exercise-block').nth(1).getByRole('button', { name: 'Complete set 1' }).click()
  ok(await page.getByRole('timer').count() === 1, 'Superset rest begins after both exercises in the pair')
  await shot(page, 'client-player')
  await page.locator('.timer-pill').getByRole('button', { name: 'Skip' }).click()
  await page.waitForTimeout(1200)
  const saved = (await sql(`select cw.log from client_workouts cw join workouts w on w.id = cw.workout_id where cw.client_id = '${IDS.ana}' and cw.date = '${today}' and w.name = 'Push'`))[0]?.log
  const firstSets = Object.values(saved?.items ?? {})[0]
  ok(firstSets?.[0]?.done === true && firstSets?.[0]?.kg === '60', 'set log autosaved to the database')
  await page.getByRole('button', { name: /Finish workout/ }).click()
  await page.getByRole('button', { name: '4 stars' }).click()
  await page.getByPlaceholder(/Notes for your coach/).fill('Felt strong')
  await page.getByRole('button', { name: 'Save and finish' }).click()
  await page.waitForURL(u => !u.pathname.startsWith('/workout'))
  const done = (await sql(`select cw.status, cw.rating, cw.client_note from client_workouts cw join workouts w on w.id = cw.workout_id where cw.client_id = '${IDS.ana}' and cw.date = '${today}' and w.name = 'Push'`))[0]
  ok(done?.status === 'done' && done.rating === 4 && done.client_note === 'Felt strong', 'finishing records status, rating and note')
  clean('workout player', errors)

  // train tab shows history
  await tab(page, 'Train')
  await page.getByRole('tab', { name: 'History' }).click()
  ok(await page.getByText('Push').count() >= 1, 'history lists the finished workout')
  await page.getByRole('tab', { name: 'Schedule' }).click()
  await shot(page, 'client-train'); clean('train', errors)

  // nutrition: quick add, food search, planned recipe
  await tab(page, 'Nutrition')
  await page.locator('.card', { hasText: 'Breakfast' }).getByRole('button', { name: /Add/ }).first().click()
  await page.getByRole('tab', { name: 'Quick add' }).click()
  await page.getByPlaceholder('What did you eat?').fill('Coffee and croissant')
  await page.locator('.sheet input[type=number]').nth(0).fill('300')
  await page.locator('.sheet input[type=number]').nth(1).fill('6')
  await page.locator('.sheet button', { hasText: 'Add entry' }).click()
  await page.getByText('Coffee and croissant').waitFor()
  await page.locator('.card', { hasText: 'Lunch' }).getByRole('button', { name: /Add/ }).first().click()
  await page.getByRole('tab', { name: 'Foods', exact: true }).click()
  await page.getByPlaceholder('Search foods').fill('chicken breast')
  await page.locator('.sheet .item', { hasText: 'Chicken breast, cooked' }).click()
  await page.locator('.sheet input[type=number]').fill('200')
  await page.locator('.sheet button', { hasText: /Add to lunch/ }).click()
  await page.getByText('Chicken breast, cooked').first().waitFor()
  const chicken = (await sql(`select kcal, protein from food_logs where client_id = '${IDS.ana}' and name = 'Chicken breast, cooked'`))[0]
  ok(chicken && Number(chicken.kcal) === 330 && Math.abs(Number(chicken.protein) - 62) < 0.01, `200 g chicken logs 330 kcal / 62 g protein (${chicken?.kcal}/${chicken?.protein})`)
  ok(await page.getByText('Planned').count() >= 1, 'planned meals from the coach appear')
  await page.getByRole('button', { name: 'Log' }).first().click()
  await page.waitForTimeout(600)
  ok((await sql(`select count(*)::int n from food_logs where client_id = '${IDS.ana}' and recipe_id is not null`))[0].n === 1, 'logging a planned recipe stores it')
  const sumK = (await sql(`select sum(kcal)::int s from food_logs where client_id = '${IDS.ana}'`))[0].s
  ok(await page.locator('.ring-label b').first().innerText() === String(sumK), `ring total matches the diary (${sumK})`)
  await shot(page, 'client-nutrition'); clean('nutrition', errors)

  // client finds meal plans from the Nutrition page
  ok(await page.getByRole('link', { name: /Recipe book/ }).count() === 1, 'Nutrition page links to the recipe book')
  await page.locator('.plan-rail').scrollIntoViewIfNeeded()
  await page.locator('.plan-card').first().waitFor()
  await page.screenshot({ path: SHOTS + '/client-nutrition-bottom.png' })
  await page.locator('.plan-card').first().click()
  await page.locator('.sheet').getByRole('button', { name: /Shopping list/ }).click()
  await page.getByRole('heading', { name: 'Seasonings and extras' }).waitFor()
  ok(await page.getByRole('button', { name: /Apply to weekly plan/ }).count() === 0, 'client sees the shopping list but not the coach apply button')
  await page.keyboard.press('Escape')

  // random meal idea: preview, try another, add
  const before = (await sql(`select count(*)::int n from food_logs where client_id = '${IDS.ana}'`))[0].n
  await page.locator('.card', { hasText: 'Snacks' }).getByRole('button', { name: /Random/ }).click()
  await page.locator('.sheet ul.ingredients li').first().waitFor()
  ok(await page.locator('.sheet ol.steps li').count() >= 1, 'random idea shows ingredients and method')
  await page.locator('.sheet').getByRole('button', { name: /Try another/ }).click()
  await page.locator('.sheet ul.ingredients li').first().waitFor()
  await page.locator('.sheet').getByRole('button', { name: /Add to snacks/ }).click()
  await page.waitForTimeout(600)
  ok((await sql(`select count(*)::int n from food_logs where client_id = '${IDS.ana}'`))[0].n === before + 1, 'random idea added to the diary')
  clean('random meal', errors)

  // next days: planned meals visible, read-only
  await page.getByRole('button', { name: 'Next day' }).click()
  await page.getByText('Tomorrow').first().waitFor()
  await page.getByText('Upcoming', { exact: true }).nth(2).waitFor()
  ok(await page.getByText('Upcoming').count() >= 3, 'tomorrow shows the planned meals')
  ok(await page.getByRole('button', { name: 'Log', exact: true }).count() === 0, 'no logging on future days')
  await page.getByText('tap for recipe').first().click()
  await page.locator('.sheet ul.ingredients li').first().waitFor()
  await shot(page, 'client-nutrition-tomorrow')
  await page.keyboard.press('Escape')
  clean('future day', errors)
  await page.getByRole('button', { name: 'Previous day' }).click()

  // recipes -> log
  await page.goto(BASE + '/recipes', { waitUntil: 'networkidle' })
  await page.locator('.recipe-card', { hasText: 'Protein overnight oats' }).click()
  await page.getByRole('button', { name: /Log to today/ }).click()
  await page.getByText('Logged to today').waitFor()
  await shot(page, 'client-recipes'); clean('recipes', errors)
  await page.keyboard.press('Escape')

  await tab(page, 'Progress')
  await page.getByRole('tab', { name: 'Body' }).click()
  await tab(page, 'Progress')
  await page.getByPlaceholder('Weight kg').fill('82.5')
  await page.getByRole('button', { name: 'Add' }).first().click()
  await page.getByText('82.5').first().waitFor()
  await page.getByRole('tab', { name: 'Strength' }).click()
  await page.getByPlaceholder('Exercise, e.g. Back squat').fill('Barbell bench press')
  await page.getByPlaceholder('kg').fill('100')
  await page.locator('.card', { hasText: 'Max lifts' }).getByRole('button', { name: 'Add' }).click()
  await page.getByText('Barbell bench press').first().waitFor()
  await page.getByText(/60 kg [x\u00d7] 8/).first().waitFor()
  ok(await page.getByText('Personal records').count() === 1 && await page.getByText(/60 kg [x\u00d7] 8/).count() >= 1, 'personal record from the logged set (60 kg x 8)')
  const metricCard = page.locator('.card', { hasText: 'Vertical jump' })
  await metricCard.getByPlaceholder('cm').fill('42')
  await metricCard.getByRole('button', { name: 'Log' }).click()
  await page.getByText('42').first().waitFor()
  await shot(page, 'client-progress-strength')
  await page.getByRole('tab', { name: 'Photos' }).click()
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  await page.locator('input[type=file]').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png })
  await page.waitForFunction(() => document.querySelectorAll('.photo').length > 0, null, { timeout: 8000 }).catch(() => {})
  ok((await sql(`select count(*)::int n from progress_photos where client_id = '${IDS.ana}'`))[0].n === 1, 'photo uploaded and recorded')
  ok((await sql(`select count(*)::int n from storage.objects where name like '${IDS.ana}/%'`))[0].n === 1, 'photo file stored in the client folder')
  await shot(page, 'client-progress-photos'); clean('progress', errors)

  // chat reply
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.locator('.drawer').waitFor()
  const drawerText = await page.locator('.drawer').innerText()
  ok(drawerText.includes('Community') && drawerText.includes('Workout videos'), 'menu drawer lists the other pages')
  ok(!drawerText.includes('Book a session'), 'menu drawer no longer offers Book a session')
  await page.waitForTimeout(400); await page.screenshot({ path: SHOTS + '/client-menu-drawer.png' })
  await page.keyboard.press('Escape')
  ok(await page.locator('.drawer').count() === 0, 'Escape closes the menu')
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.locator('.drawer-item', { hasText: 'Coach' }).click()
  ok(await page.locator('.drawer').count() === 0, 'choosing a page closes the menu')
  await page.getByText('Hi Ana, your plan is ready').waitFor()
  await page.getByPlaceholder('Write a message').fill('Thanks coach, done with push day!')
  await page.getByRole('button', { name: 'Send' }).click()
  await page.getByText('Thanks coach, done').waitFor()
  await page.waitForTimeout(400)
  ok((await sql(`select count(*)::int n from messages where client_id = '${IDS.ana}' and read_at is not null and sender_id = '${IDS.coach}'`))[0].n === 1, 'opening the chat marks coach messages as read')
  await shot(page, 'client-chat'); clean('chat', errors)

  // community: challenge entry + leaderboard
  await page.goto(BASE + '/community', { waitUntil: 'networkidle' })
  ok(await page.getByText('Welcome to PTPN, everyone!').count() === 1, 'client sees the announcement')
  await page.getByRole('tab', { name: 'Challenges' }).click()
  await page.getByText('October steps').first().click()
  await page.getByPlaceholder(/Add steps/).fill('9000')
  await page.locator('.sheet button', { hasText: 'Log' }).click()
  await page.locator('.leader').first().waitFor()
  await page.waitForTimeout(300)
  ok(await page.locator('.leader.me').count() === 1, 'leaderboard highlights the client')
  await shot(page, 'client-challenge'); clean('community client', errors)
  await page.keyboard.press('Escape')

  // booking, resources, more, account
  await page.goto(BASE + '/resources', { waitUntil: 'networkidle' })
  ok(await page.getByText('Protein guide').count() === 1, 'client sees resources')
  await page.goto(BASE + '/more', { waitUntil: 'networkidle' })
  await shot(page, 'client-more'); clean('more', errors)
  await page.goto(BASE + '/more', { waitUntil: 'networkidle' })
  ok(!(await page.content()).includes('Book a session'), 'client menus no longer offer Book a session')
  await page.goto(BASE + '/account', { waitUntil: 'networkidle' }); clean('account', errors)

  // client builds their own workout
  await page.goto(BASE + '/train', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Build my own/ }).click()
  await page.getByRole('button', { name: /Add exercise/ }).waitFor()
  await page.getByRole('button', { name: /Add exercise/ }).click()
  await page.getByPlaceholder(/Search 100/).fill('push-up')
  await page.locator('.sheet .item', { hasText: 'Push-up' }).first().click()
  await page.getByRole('button', { name: 'Save workout' }).click()
  await page.waitForURL(/\/workout\//)
  await page.waitForTimeout(800)
  console.log('   url:', page.url().replace(BASE, ''), '| body:', (await page.locator('main').innerText()).replace(/\n+/g, ' / ').slice(0, 220))
  ok(await page.getByText('Push-up').count() >= 1, 'client-built workout opens in the player after saving')
  clean('client builder', errors)

  // Personal sessions can be removed after an accidental Build my own.
  {
    const personalSessionId = new URL(page.url()).pathname.split('/').pop()
    const personalSession = (await sql('select * from client_workouts where id=$1', [personalSessionId]))[0]
    await page.goto(BASE + '/train', { waitUntil: 'networkidle' })
    const removePersonal = page.getByRole('button', { name: 'Remove My workout from schedule', exact: true })
    await removePersonal.first().click()
    const removal = page.getByRole('dialog', { name: 'Remove workout', exact: true })
    await removal.getByRole('button', { name: 'Cancel', exact: true }).click()
    ok((await sql('select id from client_workouts where id=$1', [personalSessionId])).length === 1, 'personal workout: cancellation keeps session')
    await sql("update client_workouts set status='done' where id=$1", [personalSessionId])
    await page.reload({ waitUntil: 'networkidle' })
    ok(await removePersonal.count() === 0, 'personal workout: completed sessions have no remove control')
    await sql("update client_workouts set status='scheduled' where id=$1", [personalSessionId])
    await sql('update workouts set created_by=$1 where id=$2', [IDS.coach, personalSession.workout_id])
    await page.reload({ waitUntil: 'networkidle' })
    ok(await removePersonal.count() === 0, 'personal workout: coach-created sessions have no remove control')
    await sql('update workouts set created_by=$1 where id=$2', [IDS.ana, personalSession.workout_id])
    await page.reload({ waitUntil: 'networkidle' })
    await removePersonal.first().click()
    await page.route('**/rest/v1/client_workouts*', route => route.request().method() === 'DELETE'
      ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"Unavailable"}' }) : route.continue())
    await removal.getByRole('button', { name: 'Confirm removal', exact: true }).click()
    await removal.getByText('Could not remove this workout. Please check your connection and try again.', { exact: true }).waitFor()
    ok((await sql('select id from client_workouts where id=$1', [personalSessionId])).length === 1, 'personal workout: failed removal keeps session and allows retry')
    await page.unroute('**/rest/v1/client_workouts*')
    errors.splice(0, errors.length, ...errors.filter(e => !/503/.test(e)))
    await shot(page, 'personal-workout-remove-phone')
    await removal.getByRole('button', { name: 'Confirm removal', exact: true }).click()
    await page.getByText('Workout removed from your schedule.', { exact: true }).waitFor()
    ok((await sql('select id from client_workouts where id=$1', [personalSessionId])).length === 0, 'personal workout: confirmed removal deletes only selected session')
    ok((await sql('select id from workouts where id=$1', [personalSession.workout_id])).length === 1, 'personal workout: reusable workout definition preserved')
    await page.reload({ waitUntil: 'networkidle' })
    ok(await removePersonal.count() === 0, 'personal workout: removal persists after reload')
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'personal workout: schedule controls fit phone width')
    // An empty session left by opening the builder can also be removed.
    await page.getByRole('button', { name: 'Build my own', exact: true }).click()
    await page.getByRole('button', { name: /Add exercise/ }).waitFor()
    const accidentalId = new URL(page.url()).searchParams.get('cw')
    await page.goto(BASE + '/train', { waitUntil: 'networkidle' })
    await removePersonal.first().click()
    await removal.getByRole('button', { name: 'Confirm removal', exact: true }).click()
    await page.getByText('Workout removed from your schedule.', { exact: true }).waitFor()
    ok((await sql('select id from client_workouts where id=$1', [accidentalId])).length === 0, 'personal workout: accidental empty build can be removed')
    // Keep uploaded technique feedback intact.
    const protectedId = (await sql("insert into client_workouts(client_id,workout_id,date) values($1,$2,$3) returning id", [IDS.ana, personalSession.workout_id, today]))[0].id
    const protectedItem = (await sql('select id,exercise_name from workout_items where workout_id=$1 limit 1', [personalSession.workout_id]))[0]
    const videoId = crypto.randomUUID()
    await sql('insert into exercise_videos(id,client_id,client_workout_id,workout_item_id,exercise_name,video_path) values($1,$2,$3,$4,$5,$6)', [videoId, IDS.ana, protectedId, protectedItem.id, protectedItem.exercise_name, IDS.ana + '/' + videoId + '/clip.webm'])
    await page.reload({ waitUntil: 'networkidle' })
    await removePersonal.first().click()
    await removal.getByRole('button', { name: 'Confirm removal', exact: true }).click()
    await removal.getByText('This session has technique feedback. It cannot be removed here.', { exact: true }).waitFor()
    ok((await sql('select id from client_workouts where id=$1', [protectedId])).length === 1, 'personal workout: technique feedback prevents destructive session removal')
    await removal.getByRole('button', { name: 'Cancel', exact: true }).click()
    await sql('delete from client_workouts where id=$1', [protectedId])
    clean('personal workout removal', errors)
  }

  // privacy: Ana cannot read Bo or the coach data through the API
  const leak = await page.evaluate(async () => {
    const t = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.includes('auth-token')))).access_token
    const h = { Authorization: `Bearer ${t}`, apikey: 'anon-key' }
    const prof = await (await fetch('/rest/v1/profiles?select=id', { headers: h })).json()
    const msgs = await (await fetch('/rest/v1/messages?select=client_id', { headers: h })).json()
    return { profiles: prof.length, otherMsgs: msgs.filter(m => m.client_id !== JSON.parse(atob(t.split('.')[1])).sub).length }
  })
  ok(leak.profiles === 1 && leak.otherMsgs === 0, 'a client cannot read other profiles or conversations')
  await ctx.close()
}

// ================= extra views: desktop client + login =================
{
  const { ctx, page, errors } = await open('ana', { w: 1280, h: 860 })
  await page.waitForTimeout(700)
  await shot(page, 'client-home-desktop')
  await tab(page, 'Nutrition'); await page.waitForTimeout(400); await shot(page, 'client-nutrition-desktop')
  clean('client desktop', errors)
  await ctx.close()
  const c2 = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await c2.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort())
  const p2 = await c2.newPage()
  await p2.goto(BASE + '/', { waitUntil: 'networkidle' })
  await shot(p2, 'login')
  await c2.close()
}

// ================= Second client: isolation =================
{
  await sql(`insert into client_health (client_id, allergies, health_conditions, consent_data, consent_health, consent_accurate, consented_at) values ('${IDS.bo}', 'None', 'None', true, true, true, now())`)
  const { ctx, page, errors } = await open('bo')
  await page.waitForTimeout(500)
  ok(await page.getByText('Rest day').count() === 1, "another client sees no one else's workouts")
  await page.goto(BASE + '/chat', { waitUntil: 'networkidle' })
  ok(await page.getByText('Hi Ana').count() === 0, 'another client cannot see Ana\'s chat')
  await shot(page, 'client2-chat'); clean('second client', errors)
  await ctx.close()
}

// coach desktop client-side views of what Ana did
{
  const { ctx, page, errors } = await open('coach', { w: 1280, h: 860 })
  await page.goto(BASE + `/clients/${IDS.ana}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  await shot(page, 'coach-client-overview')
  ok(await page.getByText('Recent workouts').count() >= 1, 'coach overview renders')
  ok(await page.locator('.health-alert', { hasText: 'Peanuts' }).count() === 1, 'coach sees the client allergy highlighted')
  await page.getByRole('tab', { name: 'Habits' }).click(); await page.waitForTimeout(300)
  await page.getByRole('tab', { name: 'Progress' }).click(); await page.waitForTimeout(300)
  await page.getByRole('tab', { name: 'Photos' }).click(); await page.waitForTimeout(500)
  ok(await page.locator('.photo').count() === 1, 'coach can see the client photo')
  clean('coach client views', errors)
  await page.goto(BASE + '/dashboard', { waitUntil: 'networkidle' }); await page.waitForTimeout(400)
  await shot(page, 'coach-dashboard-after')
  await ctx.close()
}

// ================= Cardio logging in the workout player =================
{
  const w = (await sql(`select id from workouts where name = 'Treadmill intervals'`))[0]
  const cwId = (await sql(`insert into client_workouts (client_id, workout_id, date) values ('${IDS.ana}', '${w.id}', '${addDaysISO(today, 12)}') returning id`))[0].id
  const { ctx, page, errors } = await open('ana')
  await page.goto(BASE + `/workout/${cwId}`, { waitUntil: 'networkidle' })
  await page.getByText('Treadmill run').first().waitFor()
  ok(await page.locator('.set-grid .h', { hasText: /^Time$/ }).count() === 1 && await page.locator('.set-grid .h', { hasText: /^km\/h$/ }).count() === 1, 'interval cardio shows Time and speed columns')
  ok(await page.locator('.set-grid .h', { hasText: /^kg$/i }).count() === 0, 'cardio shows no kg or reps columns')
  ok(await page.getByRole('button', { name: /Complete round/ }).count() === 8, 'eight interval rounds')
  await page.getByLabel('Time, round 1').fill('1:00')
  await page.getByLabel('Speed in kilometres per hour, round 1').fill('12')
  await page.getByLabel('Time, round 1').click(); await page.getByLabel('Speed in kilometres per hour, round 1').click() // blur
  await page.getByRole('button', { name: 'Complete round 1' }).click()
  ok(await page.getByLabel('Time, round 1').inputValue() === '1:00' && await page.getByLabel('Speed in kilometres per hour, round 1').inputValue() === '12', 'cardio round keeps time and speed')
  await shot(page, 'client-cardio-intervals'); clean('cardio player', errors)
  // a steady run: time and distance give the speed
  const std = (await sql(`insert into workouts (name, format, created_by) values ('Steady run', 'standard', '${IDS.coach}') returning id`))[0].id
  const ex = (await sql(`select id from exercises where name = 'Treadmill run'`))[0].id
  await sql(`insert into workout_items (workout_id, exercise_id, exercise_name, sort, sets, reps, rest_sec) values ('${std}', '${ex}', 'Treadmill run', 0, 1, '', 0)`)
  const cw2 = (await sql(`insert into client_workouts (client_id, workout_id, date) values ('${IDS.ana}', '${std}', '${addDaysISO(today, 13)}') returning id`))[0].id
  await page.goto(BASE + `/workout/${cw2}`, { waitUntil: 'networkidle' })
  await page.getByLabel('Time', { exact: true }).fill('30:00')
  await page.getByLabel('Distance in kilometres').fill('5')
  await page.getByLabel('Distance in kilometres').blur()
  ok((await page.getByLabel('Speed in kilometres per hour').inputValue()) === '10', 'speed worked out from time and distance (5 km in 30:00 = 10 km/h)')
  await ctx.close()
}

// ================= Installable app (PWA) on phone-sized devices =================
{
  const devices = [
    { name: 'iPhone', viewport: { width: 390, height: 844 }, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1' },
    { name: 'Android', viewport: { width: 412, height: 915 }, ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36' },
  ]
  const m = await (await fetch(BASE + '/manifest.webmanifest')).json()
  ok(m.display === 'standalone' && m.start_url && m.icons.some(i => i.purpose === 'maskable') && m.icons.some(i => i.sizes === '512x512'), 'manifest is installable (standalone, 512 and maskable icons)')
  for (const i of m.icons) ok((await fetch(BASE + '/' + i.src)).headers.get('content-type') === 'image/png', 'icon served: ' + i.src)
  ok((await fetch(BASE + '/icons/apple-touch-icon.png')).headers.get('content-type') === 'image/png', 'apple touch icon served')
  for (const d of devices) {
    const c = await browser.newContext({ viewport: d.viewport, userAgent: d.ua, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    // Headless Chrome reports notifications as denied; a real phone starts undecided, so emulate that.
    await c.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* no Notification API */ } })
    await c.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sessionFor(IDS.ana, 'ana@x.com'))])
    await c.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort())
    const p = await c.newPage()
    await p.goto(BASE + '/', { waitUntil: 'networkidle' })
    ok(await p.locator('link[rel=manifest]').count() === 1 && await p.locator('link[rel=apple-touch-icon]').count() === 1, `${d.name}: manifest and touch icon linked`)
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${d.name}: no sideways scroll on home`)
    await p.evaluate(() => navigator.serviceWorker.ready)
    ok(await p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length === 1), `${d.name}: service worker registered`)
    await p.reload({ waitUntil: 'networkidle' })
    await c.setOffline(true)
    await p.reload({ waitUntil: 'domcontentloaded' }).catch(() => {})
    await p.waitForTimeout(1200)
    ok(await p.locator('#root').evaluate(r => r.children.length > 0), `${d.name}: app shell opens offline`)
    ok(await p.getByText(/You are offline/).count() === 1, `${d.name}: offline bar shown`)
    await shot(p, `pwa-offline-${d.name.toLowerCase()}`)
    await c.setOffline(false)
    await p.goto(BASE + '/more', { waitUntil: 'networkidle' })
    await p.goto(BASE + '/account', { waitUntil: 'networkidle' })
    await p.getByText(/Notifications/).first().waitFor({ timeout: 8000 }).catch(() => {})
    await p.getByRole('button', { name: 'Turn on notifications' }).or(p.getByText(/add the app to your Home Screen first/)).first().waitFor({ timeout: 8000 }).catch(() => {})
    if (d.name === 'iPhone') ok(await p.getByText(/add the app to your Home Screen first/).count() === 1, 'iPhone: notifications explain the Home Screen requirement')
    else {
      const found = await p.getByRole('button', { name: 'Turn on notifications' }).count() === 1
      if (!found) console.log('  DEBUG account page:', JSON.stringify(await p.evaluate(() => ({ perm: Notification.permission, push: 'PushManager' in window, sw: 'serviceWorker' in navigator, text: document.querySelector('main')?.innerText.slice(0, 400) }))))
      ok(found, 'Android: notifications can be turned on')
    }
    await shot(p, `pwa-account-${d.name.toLowerCase()}`)
    await p.goto(BASE + '/more', { waitUntil: 'networkidle' })
    if (d.name === 'iPhone') {
      ok(await p.getByText('Install the app').count() === 1, 'iPhone: install card with Add to Home Screen steps')
      await p.getByRole('button', { name: 'How' }).click()
      ok(await p.getByText(/Add to Home Screen/).count() === 1, 'iPhone: install steps shown')
    } else ok(await p.getByText('Install the app').count() === 0, 'Android: no iOS install card when the browser offers no prompt yet')
    await shot(p, `pwa-more-${d.name.toLowerCase()}`)
    await c.close()
  }
}

// ================= Get the app page (public) =================
{
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36', isMobile: true, hasTouch: true })
  await c.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort())
  const p = await c.newPage()
  await p.goto(BASE + '/get-app', { waitUntil: 'networkidle' })
  ok(await p.getByRole('heading', { name: 'Get the app' }).count() === 1, 'signed-out visitor can open the Get the app page')
  const fallbackHtml = await (await fetch(BASE + '/')).text()
  ok(fallbackHtml.includes('favicon-gold-v1-32.png'), 'HTML keeps a gold PNG fallback')
  const tabIconResponse = await fetch(BASE + '/favicon-gold-v1-32.png')
  const tabIcon = Buffer.from(await tabIconResponse.arrayBuffer())
  ok(tabIconResponse.ok && tabIconResponse.headers.get('content-type') === 'image/png', 'gold tab PNG served successfully')
  ok(tabIcon.length > 24 && tabIcon.readUInt32BE(16) === 32 && tabIcon.readUInt32BE(20) === 32, 'tab PNG is 32 by 32 pixels')
  const runtimeIcon = await p.locator('link[rel="icon"]').getAttribute('href')
  ok(runtimeIcon?.startsWith('data:image/png;base64,'), 'app installs bundled favicon bytes without an HTTP cache lookup')
  ok(Buffer.from(runtimeIcon?.split(',')[1] ?? '', 'base64').equals(tabIcon), 'runtime favicon is the approved gold PNG')
  await p.evaluate(() => {
    const stale = document.createElement('link'); stale.rel = 'shortcut icon'; stale.href = '/favicon.svg'; document.head.append(stale)
    window.dispatchEvent(new PageTransitionEvent('pageshow'))
  })
  ok(await p.locator('link[rel~="icon"]').count() === 1 && (await p.locator('link[rel="icon"]').getAttribute('href')) === runtimeIcon, 'restoring a page removes stale favicon entries')

  const icoResponse = await fetch(BASE + '/favicon-gold-v1.ico')
  const ico = Buffer.from(await icoResponse.arrayBuffer())
  ok(icoResponse.ok && ico.length > 6 && ico.readUInt16LE(2) === 1 && ico.readUInt16LE(4) === 3, 'gold ICO fallback includes three tab icon sizes')

  ok((await p.getByRole('link', { name: 'Download PTPN.apk' }).getAttribute('href')) === 'https://github.com/nevespedropt-prog/PTPN/releases/download/android-latest/PTPN.apk', 'APK download link points at the release file')
  ok(await p.getByText(/Add to Home Screen/).count() >= 1, 'iPhone steps are on the page')
  const installVideo = p.locator('video[aria-label*="install the PTPN app"]')
  ok(await installVideo.count() === 1 && await installVideo.getAttribute('playsinline') !== null && await installVideo.getAttribute('controls') !== null, 'Get the app page has the install video with controls')
  const videoRes = await fetch(BASE + '/media/install-ptpn.mp4')
  ok(videoRes.ok && videoRes.headers.get('content-type') === 'video/mp4' && (await videoRes.arrayBuffer()).byteLength > 100000, 'install video file is served as MP4')
  ok((await fetch(BASE + '/media/install-poster.jpg')).ok, 'install video poster is served')
  ok(!/\/media\//.test(await (await fetch(BASE + '/sw.js')).text()), 'service worker leaves the video alone so seeking works')
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Get the app page has no sideways scroll')
  await shot(p, 'get-app-android')
  await p.goto(BASE + '/', { waitUntil: 'networkidle' })
  await p.locator('.auth .brand-lockup').waitFor()
  ok(await p.locator('.auth .brand-lockup image').getAttribute('href') === '/brand/ptpn-gold-approved.webp', 'login uses the approved gold artwork')
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'gold login fits phone width')
  await shot(p, 'gold-login-phone')
  await p.getByRole('link', { name: /Get the app/ }).click()
  await p.getByRole('heading', { name: 'Get the app' }).waitFor()
  ok(true, 'login page links to Get the app')
  await c.close()
}

await weeklyBrowserChecks({ open, sql, IDS, BASE, shot, clean, ok })
await quickMealBrowserChecks({ open, sql, IDS, BASE, shot, clean, ok })
await bugReviewChecks({ open, sql, IDS, BASE, shot, clean, ok })

console.log(`\n${pass} passed, ${fail} failed`)
await browser.close(); server.close()
process.exit(fail ? 1 : 0)

