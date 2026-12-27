import { expect, test } from '@playwright/test'
import { dismissCookieNotice, getPlaywrightAuthEnv, seedPlaywrightAuth, signOutPlaywrightAuth } from './helpers/supabaseAuth'

const authEnv = getPlaywrightAuthEnv()

test.describe('Logged-in dashboard flows', () => {
  test.skip(
    !authEnv,
    'Kræver VITE_SUPABASE_* og PLAYWRIGHT_TEST_SERVICE_ROLE_KEY + EMAIL, REFRESH_TOKEN eller EMAIL/PASSWORD',
  )

  test.beforeEach(async ({ page }) => {
    if (!authEnv) return
    await dismissCookieNotice(page)
    // Undertryk førstegangs-onboarding-modaler (Velkommen + Aktiv søgning), så de
    // ikke lægger et backdrop hen over knapperne og opsnapper klik i testene.
    await page.addInitScript(() => {
      try {
        localStorage.setItem('pm-active-seeking-onboarding-v1', '1')
        const realGet = localStorage.getItem.bind(localStorage)
        localStorage.getItem = (key: string) =>
          typeof key === 'string' &&
          (key.startsWith('pm_dash_welcome_v1_') || key.startsWith('pm_dash_tour'))
            ? '1'
            : realGet(key)
      } catch {
        /* ignore */
      }
    })
    await seedPlaywrightAuth(page, authEnv)
  })

  test.afterEach(async ({ page }) => {
    await signOutPlaywrightAuth(page)
  })

  test('dashboard viser hjem med det vigtigste', async ({ page }) => {
    await page.goto('/dashboard')
    // Første test efter login: appen kan bruge mere end standardens 5 sek. på at starte i CI.
    await expect(page.getByRole('button', { name: 'Hjem' }).first()).toBeVisible({ timeout: 20_000 })
    // Ejeren 16. dec. 2026: Hjem viser åbne kampe på dit niveau (eller "Opret kamp"), dine
    // tal og ranglisten. Genvejene "Find makker"/"Find ledig bane" og kortet er fjernet.
    await expect(page.getByRole('heading', { name: 'Åbne kampe på dit niveau' })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('button', { name: /(ELO \d+|Niveau \d,\d)\..*Se ranglisten/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Find ledig bane/ })).toHaveCount(0)
  })

  test('kan skifte til Kampe og se 2v2-overblik', async ({ page }) => {
    await page.goto('/dashboard')
    await page.getByRole('button', { name: /^Kampe/ }).first().click()
    // "+ Opret" er væk (Spil opretter kampe); i stedet står Baner i toplinjen (ejeren 16. dec. 2026).
    await expect(page.getByRole('button', { name: 'Baner', exact: true })).toBeVisible({ timeout: 20_000 })
    // Soegningen ligger i filterarket bag Filter-knappen.
    await page.getByRole('button', { name: /^Filter og søgning/ }).first().click()
    await expect(page.getByPlaceholder(/Søg spiller, bane/i).first()).toBeVisible({ timeout: 20_000 })
  })

  test('marketing-forside viser Gå til appen (ikke Opret/Log ind)', async ({ page }) => {
    await page.goto('/?forside=1')
    await expect(page.getByRole('link', { name: /Gå til appen/i }).first()).toBeVisible({
      timeout: 15_000,
    })
    await expect(page.getByRole('link', { name: /Opret gratis profil/i })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /^Log ind$/i })).toHaveCount(0)
  })

  test('kan åbne profil via konto-menu (desktop)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/dashboard')
    // Konto-menuen er en toggle med en outside-click-lukker; i headless CI kan
    // det første klik race med at portal-dropdown'en monteres. Gør åbningen
    // robust: klik indtil dropdown'en faktisk står åben.
    await expect(async () => {
      await page.locator('[data-tour="account-menu-btn"]').click()
      await expect(page.locator('[data-tour="account-menu-dropdown"]')).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 20_000 })
    await page.locator('[data-tour="account-menu-profile-btn"]').click()
    await expect(page.getByRole('heading', { name: 'Profil', exact: true })).toBeVisible({ timeout: 20_000 })
  })

  test('kan åbne Baner og se søgning/regioner', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/dashboard/baner')
    // Baner ligger under Mere (redesign v4), saa siden kendes paa sin overskrift, ikke en fane.
    await expect(page.getByRole('heading', { level: 1, name: 'Baner' })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByPlaceholder(/Søg center/i).first()).toBeVisible({ timeout: 20_000 })
  })

  test('kan åbne Beskeder-fanen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/dashboard/beskeder')
    await expect(page.getByRole('heading', { level: 1, name: 'Beskeder' })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(/Ingen samtaler endnu|Søg|Ny besked|Beskeder/i).first()).toBeVisible({
      timeout: 20_000,
    })
  })

  test('bundmenuen har Spil og Profil, og Profil viser genvejene', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/dashboard/hjem')
    const nav = page.getByRole('navigation', { name: 'Mobil navigation' })
    await expect(nav.getByRole('button', { name: /Spil/ })).toBeVisible({ timeout: 20_000 })
    await nav.getByRole('button', { name: /^Profil/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Profil' })).toBeVisible({ timeout: 20_000 })
    // Profil har ingen genveje længere (ejeren 16. dec. 2026): Baner ligger på Kampe, og Rangliste står
    // sammen med statistikken (ejeren 28. dec. 2026). "Indstillinger for notifikationer" åbner
    // indstillingerne direkte.
    await expect(page.getByRole('button', { name: /^Rangliste/ })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Genveje' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Rediger profil' })).toHaveCount(0)
    await page.getByRole('button', { name: /Indstillinger for notifikationer/ }).click()
    // De er deres egen side med ens egne svar (ejeren 25. dec. 2026), og tilbage fører til Profil igen.
    await expect(page).toHaveURL(/\/dashboard\/notifikationer\/indstillinger$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Indstillinger' })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('switch', { name: 'Dine kampe og beskeder' })).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Tilbage' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Profil' })).toBeVisible({ timeout: 20_000 })
    // Baner åbnes fra Kampe.
    await page.goto('/dashboard/kampe')
    await page.getByRole('button', { name: 'Baner', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Baner' })).toBeVisible({ timeout: 20_000 })
    // Spil: én vej til 2v2 (ejeren 22. dec. 2026), Americano og Liga.
    await nav.getByRole('button', { name: /Spil/ }).click()
    const chooser = page.getByRole('dialog', { name: 'Hvad vil du spille?' })
    await expect(chooser.getByRole('button', { name: /2v2-kamp/ })).toBeVisible({ timeout: 20_000 })
    await expect(chooser.getByRole('button', { name: /Americano/ })).toBeVisible()
    await expect(chooser.getByRole('button', { name: /Liga/ })).toBeVisible()
    await chooser.getByRole('button', { name: /2v2-kamp/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Hvornår vil du spille?' })).toBeVisible({ timeout: 20_000 })
  })

  test('Spil-valget åbner Americano- og liga-formularen (gemmer intet)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const nav = page.getByRole('navigation', { name: 'Mobil navigation' })
    await page.goto('/dashboard/hjem')
    await nav.getByRole('button', { name: /Spil/ }).click()
    await page.getByRole('dialog', { name: 'Hvad vil du spille?' }).getByRole('button', { name: /Americano/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Hvad vil I spille?' })).toBeVisible({ timeout: 20_000 })
    await page.goto('/dashboard/hjem')
    await nav.getByRole('button', { name: /Spil/ }).click()
    await page.getByRole('dialog', { name: 'Hvad vil du spille?' }).getByRole('button', { name: /Liga/ }).click()
    // Kun admin kan oprette en liga (formularen "Opret liga" aabner); andre lander paa liga-oversigten.
    const ligaCreate = page.getByRole('heading', { level: 1, name: 'Hvad skal ligaen hedde?' })
    const ligaTab = page.getByRole('tab', { name: /^Liga/, selected: true })
    await expect(ligaCreate.or(ligaTab).first()).toBeVisible({ timeout: 20_000 })
  })

  test('Et ark fra bunden lukker, når man trækker det ned (gemmer intet)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/dashboard/hjem')
    await page.getByRole('navigation', { name: 'Mobil navigation' }).getByRole('button', { name: /Spil/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Hvad vil du spille?' })
    await expect(sheet.getByRole('button', { name: /2v2-kamp/ })).toBeVisible({ timeout: 20_000 })
    const dragDown = async (px: number) => {
      // Vent, til arket er gledet på plads.
      await sheet.getByRole('button', { name: 'Annullér' }).click({ trial: true })
      const box = await sheet.boundingBox()
      if (!box) throw new Error('arket er ikke på skærmen')
      await page.mouse.move(box.x + box.width / 2, box.y + 10)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width / 2, box.y + 10 + px, { steps: 12 })
      await page.waitForTimeout(150)
      await page.mouse.up()
    }
    await dragDown(40)
    await expect(sheet).toBeVisible()
    await dragDown(300)
    await expect(sheet).toHaveCount(0)
    await expect(page).toHaveURL(/\/dashboard\/hjem$/)
  })

  test('?spil=1 åbner opret-formularen direkte (gemmer intet)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/dashboard/hjem?spil=1')
    await expect(page.getByRole('heading', { level: 1, name: 'Hvornår vil du spille?' })).toBeVisible({ timeout: 20_000 })
    // Adressen ryddes, saa tilbage-knappen ikke aabner formularen igen.
    await expect(page).toHaveURL(/\/dashboard\/kampe$/)
  })

  test('Opret kamp: trin for trin til overblikket og tilbage igen (gemmer intet)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const step = (name: string) => page.getByRole('heading', { level: 1, name })
    await page.goto('/dashboard/kampe?create=1')
    await expect(step('Hvornår vil du spille?')).toBeVisible({ timeout: 20_000 })
    // En dag om en måned kan vælges.
    await page.getByRole('button', { name: 'Næste måned' }).click()
    await page.getByRole('button', { name: /den 15\./ }).click()
    await page.getByRole('button', { name: 'Næste', exact: true }).click()
    // Er der allerede en åben kamp på det tidspunkt, vises den først.
    const own = page.getByRole('button', { name: 'Lav min egen kamp' })
    await expect(own.or(step('Hvor og med hvem?')).first()).toBeVisible({ timeout: 20_000 })
    if (await own.isVisible()) await own.click()
    await expect(step('Hvor og med hvem?')).toBeVisible()
    await page.getByLabel('Pris pr. person').fill('19')
    await page.getByRole('button', { name: 'Næste', exact: true }).click()
    await expect(step('Sådan ser de andre din kamp')).toBeVisible()
    await expect(page.getByText('19 kr. · MobilePay')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Opret kamp', exact: true })).toBeEnabled()
    await page.goBack()
    await expect(step('Hvor og med hvem?')).toBeVisible()
    await expect(page.getByLabel('Pris pr. person')).toHaveValue('19')
  })

  test('profil-redigering viser blokerede spillere-sektion', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/dashboard')
    await expect(async () => {
      await page.locator('[data-tour="account-menu-btn"]').click()
      await expect(page.locator('[data-tour="account-menu-dropdown"]')).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 20_000 })
    await page.locator('[data-tour="account-menu-profile-btn"]').click()
    await expect(page.getByRole('heading', { name: 'Profil', exact: true })).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: /^Rediger$/i }).first().click()
    await expect(page.locator('[data-tour="blocked-users-section"]')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Blokerede spillere', { exact: true })).toBeVisible()
    // Slet konto: kun kig. Den røde knap virker først, når der står SLET, og testen
    // lukker med Fortryd (testbrugeren er en rigtig konto).
    await page.getByRole('button', { name: 'Slet min konto' }).click()
    const dialog = page.getByRole('dialog', { name: 'Slet din konto?' })
    await expect(dialog).toBeVisible({ timeout: 10_000 })
    await expect(dialog.getByRole('button', { name: 'Slet konto' })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Fortryd' }).click()
    await expect(dialog).toHaveCount(0)
  })
  // Kun kig: testbrugeren er en rigtig konto, så rundturen trykker ikke på noget,
  // der gemmer, sender, tilmelder eller sletter.
  test('rundtur: alle faner åbner uden fejl på mobil og computer', async ({ page }) => {
    test.setTimeout(240_000)
    const pageErrors: string[] = []
    page.on('pageerror', (err) => pageErrors.push(String(err?.message || err).slice(0, 200)))
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.log(`[rundtur] console-fejl på ${page.url()}: ${msg.text().slice(0, 200)}`)
    })
    page.on('response', (res) => {
      if (res.status() >= 400 && /supabase\.co/.test(res.url())) {
        console.log(`[rundtur] HTTP ${res.status()} på ${page.url()}: ${res.request().method()} ${res.url().split('?')[0].slice(0, 160)}`)
      }
    })

    const tabs = [
      '/dashboard/hjem',
      '/dashboard/makkere',
      '/dashboard/kampe',
      '/dashboard/kampe?format=americano',
      '/dashboard/kampe?format=liga',
      '/dashboard/baner',
      '/dashboard/ranking',
      '/dashboard/beskeder',
      '/dashboard/notifikationer',
      '/dashboard/notifikationer/indstillinger',
      '/dashboard/profil',
      '/dashboard/mere',
      '/dashboard/kamp-filter',
      '/dashboard/makker-filter',
    ]
    const sizes = [
      { name: 'mobil', width: 390, height: 844 },
      { name: 'computer', width: 1280, height: 800 },
    ]

    for (const size of sizes) {
      await page.setViewportSize({ width: size.width, height: size.height })
      for (const path of tabs) {
        await test.step(`${size.name} ${path}`, async () => {
          const errorsBefore = pageErrors.length
          await page.goto(path)
          await expect(page.locator('.pm-dash-main').first()).toBeVisible({ timeout: 20_000 })
          await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
          await page.waitForTimeout(800)

          await expect.soft(page.getByText('Noget gik galt'), `${size.name} ${path}: fejlskærm`).toHaveCount(0)
          const textLength = await page.locator('.pm-dash-main').first().evaluate((el) => (el.textContent || '').trim().length)
          expect.soft(textLength, `${size.name} ${path}: tom side`).toBeGreaterThan(20)
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
          expect.soft(overflow, `${size.name} ${path}: siden kan scrolles sidelæns`).toBeLessThanOrEqual(1)
          expect.soft(pageErrors.slice(errorsBefore), `${size.name} ${path}: JavaScript-fejl`).toEqual([])
          console.log(`[rundtur] ok ${size.name} ${path} (tekst ${textLength}, sidelæns ${overflow}px)`)
        })
      }
    }
  })

  test('Kampe: adressen vælger format (genveje til Liga og Americano)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    // Fx "Mine ligaer" på profilen og gamle /dashboard/liga-links.
    await page.goto('/dashboard/kampe?format=liga')
    await expect(page.getByRole('tab', { name: /^Liga/ })).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 })
    await page.goto('/dashboard/kampe?format=americano')
    await expect(page.getByRole('tab', { name: /^Americano/ })).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 })
  })

  test('Hjem → "Opret turnering" åbner Americano-formularen (gemmer intet)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    // Samme adresse som knappen "Opret turnering" på Hjem, når der ingen aktivitet er.
    await page.goto('/dashboard/kampe?format=americano&create=1')
    await expect(page.getByRole('heading', { level: 1, name: 'Hvad vil I spille?' })).toBeVisible({ timeout: 20_000 })
  })
})
