import { expect, test } from '@playwright/test'

test.describe('Public smoke flows', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try { window.localStorage.setItem('pm_cookie_notice_v1', '1') } catch { /* ignore */ }
    })
  })

  test('landing page renders hero and primary CTA', async ({ page }) => {
    await page.goto('/')

    await expect(page.getByRole('heading', { level: 1, name: /Find din makker/i })).toBeVisible()
    await expect(page.getByRole('link', { name: /Opret gratis profil/i }).first()).toBeVisible()
  })

  test('landing navigation uses the updated uploaded brand logo', async ({ page }) => {
    await page.goto('/')

    const logo = page.getByRole('img', { name: 'PadelMakker logo' }).first()
    await expect(logo).toBeVisible()
    // Forsiden er altid moerk (redesign v4), saa logoet med lys tekst bruges altid.
    await expect(logo).toHaveAttribute('src', '/logo-brand-dark.png')
    const logoBox = await logo.boundingBox()
    expect(logoBox?.height).toBeLessThanOrEqual(50)
    await expect(page.getByRole('link', { name: 'PadelMakker forsiden' })).toBeVisible()
  })

  test('landing page exposes Google-friendly organization logo structured data', async ({ page }) => {
    await page.goto('/')

    const structuredData = await page.locator('#pm-structured-data').textContent()
    const data = JSON.parse(structuredData ?? '{}')
    const graph = data['@graph'] ?? []
    const organization = graph.find((entry: { '@type'?: string }) => entry['@type'] === 'Organization')

    expect(data['@context']).toBe('https://schema.org')
    expect(organization).toMatchObject({
      '@type': 'Organization',
      name: 'PadelMakker',
      url: 'https://www.padelmakker.dk/',
      logo: {
        '@type': 'ImageObject',
        url: 'https://www.padelmakker.dk/icon-512-v2.png',
        contentUrl: 'https://www.padelmakker.dk/icon-512-v2.png',
        encodingFormat: 'image/png',
        width: 512,
        height: 512,
      },
    })
  })

  test('landing page communicates value proposition and SEO metadata', async ({ page }) => {
    await page.goto('/')

    await expect(page).toHaveTitle(/Find padelmakker på dit niveau/i)
    await expect(page.getByText(/Se ledige baner, og find dem, I mangler/i)).toBeVisible()
    await expect(page.getByRole('link', { name: /Se ledige baner/i })).toBeVisible()

    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      /Find padelspillere på dit niveau/
    )
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      'content',
      /Find padelmakker på dit niveau/
    )
  })

  test('mobile landing shows free courts right below the hero', async ({ page }) => {
    await page.route('**/api/naermeste-by', (r) => r.fulfill({ json: { slug: 'aalborg' } }))
    await page.route('**/api/ledige-baner**', (r) => r.fulfill({
      json: {
        city: { slug: 'aalborg', name: 'Aalborg' },
        date: new URL(r.request().url()).searchParams.get('dato'),
        fetchedAt: new Date().toISOString(),
        centreCount: 1,
        venues: [{ id: 'a', name: 'Skansen Padel', address: 'Lerumbakken 11', indoor: false, km: 2, url: '#', state: 'ok', times: [{ time: '19:00', courts: 1, url: '#' }] }],
      },
    }))
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')

    const hero = page.getByRole('heading', { level: 1, name: /Find din makker/i })
    const courts = page.getByRole('heading', { level: 2, name: /Ledigt i aften i Aalborg/i })
    await expect(hero).toBeVisible()
    await expect(courts).toBeVisible()
    await expect(page.getByLabel('Hvor vil du spille?')).toHaveValue('aalborg')
    await expect(page.getByRole('link', { name: 'Book kl. 19:00 hos Skansen Padel' })).toBeVisible()

    const heroBox = await hero.boundingBox()
    const courtsBox = await courts.boundingBox()
    expect(courtsBox!.y).toBeGreaterThan(heroBox!.y + heroBox!.height - 8)
  })

  test('city court page works without login', async ({ page }) => {
    await page.route('**/api/ledige-baner**', (r) => r.fulfill({ status: 500, body: '{}' }))
    await page.goto('/baner/aalborg')
    await expect(page.getByRole('heading', { level: 1, name: 'Ledige padelbaner i Aalborg' })).toBeVisible()
    await expect(page).toHaveTitle(/Ledige padelbaner i Aalborg/)
    await expect(page.getByRole('button', { name: 'Prøv igen' })).toBeVisible()
    await expect(page.getByText('Skansen Padel').first()).toBeVisible()
  })

  test('landing page exposes critical resource hints', async ({ page }) => {
    await page.goto('/')

    await expect(page.locator('link[rel="preconnect"][href="https://fonts.googleapis.com"]')).toHaveCount(1)
    await expect(page.locator('link[rel="preconnect"][href="https://fonts.gstatic.com"]')).toHaveAttribute(
      'crossorigin',
      ''
    )
    await expect(page.locator('link[data-critical-font="brand"][href*="fonts.googleapis.com"]')).toHaveAttribute(
      'as',
      'style'
    )
    // Bricolage Grotesque (overskrifter) og Schibsted Grotesk (tekst) hentes i én forespørgsel.
    await expect(page.locator('link[data-critical-font="brand"]')).toHaveAttribute('href', /family=Bricolage\+Grotesque/)
    await expect(page.locator('link[data-critical-font="brand"]')).toHaveAttribute('href', /family=Schibsted\+Grotesk/)
    await expect(page.locator('link[rel="preload"][href="/hero-bg.avif"]')).toHaveAttribute('as', 'image')
    await expect(page.locator('link[rel="preload"][href="/hero-bg-mobile.avif"]')).toHaveAttribute(
      'media',
      '(max-width: 540px)'
    )
  })

  test('login page and forgot-password mode render', async ({ page }) => {
    await page.goto('/login')

    await expect(page.getByRole('heading', { name: /Velkommen tilbage/i })).toBeVisible()
    await page.getByRole('button', { name: /Glemt adgangskode/i }).click()
    await expect(page.getByRole('heading', { name: /Glemt adgangskode/i })).toBeVisible()
  })

  test('onboarding page shows step-one fields', async ({ page }) => {
    await page.goto('/opret')

    await expect(page.getByRole('heading', { name: /Opret profil/i })).toBeVisible()
    await expect(page.getByPlaceholder('Fornavn')).toBeVisible()
    await expect(page.getByPlaceholder('Efternavn')).toBeVisible()
    await expect(page.getByPlaceholder('din@email.dk')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Vis adgangskode' })).toBeVisible()
  })

  test('events page is reachable', async ({ page }) => {
    await page.goto('/events')

    await expect(page.getByRole('heading', { name: 'Turneringer', exact: true, level: 1 })).toBeVisible()
  })

  test('unauthenticated dashboard request lands on public app', async ({ page }) => {
    await page.goto('/dashboard')

    await expect(page.getByRole('heading', { level: 1, name: /Find din makker/i })).toBeVisible()
    await expect(page).toHaveURL(/\/$/)
  })
})
