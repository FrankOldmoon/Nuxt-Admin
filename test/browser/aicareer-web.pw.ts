import { expect, test, type BrowserContext } from '@playwright/test'

/**
 * AI Career web e2e.
 *
 * Expects a running app with the `aicareer` module enabled and seeded data
 * (`ENABLED_MODULES=aicareer pnpm dev`). Checks use the `/zh-CN` locale prefix
 * because the app's default locale is English. Logged-in checks sign in as the
 * seeded admin through the API; when CAPTCHA is enabled for login those checks
 * are skipped (pass E2E_SESSION_COOKIE or disable security.captchaEnabled).
 *
 *   E2E_BASE_URL=http://localhost:3000 pnpm exec playwright test test/browser/aicareer-web.pw.ts
 */
async function signIn(context: BrowserContext): Promise<boolean> {
  const session = process.env.E2E_SESSION_COOKIE
  if (session) {
    await context.addCookies([{
      name: 'session',
      value: session,
      url: process.env.E2E_BASE_URL || 'http://localhost:3000'
    }])
    return true
  }
  const login = await context.request.post('/api/auth/login', {
    data: { identifier: 'admin@example.com', password: 'Admin@123' }
  })
  return login.ok()
}

test.describe('AI Career · guest pages', () => {
  test('home, assessment list, detail, occupations and share fallback', async ({ page }) => {
    await page.goto('/zh-CN/aicareer')
    await expect(page.getByRole('heading', { name: '欢迎来到 AI Career' })).toBeVisible()
    await expect(page.getByRole('link', { name: '测评中心' }).first()).toBeVisible()

    await page.getByRole('link', { name: '浏览测评中心' }).click()
    await expect(page).toHaveURL(/\/aicareer\/assessments$/)
    await expect(page.getByRole('heading', { name: '测评中心' })).toBeVisible()
    await expect(page.getByLabel('搜索测评')).toBeVisible()
    await expect(page.getByLabel('测评排序方式')).toBeVisible()

    const firstCard = page.locator('a[href*="/aicareer/assessments/"]').first()
    await expect(firstCard).toBeVisible()
    await firstCard.click()
    await expect(page).toHaveURL(/\/aicareer\/assessments\/\d+$/)
    await expect(page.getByText('返回测评中心')).toBeVisible()
    await expect(page.getByText('专业性说明与数据告知')).toBeVisible()

    await page.goto('/zh-CN/aicareer/occupations')
    await expect(page.getByRole('heading', { name: '职业探索' })).toBeVisible()
    await expect(page.getByLabel('搜索职业')).toBeVisible()
    await expect(page.getByLabel('按职业类别筛选')).toBeVisible()

    await page.goto('/zh-CN/aicareer/share/invalid-token-1234567890')
    await expect(page.getByText('分享页面不可用')).toBeVisible()
  })
})

test.describe('AI Career · logged-in pages', () => {
  test('SSR renders personalized dashboard and account pages', async ({ page, context }) => {
    const loggedIn = await signIn(context)
    test.skip(!loggedIn, 'Admin login requires CAPTCHA disabled or E2E_SESSION_COOKIE')

    await page.goto('/zh-CN/aicareer')
    await expect(page).not.toHaveURL(/\/login/)
    await expect(page.getByRole('heading', { name: /你好，/ })).toBeVisible()
    await expect(page.getByText('今日成长任务')).toBeVisible()

    await page.goto('/zh-CN/aicareer/mine')
    await expect(page.getByText('数据与账号')).toBeVisible()
    await expect(page.getByRole('link', { name: '个人资料与隐私授权' })).toBeVisible()

    await page.goto('/zh-CN/aicareer/reports')
    await expect(page.getByRole('heading', { name: '综合成长档案' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '能力与兴趣趋势' })).toBeVisible()

    await page.goto('/zh-CN/aicareer/profile')
    await expect(page.getByRole('heading', { name: '个人生涯档案' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '隐私与 AI 数据处理授权' })).toBeVisible()

    // Invalid session id degrades to an error message instead of crashing.
    await page.goto('/zh-CN/aicareer/quiz/999999')
    await expect(page.getByText(/测评会话不存在|加载测评失败|请先登录|登录状态已失效/)).toBeVisible()
  })
})
