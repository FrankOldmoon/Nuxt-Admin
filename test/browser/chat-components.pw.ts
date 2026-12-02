import { expect, test } from '@playwright/test'

/**
 * Full chat component path: model reply → interactive table → detail dialog.
 * Editing is covered by the unit/permission tests and the manual browser run;
 * this spec keeps the critical read/interaction path in CI-friendly form.
 */
test.describe('SMS chat components', () => {
  test('renders the student table from a plain query and opens the detail dialog', async ({ page, context }) => {
    const session = process.env.E2E_SESSION_COOKIE
    if (session) {
      await context.addCookies([{
        name: 'session',
        value: session,
        url: process.env.E2E_BASE_URL || 'http://localhost:3000'
      }])
    } else {
      // `context.request` shares the cookie jar with the browser context, so
      // the session survives page.goto. CAPTCHA must be disabled.
      const login = await context.request.post('/api/auth/login', {
        data: { identifier: 'admin@example.com', password: 'Admin@123' }
      })
      expect(login.ok(), 'Chat fixture admin should sign in').toBe(true)
    }

    await page.goto('/sms/chat')
    const composer = page.getByPlaceholder(/Describe what you need/i)
    await page.waitForFunction(() => {
      const app = document.getElementById('__nuxt') as (HTMLElement & { __vue_app__?: { config: { globalProperties: { $nuxt?: { isHydrating: boolean } } } } }) | null
      return app?.__vue_app__?.config.globalProperties.$nuxt?.isHydrating === false
    })
    await composer.fill('查询所有学生')
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeEnabled()
    await composer.press('Enter')
    await expect(page.getByText('查询所有学生').first()).toBeVisible()

    // A read query without a model component block still gets the default table.
    const table = page.locator('table').first()
    await expect(table.getByText('Alice Chen')).toBeVisible()

    // Toolbar from the interactive component, not the static result card.
    await expect(page.getByPlaceholder('Search by name or student number')).toBeVisible()
    await expect(page.getByLabel('Sort field')).toBeVisible()

    await table.getByRole('button', { name: 'Alice Chen' }).click()
    await expect(page).toHaveURL(/profile=students[.]\d+/)
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Alice Chen' })).toBeVisible()

    const document = await context.request.get(page.url())
    expect(document.ok()).toBe(true)
    const profileHeading = await page.evaluate(html => {
      const markup = new DOMParser().parseFromString(html, 'text/html')
      return Array.from(markup.querySelectorAll('[role="dialog"] h2')).map(h => h.textContent?.trim())
    }, await document.text())
    expect(profileHeading).toContain('Alice Chen')
  })
})
