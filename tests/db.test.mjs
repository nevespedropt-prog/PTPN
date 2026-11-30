import { PGlite } from '@electric-sql/pglite'
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp'
import fs from 'node:fs'
import { weeklyDbChecks } from './weekly-checkins.mjs'
import { quickMealDbChecks } from './quick-meals.mjs'
import { videoDbChecks } from './exercise-feedback.mjs'
import { onboardingDbChecks } from './onboarding.mjs'
import { monthlyUnitChecks, monthlyDbChecks } from './monthly.mjs'
import { exerciseSearchChecks } from './exercise-search.mjs'
import { alternativeUnitChecks, alternativeDbChecks } from './alternatives.mjs'
import { clientSessionDbChecks } from './client-sessions.mjs'
import { coachOnlyEditChecks } from './coach-only-edits.mjs'
import { coachEditLogsDbChecks } from './coach-edit-logs.mjs'
import { coachEditHabitsDbChecks } from './coach-edit-habits.mjs'
import { coachEditProgressDbChecks } from './coach-edit-progress.mjs'

const repo = new URL('../supabase/', import.meta.url).pathname
const db = new PGlite({ extensions: { uuid_ossp } })
let pass = 0, fail = 0
const ok = (cond, label) => { if (cond) { pass++ } else { fail++; console.log('FAIL', label) } }

