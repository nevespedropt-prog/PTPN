// Every password box has an eye button that shows and hides what is typed.
export async function passwordEyeChecks({ open, BASE, shot, ok }) {
  console.log('Password eye')
  const coach = await open('coach', { w: 390, h: 844 })
  await coach.page.goto(BASE + '/account', { waitUntil: 'networkidle' })
  const pw = coach.page.getByPlaceholder('New password (min 6)')
  await pw.scrollIntoViewIfNeeded()
  await pw.fill('secret1')
  ok(await pw.getAttribute('type') === 'password', 'password eye: hidden by default')
  await coach.page.getByRole('button', { name: 'Show password' }).first().click()
  ok(await pw.getAttribute('type') === 'text' && await pw.inputValue() === 'secret1', 'password eye: the eye shows the password')
  await shot(coach.page, 'password-eye')
  await coach.page.getByRole('button', { name: 'Hide password' }).first().click()
  ok(await pw.getAttribute('type') === 'password', 'password eye: the eye hides it again')
  ok(await coach.page.getByRole('button', { name: /Show password/ }).count() === 2, 'password eye: both account password boxes have an eye')
  await coach.ctx.close()
}
