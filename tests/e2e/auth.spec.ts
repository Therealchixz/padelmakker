import { expect, test } from '@playwright/test'

test.describe('Auth flows', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try { window.localStorage.setItem('pm_cookie_notice_v1', '1') } catch { /* ignore */ }
    })
  })

  test('login blocks submit with empty credentials', async ({ page }) => {
    await page.goto('/login')

    await page.getByRole('button', { name: /^Log ind$/i }).click()
    await expect(page.getByText(/Indtast e-mail eller telefonnummer og adgangskode/i)).toBeVisible()
  })

  test('forgot-password mode validates missing email', async ({ page }) => {
    await page.goto('/login')

    await page.getByRole('button', { name: /Glemt adgangskode/i }).click()
    await expect(page.getByRole('heading', { name: /Glemt adgangskode/i })).toBeVisible()

    await page.getByRole('button', { name: /Send nulstillingslink/i }).click()
    await expect(page.getByText(/^Indtast din e-mail først\.$/i)).toBeVisible()

    await page.getByRole('button', { name: /Tilbage til log ?ind/i }).click()
    await expect(page.getByRole('heading', { name: /Velkommen tilbage/i })).toBeVisible()
  })

  test('onboarding shows inline validation after leaving a field, and can show the password', async ({ page }) => {
    await page.goto('/opret')

    // Ét spørgsmål ad gangen: "Næste" siger, hvad der mangler, og går først videre, når det er skrevet.
    const next = page.getByRole('button', { name: 'Næste' })
    await next.click()
    await expect(page.getByRole('alert')).toHaveText('Skriv dit fulde navn og din fødselsdato.')
    await page.getByLabel('Fornavn').fill('Test')
    await page.getByLabel('Efternavn').fill('Spiller')
    await page.getByLabel('Dag', { exact: true }).selectOption('14')
    await page.getByLabel('Måned').selectOption('5')
    await page.getByLabel('År', { exact: true }).fill('1991')
    await next.click()
    await expect(page.getByRole('heading', { name: 'Hvordan vil du logge ind?' })).toBeVisible()

    const email = page.getByLabel('E-mail')
    await email.fill('invalid-email')
    await expect(page.getByText(/Tjek din e-mail/i)).toHaveCount(0)
    await email.blur()
    await expect(page.getByText(/Tjek din e-mail/i)).toBeVisible()

    const password = page.getByLabel('Adgangskode', { exact: true })
    await password.fill('1234')
    await password.blur()
    await expect(page.getByText(/Adgangskoden skal være mindst 8 tegn/i)).toBeVisible()

    await expect(password).toHaveAttribute('type', 'password')
    await page.getByRole('button', { name: 'Vis adgangskode' }).click()
    await expect(password).toHaveAttribute('type', 'text')
  })
})
