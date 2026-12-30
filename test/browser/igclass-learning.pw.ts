import { expect, test, type BrowserContext } from '@playwright/test'
import { answerVisibleQuestion, loginAsAdmin, waitForHydration } from './helpers'

/**
 * Igclass learning flow browser e2e: subject question dialog, past-paper quiz
 * submission (including the answered-count regression), and the records /
 * mistake-book pages.
 */

test.describe('igclass learning', () => {
  let adminContext: BrowserContext

  test.beforeAll(async ({ browser }) => {
    adminContext = await browser.newContext()
    await loginAsAdmin(adminContext)
  })

  test.afterAll(async () => {
    await adminContext.close()
  })

  test('subject page filter and item dialog render a question', async ({ browser }) => {
    const guestContext = await browser.newContext()
    const page = await guestContext.newPage()
    const subjectsRes = await guestContext.request.get('/api/igclass/subjects')
    expect(subjectsRes.ok()).toBeTruthy()
    const { subjects } = await subjectsRes.json() as { subjects: Array<{ slug: string, itemCount: number }> }
    const subject = subjects.find(entry => entry.itemCount > 0)
    expect(subject, 'seeded subject with items should exist').toBeTruthy()

    // Light list API is paginated and keeps the big payload out of the list.
    const pageRes = await guestContext.request.get(`/api/igclass/subjects/${subject!.slug}?light=1&page=1&limit=60`)
    expect(pageRes.ok()).toBeTruthy()
    const pageBody = await pageRes.json() as {
      items: Array<{ payload?: Record<string, unknown> }>
      total: number
      counts: Record<string, number>
      page: number
      limit: number
      hasMore: boolean
    }
    expect(pageBody.page).toBe(1)
    expect(pageBody.limit).toBe(60)
    expect(pageBody.items.length).toBeLessThanOrEqual(60)
    expect(pageBody.total).toBeGreaterThan(0)
    if (subject!.itemCount) expect(pageBody.total).toBe(subject!.itemCount)
    expect(pageBody.counts.all).toBe(pageBody.total)
    expect(pageBody.items.every(item => !item.payload || Object.keys(item.payload).length === 0)).toBeTruthy()
    expect(pageBody.hasMore).toBe(pageBody.total > pageBody.items.length)

    await page.goto(`/subject/${subject!.slug}`)
    await waitForHydration(page)

    const card = page.locator('button:has(h3)').first()
    await expect(card).toBeVisible()
    const initialCards = await page.locator('button:has(h3)').count()
    if (pageBody.hasMore) {
      const loadMore = page.getByRole('button', { name: 'Load more' })
      await expect(loadMore).toBeVisible()
      await loadMore.click()
      await expect(page.locator('button:has(h3)')).toHaveCount(initialCards + pageBody.limit, { timeout: 30_000 })
    }
    await card.click()

    const dialog = page.getByRole('dialog').first()
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('.igclass-question')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Submit' })).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await guestContext.close()
  })

  test('past-paper quiz submits and keeps the answered count accurate', async () => {
    const page = await adminContext.newPage()

    const papersRes = await adminContext.request.get('/api/igclass/papers')
    expect(papersRes.ok()).toBeTruthy()
    const { papers } = await papersRes.json() as { papers: Array<{ id: string, subjectSlug: string, questionCount: number }> }
    const paper = papers.find(entry => entry.subjectSlug === 'gesp-python' && entry.questionCount >= 5)
      ?? papers.find(entry => entry.questionCount >= 5)
    expect(paper, 'seeded past paper should exist').toBeTruthy()

    await page.goto(`/paper/${paper!.id}`)
    await waitForHydration(page)
    await page.getByRole('button', { name: 'Start quiz' }).click()

    const activeQuestion = page.locator('.igclass-question:visible').first()
    await expect(activeQuestion).toBeVisible()
    await answerVisibleQuestion(activeQuestion)

    const answered = page.getByText(/Answered \d+ \/ \d+/).first()
    await expect(answered).toHaveText(/Answered 1 \/ \d+/)

    await page.getByRole('button', { name: 'Submit', exact: true }).filter({ visible: true }).first().click()
    await page.getByRole('button', { name: 'Submit quiz' }).click()

    await expect(page.getByText('Quiz result')).toBeVisible({ timeout: 30_000 })
    // Unanswered questions are scored as incorrect but must stay unanswered.
    await expect(answered).toHaveText(/Answered 1 \/ \d+/)
    await page.close()
  })

  test('records and mistake book show the learner data', async () => {
    // Make sure the admin has at least one wrong attempt (fresh CI databases
    // start without any progress rows for the seeded admin).
    const papersRes = await adminContext.request.get('/api/igclass/papers')
    const { papers } = await papersRes.json() as { papers: Array<{ id: string, subjectSlug: string, questionCount: number }> }
    const paper = papers.find(entry => entry.subjectSlug === 'gesp-python' && entry.questionCount >= 5)
      ?? papers.find(entry => entry.questionCount >= 5)
    expect(paper, 'seeded past paper should exist').toBeTruthy()
    const paperRes = await adminContext.request.get(`/api/igclass/papers/${paper!.id}`)
    const paperBody = await paperRes.json() as { items: Array<{ id: number, type: string, category?: string }> }
    const question = paperBody.items.find(item => item.type === 'single_choice')
    expect(question, 'paper should contain a single-choice question').toBeTruthy()

    let wrongRecorded = false
    for (const option of [0, 1, 2, 3]) {
      const answerRes = await adminContext.request.post('/api/igclass/answer', {
        data: { itemId: question!.id, answer: [option] }
      })
      if (!answerRes.ok()) continue
      const result = await answerRes.json() as { correct?: boolean, recorded?: boolean }
      if (result.recorded && result.correct === false) {
        wrongRecorded = true
        break
      }
    }
    expect(wrongRecorded, 'a wrong option should be recorded in the mistake book').toBeTruthy()

    const page = await adminContext.newPage()
    await page.goto('/records')
    await waitForHydration(page)
    await expect(page.getByRole('heading', { name: 'My learning' })).toBeVisible()
    await expect(page.getByText('Knowledge points learned')).toBeVisible()
    await expect(page.getByText('Sign in to view your learning records')).toHaveCount(0)
    await expect(page.getByText('Last studied')).toBeVisible()
    // Each summary card shows the value once and a clean label (regression:
    // the knowledge-points card used to duplicate the count in its label).
    const statCards = page.locator('.grid.sm\\:grid-cols-3 > div')
    await expect(statCards).toHaveCount(3)
    for (let i = 0; i < 3; i++) {
      await expect(statCards.nth(i).locator('div').first()).toHaveText(/^\d+$/)
    }
    await expect(statCards.nth(2)).toContainText('Knowledge points')
    expect(await page.locator('button:has(h3)').count()).toBeGreaterThan(0)

    await page.goto('/mistakes')
    await waitForHydration(page)
    await expect(page.getByRole('heading', { name: 'Mistake book' })).toBeVisible()
    await expect(page.getByText(/[1-9]\d* to review/).first()).toBeVisible()
    await expect(page.getByText('Sign in to have wrong answers recorded automatically')).toHaveCount(0)
    await page.close()
  })

  test('admin usage report and module-contributed menu entry work from host extension points', async () => {
    const page = await adminContext.newPage()
    await page.goto('/dashboard/report')
    await waitForHydration(page)
    await expect(page.getByRole('heading', { name: 'IGClass Report' })).toBeVisible()

    await page.goto('/')
    await waitForHydration(page)
    await page.locator('.app-user-menu-btn').first().click()
    await expect(page.getByRole('menuitem', { name: 'Paper check' })).toBeVisible()
    await page.close()
  })
})
