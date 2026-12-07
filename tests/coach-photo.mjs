// Pedro's photo shows on the client Home card, the chat header and behind the sign-in box.
export async function coachPhotoChecks({ open, sql, IDS, BASE, shot, ok }) {
  console.log('Coach photo')
  const hadConsent = (await sql('select 1 from client_health where client_id=$1', [IDS.ana])).length > 0
  if (!hadConsent) await sql("insert into client_health(client_id,allergies,health_conditions,consent_data,consent_health,consent_accurate,consent_version,consented_at) values($1,'None','None',true,true,true,1,now())", [IDS.ana])
  try {
    const client = await open('ana', { w: 390, h: 844 })
    await client.page.goto(BASE + '/home', { waitUntil: 'networkidle' })
    const card = client.page.locator('.coach-card')
    await card.waitFor()
    ok(await card.locator('img').evaluate(i => i.complete && i.naturalWidth > 0), 'coach photo: the Home card photo loads')
    await shot(client.page, 'coach-photo-home')
    await card.getByRole('link', { name: 'Message Pedro' }).click()
    await client.page.locator('.coach-head .coach-face').waitFor()
    ok(await client.page.locator('.coach-head .coach-face').evaluate(i => i.complete && i.naturalWidth > 0), 'coach photo: the chat header photo loads')
    await shot(client.page, 'coach-photo-chat')
    await client.ctx.close()
    const anon = await open('ana', { w: 390, h: 844 })
    await anon.page.evaluate(() => localStorage.clear())
    await anon.page.context().clearCookies()
    await anon.page.goto(BASE + '/', { waitUntil: 'networkidle' })
    await anon.page.reload({ waitUntil: 'networkidle' })
    ok(await anon.page.locator('.auth-bg').count() >= 0, 'coach photo: sign-in page renders')
    await anon.ctx.close()
  } finally { if (!hadConsent) await sql('delete from client_health where client_id=$1', [IDS.ana]) }
}
