import { expect, test, type BrowserContext } from '@playwright/test'
import {
  ADMIN_IDENTIFIER,
  ADMIN_PASSWORD,
  answerVisibleQuestion,
  ensurePaidCourse,
  findEmbeddedQuestionChapter,
  flattenDocs,
  getGroups,
  loginAsAdmin,
  waitForHydration
} from './helpers'

/**
 * Doc reader browser e2e: course catalogue → chapter reader → embedded
 * past-paper question, the paid-course chapter lock, and the login form.
 *
 * Expects an app running with the doc + igclass modules enabled and seeded:
 *   ENABLED_MODULES=doc,igclass DOC_ENABLED=true IGCLASS_ENABLED=true pnpm dev
 *   pnpm test:browser
 */
test.describe('doc reader', () => {
  // One admin login for the whole file keeps the login rate limit in mind.
  let adminContext: BrowserContext

  test.beforeAll(async ({ browser }) => {
    adminContext = await browser.newContext()
    await loginAsAdmin(adminContext)
  })

  test.afterAll(async () => {
    await adminContext.close()
  })

  test('catalogue card opens the reader and page navigation advances', async ({ page }) => {
    await page.goto('/')
    await waitForHydration(page)

    const firstCard = page.locator('article').first()
    await expect(firstCard).toBeVisible()
    await firstCard.click()
    await expect(page).toHaveURL(/\/doc\/\d+\/\d+/)

    const pageIndicator = page.getByText(/Page \d+ \/ \d+/).first()
    await expect(pageIndicator).toBeVisible()
    const before = (await pageIndicator.innerText()).trim()

    const next = page.locator('button:has-text("Next page"):not([disabled])').first()
    await expect(next).toBeVisible()
    await next.click()
    await expect.poll(async () => (await pageIndicator.innerText()).trim()).not.toBe(before)
  })

  test('embedded past-paper question can be answered inside the reader', async () => {
    const page = await adminContext.newPage()

    const docs = flattenDocs(await getGroups(adminContext.request))
    expect(docs.length, 'seeded courses should exist').toBeGreaterThan(0)
    const doc = docs.find(entry => /0580/i.test(entry.title)) ?? docs.find(entry => entry.sectionCount >= 8) ?? docs[0]!
    const chapter = await findEmbeddedQuestionChapter(adminContext.request, doc.id)
    expect(chapter, 'course should contain an embedded question').toBeTruthy()

    await page.goto(`/doc/${doc.id}/${chapter!.sectionId}`)
    await waitForHydration(page)

    for (let i = 0; i < 30; i++) {
      if (await page.locator('.doc-embed-question:visible').count()) break
      const next = page.locator('button:has-text("Next page"):not([disabled])').first()
      if (!(await next.count())) break
      await next.click()
      await page.waitForTimeout(350)
    }

    const embed = page.locator('.doc-embed-question:visible').first()
    await expect(embed).toBeVisible({ timeout: 15_000 })
    await expect(embed.locator('.igclass-question')).toBeVisible()

    // The admin account may already have an attempt for this question, in
    // which case the embed opens in review mode (Reset instead of Submit).
    if (!(await embed.getByRole('button', { name: 'Submit' }).count())) {
      const reset = embed.getByRole('button', { name: 'Reset' })
      await expect(reset).toBeVisible()
      await reset.click()
      await page.waitForTimeout(300)
    }

    await answerVisibleQuestion(embed)
    const submit = embed.getByRole('button', { name: 'Submit' })
    await expect(submit).toBeEnabled()
    await submit.click()

    await expect(embed.getByText(/Mark scheme|Correct answer|Incorrect/i).first()).toBeVisible({ timeout: 20_000 })
    await page.close()
  })

  test('paid course chapter is locked for visitors', async ({ browser }) => {
    const paid = await ensurePaidCourse(adminContext)

    const guestContext = await browser.newContext()
    const apiRes = await guestContext.request.get(`/api/doc/doc/${paid.docId}/${paid.lockedSectionId}`)
    expect(apiRes.ok()).toBeTruthy()
    const body = await apiRes.json() as { section?: { locked?: boolean, content?: unknown } }
    expect(body.section?.locked).toBe(true)
    expect(body.section?.content).toBeNull()

    const page = await guestContext.newPage()
    await page.goto(`/doc/${paid.docId}/${paid.lockedSectionId}`)
    await waitForHydration(page)
    await expect(page.getByText('This chapter is locked')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Sign in to buy' })).toBeVisible()
    await guestContext.close()
  })
})

test.describe('authentication', () => {
  test('admin signs in through the login form', async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.goto('/login')
    await waitForHydration(page)

    await page.locator('input[name="identifier"]').fill(ADMIN_IDENTIFIER)
    await page.locator('input[name="password"]').fill(ADMIN_PASSWORD)

    // Dev servers auto-fill the captcha from the API's devText; CI disables it.
    const captcha = page.locator('input[name="captcha"]')
    if (await captcha.count()) {
      await expect.poll(async () => await captcha.inputValue().catch(() => ''), { timeout: 10_000 }).not.toBe('')
    }

    await page.getByRole('button', { name: /^Sign in$/ }).click()
    await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 })
    await expect(page.getByText('Administrator').first()).toBeVisible({ timeout: 20_000 })
    const cookies = await context.cookies()
    expect(cookies.some(cookie => cookie.name === 'session')).toBeTruthy()
    await context.close()
  })
})