// --- minimal Supabase platform stubs ---
await db.exec(`
create schema extensions; create extension "uuid-ossp" schema extensions;
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$
  select nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema storage to authenticated; grant all on storage.objects to authenticated;
create publication supabase_realtime;
`)
await db.exec(fs.readFileSync(repo + 'schema.sql', 'utf8'))
// v32: speed-up for row-level security rules; behaviour must not change
const policiesBefore = (await db.query('select count(*)::int as c from pg_policies')).rows[0].c
await db.exec(fs.readFileSync(repo + 'migrate_v32_rls_initplan.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'migrate_v32_rls_initplan.sql', 'utf8')) // re-runnable
const unwrapped = (await db.query(`select count(*)::int as c from pg_policies where schemaname = 'public' and (coalesce(qual, '') ~ '(?<!SELECT )auth\\.(uid|role|jwt)\\(\\)' or coalesce(with_check, '') ~ '(?<!SELECT )auth\\.(uid|role|jwt)\\(\\)')`)).rows[0].c
const policiesAfter = (await db.query('select count(*)::int as c from pg_policies')).rows[0].c
// v33: every foreign key in public gets an index
const fkSql = `select count(*)::int as c from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] <@ c.conkey)`
const fkBefore = (await db.query(fkSql)).rows[0].c
await db.exec(fs.readFileSync(repo + 'migrate_v33_index_foreign_keys.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'migrate_v33_index_foreign_keys.sql', 'utf8')) // re-runnable
const fkAfter = (await db.query(fkSql)).rows[0].c
// v34: no table has two permissive policies that apply to the same action
const dupSql = `select p.tablename, a.act from (select distinct tablename from pg_policies where schemaname = 'public') p
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) a(act)
  where (select count(*) from pg_policies x where x.schemaname = 'public' and x.tablename = p.tablename and x.permissive = 'PERMISSIVE'
    and (x.cmd = 'ALL' or x.cmd = a.act) and (x.roles::text[] && array['public', 'authenticated'])) > 1`
const dupBefore = (await db.query(dupSql)).rows.length
await db.exec(fs.readFileSync(repo + 'migrate_v34_merge_permissive_policies.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'migrate_v34_merge_permissive_policies.sql', 'utf8')) // re-runnable
const dupAfter = (await db.query(dupSql)).rows
// v35: the profile update rule no longer reads its own table
await db.exec(fs.readFileSync(repo + 'migrate_v35_fix_profile_update_rule.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'migrate_v35_fix_profile_update_rule.sql', 'utf8')) // re-runnable
// v36: push endpoints must be real push services
await db.exec(fs.readFileSync(repo + 'migrate_v36_push_endpoint_check.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'migrate_v36_push_endpoint_check.sql', 'utf8')) // re-runnable
// v37: standard gym machines for every muscle, curls name their muscle (applied on top of the seed, as on the live database)
await db.exec(fs.readFileSync(repo + 'migrate_v37_machine_exercises.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'migrate_v37_machine_exercises.sql', 'utf8')) // re-runnable
// v38: moving a session re-arms its reminder (already in schema.sql; the file must also be safe to run again)
await db.exec(fs.readFileSync(repo + 'migrate_v38_move_session_reminder.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'migrate_v38_move_session_reminder.sql', 'utf8')) // re-runnable
// v39: only the coach edits assigned sessions
await db.exec(fs.readFileSync(repo + 'migrate_v39_coach_only_session_edits.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'migrate_v39_coach_only_session_edits.sql', 'utf8')) // re-runnable
// v40: the coach edits food logs and check-ins
await db.exec(fs.readFileSync(repo + 'migrate_v40_coach_edits_logs.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'migrate_v40_coach_edits_logs.sql', 'utf8')) // re-runnable
// v41: the coach edits habit days
await db.exec(fs.readFileSync(repo + 'migrate_v41_coach_edits_habit_logs.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'migrate_v41_coach_edits_habit_logs.sql', 'utf8')) // re-runnable
await db.exec(fs.readFileSync(repo + 'migrate_v42_coach_edits_progress.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'migrate_v42_coach_edits_progress.sql', 'utf8')) // re-runnable
await db.exec(fs.readFileSync(repo + 'migrate_v43_text_feedback.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'migrate_v43_text_feedback.sql', 'utf8')) // re-runnable
await db.exec(fs.readFileSync(repo + 'seed.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'seed.sql', 'utf8')) // re-runnable
await db.exec(fs.readFileSync(repo + 'seed_meal_plans.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'seed_meal_plans.sql', 'utf8')) // re-runnable
await db.exec(fs.readFileSync(repo + 'seed_common_meals.sql', 'utf8'))
await db.exec(fs.readFileSync(repo + 'seed_common_meals.sql', 'utf8')) // re-runnable
console.log('schema + seed loaded (twice)')
ok(dupBefore > 15 && dupAfter.length === 0, 'v34: no table has two permissive policies for one action (' + dupBefore + ' before, ' + dupAfter.map(r => r.tablename + ' ' + r.act).join(', ') + ' left)')
ok(unwrapped === 0, 'v32: every auth.uid()/role()/jwt() call in a public policy is wrapped in (select ...)')
ok(fkBefore > 0 && fkAfter === 0, 'v33: every foreign key has an index (' + fkBefore + ' were missing, ' + fkAfter + ' left)')
ok(policiesBefore === policiesAfter && policiesAfter > 50, 'v32: rewrite keeps every policy (' + policiesBefore + ' before, ' + policiesAfter + ' after)')
const sq = (await db.query(`select id from public.exercises where name = 'Back squat'`)).rows[0].id
ok(sq === '1801c6bd-da34-54f4-a8ed-a88850762e13', 'seed ids match python uuid5: ' + sq)
const correctedCategories = Object.fromEntries((await db.query(`
  select name, category from public.exercises
  where name in ('Mountain climber','Ball slam combo','Power bag pull','Single arm ball throw','TRX push n pull','Turkish get-up')
`)).rows.map(row => [row.name, row.category]))
ok(
  correctedCategories['Mountain climber'] === 'core'
    && correctedCategories['Ball slam combo'] === 'plyometric'
    && correctedCategories['Power bag pull'] === 'strength'
    && correctedCategories['Single arm ball throw'] === 'plyometric'
    && correctedCategories['TRX push n pull'] === 'strength'
    && correctedCategories['Turkish get-up'] === 'strength',
  'built-in exercise categories match the approved audit',
)
const invalidSetBlocks = (await db.query(`
  with ranked as (
    select wi.*, row_number() over (partition by workout_id, group_label order by sort) rn,
      case set_style when 'superset' then 2 when 'triset' then 3 else 1 end required
    from workout_items wi where set_style <> 'single'
  )
  select count(*)::int n from (
    select workout_id, group_label, set_style
    from ranked
    group by workout_id, group_label, set_style
    having count(*) <> max(required)
      or not bool_and(case when rn < required then coalesce(rest_sec, 0) = 0 else coalesce(rest_sec, 0) between 60 and 90 end)
  ) invalid
`)).rows[0].n
ok(invalidSetBlocks === 0, 'seeded superset and tri-set blocks have complete groups and correct rest positions')

const C = '11111111-1111-1111-1111-111111111111', A = '22222222-2222-2222-2222-222222222222', B = '33333333-3333-3333-3333-333333333333'
await db.exec(`
insert into auth.users (id, email, raw_user_meta_data) values
 ('${C}','coach@x.com','{"full_name":"Coach Carter"}'),('${A}','ana@x.com','{"full_name":"Ana Silva"}'),('${B}','bo@x.com','{"full_name":"Bo Jones"}');
update public.profiles set role = 'coach' where id = '${C}';`)

async function as(who, sql, params = []) {
  await db.exec('reset role')
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [who ? JSON.stringify({ sub: who, role: 'authenticated' }) : ''])
  await db.exec(who ? 'set role authenticated' : 'set role anon')
  try { return { rows: (await db.query(sql, params)).rows } } catch (e) { return { error: e.message } }
  finally { await db.exec('reset role') }
}
const count = async (who, sql) => { const r = await as(who, sql); return r.error ? `ERR ${r.error}` : r.rows.length }

// library counts
ok(await count(A, 'select id from exercises') === 677, 'client reads exercise library')
ok(await count(A, 'select id from workouts') === 16, 'client sees 16 built-in workouts')
ok(await count(A, 'select id from recipes') === 105, 'client reads recipes')
ok(await count(A, 'select id from foods') === 139, 'client reads foods')
ok(await count(A, 'select id from programs') === 6, 'client reads programs')
ok(await count(null, 'select id from exercises') === 0, 'anon reads nothing')
ok((await as(A, `insert into storage.objects (bucket_id, name) values ('video-thumbnails', 'x/a.jpg')`)).error, 'thumbnails: a client cannot upload a video thumbnail')
ok(!(await as(C, `insert into storage.objects (bucket_id, name) values ('video-thumbnails', 'x/a.jpg')`)).error, 'thumbnails: the coach can upload a video thumbnail')
ok((await as(C, `delete from storage.objects where bucket_id = 'video-thumbnails' returning id`)).rows?.length === 1, 'thumbnails: the coach can delete a video thumbnail')

ok(await count(A, "select id from exercises where name in ('Sled push','Sled push n pull','Burpee','Mountain climber') and category = 'cardio'") === 0, 'library: sled, burpee and mountain climber are never cardio')
ok(await count(A, "select id from exercises where equipment = 'Sled' and category = 'cardio'") === 0, 'library: no sled exercise is filed as cardio')
ok(await count(A, "select id from exercises where created_by is null and muscle = 'Biceps' and name ilike '%curl%' and name not ilike '%bicep%'") === 0, 'library: every biceps curl says bicep in its name')
ok(await count(A, "select id from exercises where created_by is null and muscle <> 'Biceps' and name ilike '%bicep%'") === 0, 'library: only biceps exercises say bicep')
ok(await count(A, "select lower(name) from exercises where created_by is null group by lower(name) having count(*) > 1") === 0, 'library: no duplicate exercise names')
for (const [muscle, min] of [['Chest', 40], ['Back', 40], ['Shoulders', 40], ['Biceps', 25], ['Triceps', 25], ['Quads', 50], ['Hamstrings', 30], ['Glutes', 30], ['Calves', 20], ['Core', 80]]) {
  ok(await count(A, `select id from exercises where muscle = '${muscle}'`) >= min, `library: ${muscle} has at least ${min} exercises`)
}
ok(await count(A, "select id from exercises where equipment = 'Bodyweight'") >= 90, 'library: plenty of bodyweight exercises for clients without equipment')
ok(await count(A, "select id from exercises where category = 'plyometric'") >= 40, 'library: plyometric exercises included')
ok(await count(A, "select id from exercises where equipment = 'Sled'") >= 10, 'library: sled exercises included')

ok((await as(A, `insert into exercises (name, created_by) values ('X', '${A}')`)).error, 'client cannot add exercise')
ok(!(await as(C, `insert into exercises (name, created_by) values ('Coach move', '${C}')`)).error, 'coach adds exercise')
ok((await as(C, `delete from exercises where created_by is null returning id`)).rows?.length === 0, 'coach cannot delete built-in exercises')

// workouts + items
const wA = (await as(A, `insert into workouts (name, created_by) values ('Ana own', '${A}') returning id`)).rows[0].id
ok(!!wA, 'client creates own workout')
ok(!(await as(A, `insert into workout_items (workout_id, exercise_name) values ('${wA}', 'Push-up')`)).error, 'client adds item to own workout')
const builtin = (await as(A, `select id from workouts where created_by is null limit 1`)).rows[0].id
ok((await as(A, `insert into workout_items (workout_id, exercise_name) values ('${builtin}', 'Hack')`)).error, 'client cannot edit built-in workout')
ok(await count(B, `select id from workouts where id = '${wA}'`) === 0, 'other client cannot see Ana workout')
ok(await count(B, `select id from workout_items where workout_id = '${wA}'`) === 0, 'other client cannot see Ana items')
const wC = (await as(C, `insert into workouts (name, created_by) values ('Coach custom', '${C}') returning id`)).rows[0].id
ok(await count(A, `select id from workouts where id = '${wC}'`) === 0, 'client cannot see unassigned coach workout')
ok(!(await as(C, `insert into client_workouts (client_id, workout_id, date) values ('${A}', '${wC}', current_date)`)).error, 'coach schedules workout for client')
ok(await count(A, `select id from workouts where id = '${wC}'`) === 1, 'client sees workout once scheduled')
ok(await count(B, `select id from client_workouts`) === 0, 'other client sees no schedules')
const cw = (await as(A, `select id from client_workouts limit 1`)).rows[0].id
ok((await as(A, `update client_workouts set status='done', log='{"items":{}}' where id='${cw}' returning id`)).rows?.length === 1, 'client logs own workout')
ok((await as(B, `update client_workouts set status='skipped' where id='${cw}' returning id`)).rows?.length === 0, 'other client cannot touch it')
ok((await as(A, `insert into client_workouts (client_id, workout_id, date) values ('${B}', '${builtin}', current_date)`)).error, 'client cannot schedule for someone else')
ok((await as(A, `insert into programs (name) values ('x')`)).error, 'client cannot create programs')

// nutrition
ok(!(await as(A, `insert into food_logs (client_id, meal_type, name, kcal) values ('${A}','lunch','Soup',200)`)).error, 'client logs food')
ok((await as(A, `insert into food_logs (client_id, meal_type, name) values ('${B}','lunch','x')`)).error, 'client cannot log for others')
ok(await count(B, `select id from food_logs`) === 0, 'other client cannot read food logs')
ok(await count(C, `select id from food_logs`) === 1, 'coach reads food logs')
ok((await as(A, `insert into nutrition_targets (client_id, kcal) values ('${A}', 9999)`)).error, 'client cannot set own targets')
ok(!(await as(C, `insert into nutrition_targets (client_id, kcal, protein, carbs, fat) values ('${A}', 2200, 160, 230, 70)`)).error, 'coach sets targets')
ok(await count(A, `select * from nutrition_targets`) === 1 && await count(B, `select * from nutrition_targets`) === 0, 'targets visible only to that client')
const rec = (await as(C, `select id from recipes limit 1`)).rows[0].id
ok(!(await as(C, `insert into meal_plan_items (client_id, day, meal_type, recipe_id) values ('${A}', 1, 'lunch', '${rec}')`)).error, 'coach builds meal plan')
ok((await as(A, `insert into meal_plan_items (client_id, day, meal_type, recipe_id) values ('${A}', 2, 'lunch', '${rec}')`)).error, 'client cannot edit meal plan')
ok(!(await as(A, `insert into foods (name, kcal, created_by) values ('My bar', 200, '${A}')`)).error, 'client adds custom food')

// Taster sessions: coach controls the assessment; clients only see their own summary row.
const tasterSql = `(client_id,assessed_on,goal,target_date,date_of_birth,sex,activity_level,height_cm,weight_kg,target_weight_kg,body_fat_pct,bmi,target_bmi,bmr_kcal,target_bmr_kcal,estimated_maintenance_kcal,target_kcal,target_protein,target_carbs,target_fat,client_summary,created_by)
  values ('${A}',current_date,'Improve strength',current_date + 90,'1990-01-01','female','moderate',165,65,60,25,23.9,22,1350,1300,2100,1800,130,185,58,'Good starting point','${C}')`
ok((await as(A, `insert into taster_sessions ${tasterSql}`)).error, 'client cannot create a taster session')
const taster = (await as(C, `insert into taster_sessions ${tasterSql} returning id`)).rows[0].id
ok(await count(A, `select id from taster_sessions where id='${taster}'`) === 1 && await count(B, `select id from taster_sessions where id='${taster}'`) === 0, 'client reads only their own taster summary')
ok(!(await as(C, `insert into fitness_assessment_items(taster_session_id,exercise_name,result,unit) values('${taster}','Sit to stand','12','reps')`)).error, 'coach adds a flexible fitness assessment result')
ok(await count(A, `select id from fitness_assessment_items where taster_session_id='${taster}'`) === 1 && await count(B, `select id from fitness_assessment_items where taster_session_id='${taster}'`) === 0, 'client reads only their own detailed assessment exercises')
ok(!(await as(C, `insert into measurements(client_id,weight_kg,body_fat_pct,taster_session_id) values('${A}',65,25,'${taster}')`)).error, 'coach records taster measurements in progress history')

// messages
ok(!(await as(A, `insert into messages (client_id, sender_id, body) values ('${A}','${A}','Hi coach')`)).error, 'client messages coach')
ok((await as(A, `insert into messages (client_id, sender_id, body) values ('${B}','${A}','sneaky')`)).error, 'client cannot post into another conversation')
ok((await as(A, `insert into messages (client_id, sender_id, body) values ('${A}','${C}','spoof')`)).error, 'client cannot spoof sender')
ok((await as(A, `insert into messages (client_id, sender_id, body, read_at) values ('${A}','${A}','x', now())`)).error, 'cannot pre-mark read')
ok(!(await as(C, `insert into messages (client_id, sender_id, body) values ('${A}','${C}','Welcome!')`)).error, 'coach replies')
ok(await count(B, `select id from messages`) === 0, 'other client reads no messages')
ok((await as(A, `update messages set body='edited' returning id`)).rows?.length === 0, 'messages cannot be edited')
await as(A, `select mark_conversation_read('${A}')`)
const reads = (await as(C, `select sender_id, read_at from messages order by created_at`)).rows
ok(reads.find(r => r.sender_id === C)?.read_at && !reads.find(r => r.sender_id === A)?.read_at, 'mark read only marks the other side')
await as(B, `select mark_conversation_read('${A}')`)
ok((await as(null, `select mark_conversation_read('${A}')`)).error, 'anon cannot call mark read')

// photos + storage
ok(!(await as(A, `insert into progress_photos (client_id, path) values ('${A}', '${A}/a.jpg')`)).error, 'client saves own photo row')
ok((await as(A, `insert into progress_photos (client_id, path) values ('${A}', '${B}/a.jpg')`)).error, 'photo path must be own folder')
ok(!(await as(A, `insert into storage.objects (bucket_id, name) values ('progress-photos', '${A}/a.jpg')`)).error, 'client uploads to own folder')
ok((await as(A, `insert into storage.objects (bucket_id, name) values ('progress-photos', '${B}/a.jpg')`)).error, 'client cannot upload to others folder')
ok(await count(B, `select id from storage.objects`) === 0 && await count(C, `select id from storage.objects`) === 1, 'photo files private to client and coach')

// community
ok(!(await as(C, `insert into posts (author_id, body) values ('${C}', 'Welcome to PTPN')`)).error, 'coach posts')
ok(!(await as(C, `insert into posts (author_id, body, publish_at) values ('${C}', 'Future', now() + interval '1 day')`)).error, 'coach schedules post')
ok(await count(A, `select id from posts`) === 1 && await count(C, `select id from posts`) === 2, 'clients only see published posts')
ok((await as(A, `insert into posts (author_id, body) values ('${A}', 'x')`)).error, 'client cannot post')
const ch = (await as(C, `insert into challenges (name, unit, goal, end_date, created_by) values ('October steps','steps',300000, current_date + 30, '${C}') returning id`)).rows[0].id
ok(!(await as(A, `insert into challenge_entries (challenge_id, client_id, value) values ('${ch}','${A}', 12000)`)).error, 'client logs challenge entry')
ok(!(await as(B, `insert into challenge_entries (challenge_id, client_id, value) values ('${ch}','${B}', 9000)`)).error, 'second client logs entry')
ok(await count(A, `select id from challenge_entries`) === 1, 'entries private')
const lb = (await as(A, `select * from challenge_leaderboard('${ch}')`)).rows
ok(lb.length === 2 && lb[0].display_name === 'Ana' && Number(lb[0].total) === 12000 && lb[1].display_name === 'Bo', 'leaderboard shows first names and totals')
ok((await as(null, `select * from challenge_leaderboard('${ch}')`)).error, 'anon cannot read leaderboard')
ok(await count(A, `select id from profiles`) === 1, 'client still only reads own profile')
ok((await as(A, `insert into resources (title, url) values ('x','https://x.com')`)).error, 'client cannot add resources')
ok((await as(C, `insert into resources (title, url) values ('x','javascript:alert(1)')`)).error, 'resource url must be http(s)')

// meal plan library
ok(await count(A, 'select id from meal_plan_templates') === 10, 'client reads 10 meal plan templates')
ok(await count(A, 'select id from meal_plan_template_items') === 280, 'client reads template items')
{ const r = await count(null, 'select id from meal_plan_templates'); ok(r === 0 || String(r).startsWith('ERR'), 'anon reads no templates') }
ok((await as(null, 'select public.is_coach()')).error, 'anon cannot call is_coach directly')
ok((await as(A, 'select public.is_coach()')).rows?.[0]?.is_coach === false, 'client can still evaluate is_coach')
ok((await as(A, `insert into meal_plan_templates (name) values ('x')`)).error, 'client cannot add template')
ok(!(await as(C, `insert into meal_plan_templates (name) values ('x')`)).error, 'coach adds template')
ok(await count(A, `select id from recipes where image_url is not null`) === 88, 'recipes have photos')
const dk = (await as(A, `select min(kcal) lo, max(kcal) hi from recipes where meal_type='dinner'`)).rows[0]
ok(Number(dk.lo) > 300 && Number(dk.hi) < 900, 'dinner kcal sane')
ok(await count(A, `select 1 from meal_plan_template_items i left join recipes r on r.id=i.recipe_id where r.id is null`) === 0, 'all items resolve')

// push notifications: subscriptions are private, server settings are unreadable
await db.exec(`insert into push_config (vapid_public, vapid_private, secret, app_url) values ('PUB', 'PRIV', 'SECRET', 'https://x.test/app/')`)
ok(!(await as(A, `insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${A}', 'https://fcm.googleapis.com/fcm/send/a', 'k', 'a')`)).error, 'client saves own push subscription')
ok((await as(A, `insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${B}', 'https://fcm.googleapis.com/fcm/send/b', 'k', 'a')`)).error, "client cannot save a subscription for someone else")
ok(await count(B, `select id from push_subscriptions`) === 0, 'other client cannot see Ana subscription')
ok(await count(C, `select id from push_subscriptions`) === 0, 'coach cannot read client subscriptions directly either')
ok((await as(A, `select * from push_config`)).error, 'client cannot read push settings')
ok((await as(C, `select * from push_config`)).error, 'coach cannot read push settings')
ok((await as(A, `select public.push_public_key() k`)).rows?.[0]?.k === 'PUB', 'signed-in user can fetch the public push key')
ok((await as(null, `select public.push_public_key() k`)).error, 'anon cannot call push_public_key')
ok((await as(A, `delete from push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/a' returning id`)).rows?.length === 1, 'client removes own subscription')
ok((await as(C, `update posts set pushed_at = now()`)).error === undefined, 'coach can mark posts pushed')
const reminderSession = (await db.query(`insert into sessions(starts_at,title) values(now() + interval '7 hours 59 minutes','PT session') returning id`)).rows[0].id
const laterSession = (await db.query(`insert into sessions(starts_at,title) values(now() + interval '9 hours','Later session') returning id`)).rows[0].id
await db.query(`insert into bookings(session_id,client_id) values($1,$2),($3,$2)`, [reminderSession, A, laterSession])
ok((await as(A, 'select * from claim_booking_reminders()')).error, 'client cannot claim server booking reminders')
const dueReminders = (await db.query('select * from claim_booking_reminders()')).rows
ok(dueReminders.length === 1 && dueReminders[0].client_id === A && dueReminders[0].title === 'PT session', 'server claims only bookings within eight hours')
ok((await db.query('select * from claim_booking_reminders()')).rows.length === 0, 'booking reminder is claimed only once')
ok((await db.query('select reminder_sent_at from bookings where session_id=$1', [laterSession])).rows[0].reminder_sent_at === null, 'later booking remains pending')

// health and consent: own row only, coach can read, nobody else
ok(!(await as(A, `insert into client_health (client_id, allergies, health_conditions, consent_data, consent_health, consent_accurate, consented_at) values ('${A}', 'Peanuts', 'None', true, true, true, now())`)).error, 'client saves own health and consent')
ok((await as(B, `insert into client_health (client_id, allergies) values ('${A}', 'x') on conflict do nothing`)).error, 'client cannot write health data for someone else')
ok(await count(B, `select 1 from client_health where client_id = '${A}'`) === 0, 'other client cannot read Ana health data')
ok(await count(C, `select 1 from client_health where client_id = '${A}'`) === 1, 'coach can read client health data')
ok((await as(C, `update client_health set allergies = 'x' where client_id = '${A}' returning 1`)).rows?.length === 0, 'coach cannot change client health answers')

// Paid session credits: coach manages the allowance; clients can only read their own balance.
ok((await as(A, `insert into client_session_credits (client_id, sessions_purchased) values ('${A}', 10)`)).error, 'client cannot add their own paid sessions')
ok(!(await as(C, `insert into client_session_credits (client_id, sessions_purchased, completed_baseline) values ('${A}', 10, 2)`)).error, 'coach adds paid sessions')
ok((await as(A, `select sessions_purchased, completed_baseline from client_session_credits where client_id = '${A}'`)).rows?.[0]?.sessions_purchased === 10, 'client reads own session balance')
ok(await count(B, `select client_id from client_session_credits where client_id = '${A}'`) === 0, 'other client cannot read session balance')
ok(!(await as(C, `update client_session_credits set sessions_purchased = 14, updated_at = now() where client_id = '${A}'`)).error, 'coach adds more sessions')
ok((await as(A, `update client_session_credits set sessions_purchased = 99 where client_id = '${A}' returning client_id`)).rows?.length === 0, 'client cannot change session allowance')

// Archive markers are coach-only; restoring never deletes client history.
ok((await as(A, `insert into client_archives (client_id) values ('${A}')`)).error, 'client cannot archive themselves')
ok((await as(A, `insert into client_archives (client_id) values ('${B}')`)).error, 'client cannot archive someone else')
ok((await as(null, `insert into client_archives (client_id) values ('${A}')`)).error, 'anon cannot archive clients')
ok((await as(C, `insert into client_archives (client_id) values ('${C}')`)).error, 'coach cannot archive a coach profile')
const beforeArchive = (await db.query(`select count(*)::int n from client_workouts where client_id = '${A}'`)).rows[0].n
ok(!(await as(C, `insert into client_archives (client_id) values ('${A}')`)).error, 'coach archives client')
ok(await count(C, 'select client_id from client_archives') === 1, 'coach can see archive marker')
ok(await count(A, 'select client_id from client_archives') === 0, 'client cannot read archive markers')
ok((await as(null, 'select client_id from client_archives')).error, 'anon cannot read archive markers')
ok((await as(A, `delete from client_archives where client_id = '${A}' returning client_id`)).rows?.length === 0, 'client cannot restore themselves')
ok((await as(B, `delete from client_archives where client_id = '${A}' returning client_id`)).rows?.length === 0, 'other client cannot restore client')
ok((await as(A, `update client_archives set archived_at = now() where client_id = '${A}'`)).error, 'client cannot change archive metadata')
ok(await count(A, `select id from profiles where id = '${A}'`) === 1, 'archived client retains their profile access')
ok((await as(C, `delete from client_archives where client_id = '${A}' returning client_id`)).rows?.length === 1, 'coach restores client')
ok((await db.query(`select count(*)::int n from client_workouts where client_id = '${A}'`)).rows[0].n === beforeArchive, 'archive and restore preserve workout history')
await as(C, `insert into client_archives (client_id) values ('${A}')`)

await weeklyDbChecks(db, { coach: C, ana: A, bo: B }, ok)
await quickMealDbChecks(db, { coach: C, ana: A, bo: B }, ok)
await videoDbChecks(db, { coach: C, ana: A, bo: B }, ok)
await onboardingDbChecks(db, { coach: C, ana: A, bo: B }, ok)
monthlyUnitChecks(ok)
exerciseSearchChecks(ok)
await monthlyDbChecks(db, { coach: C, ana: A, bo: B }, ok)
alternativeUnitChecks(ok)
await alternativeDbChecks(db, { coach: C, ana: A, bo: B }, ok)
await clientSessionDbChecks({ db, ok, as, IDS: { coach: C, ana: A } })
await coachOnlyEditChecks({ db, ok, as, IDS: { coach: C, ana: A } })
await coachEditLogsDbChecks({ db, ok, as, IDS: { coach: C, ana: A, bo: B } })
await coachEditHabitsDbChecks({ db, ok, as, IDS: { coach: C, ana: A, bo: B } })
await coachEditProgressDbChecks({ db, ok, as, IDS: { coach: C, ana: A, bo: B } })

// website backend: money and enquiry data stay private
await db.exec(`insert into client_packages (client_id, package_name, sessions_total, total_gbp) values ('${A}','Express',10,500);
insert into payments (client_id, amount_gbp, created_by) values ('${A}',200,'${C}');
insert into enquiries (name, email) values ('Lead One','lead@x.com');`)
ok(await count(null, 'select * from client_balances') !== 1 && (await as(null, 'select * from client_balances')).error, 'anon cannot read client balances')
ok((await as(null, 'select * from payments')).error, 'anon cannot read payments')
ok((await as(null, 'select * from client_packages')).error, 'anon cannot read packages')
ok((await as(null, 'select * from enquiries')).error, 'anon cannot read enquiries')
const own = (await as(A, 'select client_id, owed_gbp from client_balances')).rows
ok(own?.length === 1 && own[0].client_id === A && Number(own[0].owed_gbp) === 500, 'client sees only their own balance row')
ok(!(await as(null, "insert into enquiries (name, email) values ('Web Lead','web@x.com')")).error, 'the public website form can still insert an enquiry')
ok(await count(A, 'select * from payments') === 1 && await count(B, 'select * from payments') === 0, 'client reads only their own payments')
ok((await as(A, 'select * from admin_recent_enquiries(10)')).rows?.length === 0, 'client gets no enquiries from the admin list')
ok((await as(A, `insert into payments (client_id, amount_gbp) values ('${A}', 1)`)).error, 'client cannot add a payment')
const bal = (await as(C, `select owed_gbp, paid_gbp, balance_gbp from client_balances where client_id = '${A}'`)).rows
ok(bal?.length === 1 && Number(bal[0].owed_gbp) === 500 && Number(bal[0].paid_gbp) === 200 && Number(bal[0].balance_gbp) === 300, 'coach sees correct client balance')
ok((await as(C, 'select * from admin_recent_enquiries(10)')).rows?.length === 2, 'coach reads enquiries through the admin list')
ok((await as(null, 'select * from admin_recent_enquiries(10)')).error, 'anon cannot call the admin enquiries list')

// coach acknowledgements: private to the coach
ok(!(await as(C, `insert into coach_acknowledgements (coach_id, item_key, fingerprint) values ('${C}', 'priority:messages', 'abc')`)).error, 'coach ticks a dashboard item')
ok(await count(C, 'select * from coach_acknowledgements') === 1, 'coach reads their own ticks')
ok(!(await as(C, `update coach_acknowledgements set fingerprint = 'def' where item_key = 'priority:messages'`)).error, 'coach updates a tick')
ok(!(await as(C, `insert into coach_acknowledgements (coach_id, item_key, fingerprint) values ('${C}', 'health:x', 'abc') on conflict (coach_id, item_key) do update set fingerprint = excluded.fingerprint`)).error, 'coach ticks with upsert')
ok(await count(A, 'select * from coach_acknowledgements') === 0, 'client cannot read coach ticks')
ok((await as(A, `insert into coach_acknowledgements (coach_id, item_key, fingerprint) values ('${A}', 'x', 'y')`)).error, 'client cannot add a coach tick')
ok((await as(C, `insert into coach_acknowledgements (coach_id, item_key, fingerprint) values ('${A}', 'x', 'y')`)).error, 'coach cannot write a tick for someone else')
ok((await as(null, 'select * from coach_acknowledgements')).error, 'anon cannot read coach ticks')
ok(!(await as(C, `delete from coach_acknowledgements where item_key = 'health:x'`)).error && await count(C, 'select * from coach_acknowledgements') === 1, 'coach removes a tick')

// coach books clients into sessions
const bookSession = (await db.query(`insert into sessions(starts_at,title) values(now() + interval '3 days','Booking test') returning id`)).rows[0].id
ok((await as(B, `insert into bookings(session_id, client_id) values ('${bookSession}', '${A}')`)).error, 'a client cannot book someone else into a session')
ok(!(await as(C, `insert into bookings(session_id, client_id) values ('${bookSession}', '${A}')`)).error, 'coach books a client into a session')
ok((await as(C, `insert into bookings(session_id, client_id) values ('${bookSession}', '${B}')`)).error, 'a session holds one client only')
ok(await count(A, `select * from bookings where session_id = '${bookSession}'`) === 1 && await count(B, `select * from bookings where session_id = '${bookSession}'`) === 0, 'client sees only their own booking')
ok(!(await as(C, `delete from bookings where session_id = '${bookSession}'`)).error && await count(C, `select * from bookings where session_id = '${bookSession}'`) === 0, 'coach removes a client from a session')
await db.exec(`delete from sessions where id = '${bookSession}'`)

// v35: profile updates work and stay locked down
const upd = async (who, sql) => { const r = await as(who, sql + ' returning id'); return r.error ? 'ERR ' + r.error : r.rows.length }
ok(await upd(A, `update profiles set full_name = 'Ana S' where id = '${A}'`) === 1, 'v35: a client can update their own profile')
ok(String(await upd(A, `update profiles set role = 'coach' where id = '${A}'`)).startsWith('ERR'), 'v35: a client cannot make themselves a coach')
ok(await upd(A, `update profiles set full_name = 'x' where id = '${B}'`) === 0, 'v35: a client cannot update another profile')
ok(await upd(A, `update profiles set full_name = 'x' where id = '${C}'`) === 0, 'v35: a client cannot update the coach profile')
ok(await upd(C, `update profiles set full_name = 'Ana Silva' where id = '${A}'`) === 1, 'v35: the coach can update a client profile')
const anonUpd = await upd(null, `update profiles set full_name = 'x' where id = '${A}'`)
ok(anonUpd === 0 || String(anonUpd).startsWith('ERR'), 'v35: signed-out users cannot update profiles')
ok((await db.query(`select role from profiles where id = '${A}'`)).rows[0].role === 'client', 'v35: the client role is unchanged')
ok((await as(null, `select public.my_role()`)).error, 'v35: signed-out users cannot call my_role()')

// v37: at least five machine exercises for each body part, and every curl names its muscle
const machineCounts = (await db.query(`select muscle, count(*)::int as n from exercises where created_by is null and (equipment ilike '%machine%' or equipment = 'Cable') and muscle in ('Chest','Back','Shoulders','Biceps','Triceps','Forearms','Quads','Hamstrings','Glutes','Calves','Adductors','Core','Traps') group by 1`)).rows
ok(machineCounts.length === 13 && machineCounts.every(r => r.n >= 5), 'v37: every body part has at least five machine exercises (' + machineCounts.filter(r => r.n < 5).map(r => r.muscle + ' ' + r.n).join(', ') + ')')
const trueMachines = (await db.query(`select muscle, count(*)::int as n from exercises where created_by is null and equipment = 'Machine' and muscle in ('Chest','Back','Shoulders','Quads','Hamstrings','Glutes','Calves') group by 1`)).rows
ok(trueMachines.length === 7 && trueMachines.every(r => r.n >= 5), 'v37: the big muscle groups have at least five standard gym machines each (' + trueMachines.filter(r => r.n < 5).map(r => r.muscle + ' ' + r.n).join(', ') + ')')
ok((await db.query(`select count(*)::int as n from exercises where created_by is null and name in ('Pec deck','Hip abduction machine','Seated row machine','Machine shoulder press')`)).rows[0].n === 4, 'v37: the standard machine names exist (Pec deck, Seated row machine, Machine shoulder press, Hip abduction machine)')
const vagueCurls = (await db.query(`select name, muscle from exercises where created_by is null and name ilike '%curl%' and name !~* '(bicep|hamstring|wrist|forearm|press|lunge)'`)).rows
ok(vagueCurls.length === 0, 'v37: every curl names its muscle (' + vagueCurls.map(r => r.name).join(', ') + ')')
ok((await db.query(`select count(*)::int as n from exercises where lower(name) in ('lying leg curl','seated leg curl')`)).rows[0].n === 0, 'v37: the leg curls are now hamstring curls')

// v36: a client can only save real push-service addresses
const push = ep => as(A, `insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${A}', '${ep}', 'k', 'a')`)
ok(!(await push('https://fcm.googleapis.com/fcm/send/abc')).error, 'v36: a Chrome push address is accepted')
ok(!(await push('https://web.push.apple.com/QAbc')).error, 'v36: an Apple push address is accepted')
ok(!(await push('https://updates.push.services.mozilla.com/wpush/v2/abc')).error, 'v36: a Firefox push address is accepted')
ok((await push('https://evil.example.com/x')).error, 'v36: an arbitrary address is refused')
ok((await push('http://fcm.googleapis.com/x')).error, 'v36: plain http is refused')
ok((await push('https://fcm.googleapis.com@evil.example.com/x')).error, 'v36: a host-spoofing address is refused')
ok((await push('https://169.254.169.254/latest')).error, 'v36: an internal address is refused')

// deleting a client cascades everything
await db.exec(`delete from auth.users where id = '${A}'`)
ok((await db.query(`select count(*)::int n from client_archives where client_id = '${A}'`)).rows[0].n === 0, 'user deletion removes archive marker')
const left = await db.query(`select (select count(*) from food_logs) f, (select count(*) from messages) m, (select count(*) from client_workouts) w, (select count(*) from workouts where created_by = '${A}') ow`)
ok(Object.values(left.rows[0]).every(v => Number(v) === 0), 'deleting a user removes their data')

// delete client (coach feature): no table is left holding the deleted client's id
ok((await db.query(`select count(*)::int n from profiles where id = '${A}'`)).rows[0].n === 0, 'deleting a client login removes their profile')
const idCols = (await db.query(`select table_name, column_name from information_schema.columns where table_schema = 'public' and column_name in ('client_id', 'user_id', 'sender_id', 'recipient_id') and table_name in (select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')`)).rows
let leftover = 0
for (const { table_name, column_name } of idCols) leftover += (await db.query(`select count(*)::int n from public."${table_name}" where "${column_name}" = '${A}'`)).rows[0].n
ok(idCols.length > 10 && leftover === 0, `deleting a client login leaves no rows behind in ${idCols.length} client-linked columns`)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)

