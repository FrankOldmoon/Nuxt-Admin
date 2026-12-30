import { expect, type APIRequestContext, type BrowserContext, type Locator, type Page } from '@playwright/test'

export const ADMIN_IDENTIFIER = process.env.E2E_ADMIN_IDENTIFIER || 'admin'
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || 'Admin@123'

export interface DocCard {
  id: number
  title: string
  slug: string
  firstSectionId: number | null
  sectionCount: number
}

export interface DocGroup {
  id: number
  name: string
  slug: string
  docs: DocCard[]
}

/** Wait until Nuxt has hydrated the page so click handlers are attached. */
export async function waitForHydration(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const app = document.getElementById('__nuxt') as (HTMLElement & {
      __vue_app__?: { config: { globalProperties: { $nuxt?: { isHydrating: boolean } } } }
    }) | null
    return app?.__vue_app__?.config?.globalProperties?.$nuxt?.isHydrating === false
  }, { timeout: 30_000 }).catch(() => {})
}

/**
 * Sign the browser context in as the seeded admin.
 *
 * Prefers an explicit E2E_SESSION_COOKIE; otherwise POSTs /api/auth/login.
 * Captcha is disabled in CI. On a dev server the API returns `devText`, which
 * is reused so the API login also works there.
 */
export async function loginAsAdmin(context: BrowserContext): Promise<void> {
  const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000'
  const session = process.env.E2E_SESSION_COOKIE
  if (session) {
    await context.addCookies([{ name: 'session', value: session, url: baseURL }])
    return
  }
  const captchaRes = await context.request.get('/api/auth/captcha')
  const captcha = captchaRes.ok()
    ? await captchaRes.json().catch(() => null) as { id?: string, devText?: string } | null
    : null
  const data: Record<string, string> = {
    identifier: ADMIN_IDENTIFIER,
    password: ADMIN_PASSWORD
  }
  if (captcha?.id && captcha.devText) {
    data.captchaId = captcha.id
    data.captchaText = captcha.devText
  }
  const res = await context.request.post('/api/auth/login', { data })
  expect(res.ok(), `admin login failed with HTTP ${res.status()}`).toBeTruthy()
}

export async function getGroups(request: APIRequestContext): Promise<DocGroup[]> {
  const res = await request.get('/api/doc/groups')
  expect(res.ok(), `GET /api/doc/groups failed with HTTP ${res.status()}`).toBeTruthy()
  return await res.json() as DocGroup[]
}

export function flattenDocs(groups: DocGroup[]): DocCard[] {
  return groups.flatMap(group => group.docs ?? [])
}

interface OutlineNode {
  id: number
  title?: string
  children?: OutlineNode[]
}

export async function getDocOutline(request: APIRequestContext, docId: number): Promise<{ sections: OutlineNode[] }> {
  const res = await request.get(`/api/doc/doc/${docId}`)
  expect(res.ok(), `GET /api/doc/doc/${docId} failed with HTTP ${res.status()}`).toBeTruthy()
  return await res.json() as { sections: OutlineNode[] }
}

/** Collect every section id of a document in outline order. */
export function flattenSectionIds(nodes: OutlineNode[] | undefined): number[] {
  const ids: number[] = []
  const walk = (list: OutlineNode[] | undefined) => {
    for (const node of list ?? []) {
      ids.push(node.id)
      walk(node.children)
    }
  }
  walk(nodes)
  return ids
}

export interface EmbeddedChapter {
  sectionId: number
  title: string
  code: string
  type: string
}

interface ChapterQuestionsNode {
  sectionId: number
  title: string
  codes?: string[]
  locked?: boolean
  children?: ChapterQuestionsNode[]
}

/**
 * Find an unlocked chapter of a course whose embedded question is one of the
 * simple interactive types our reader test can drive through the UI.
 */
export async function findEmbeddedQuestionChapter(
  request: APIRequestContext,
  docId: number
): Promise<EmbeddedChapter | null> {
  const res = await request.get(`/api/doc/doc/${docId}/questions`)
  if (!res.ok()) return null
  const { chapters } = await res.json() as { chapters: ChapterQuestionsNode[] }
  const candidates: Array<{ sectionId: number, title: string, codes: string[] }> = []
  const walk = (nodes: ChapterQuestionsNode[] | undefined) => {
    for (const node of nodes ?? []) {
      if (!node.locked && Array.isArray(node.codes) && node.codes.length) {
        candidates.push({ sectionId: node.sectionId, title: node.title, codes: node.codes })
      }
      walk(node.children)
    }
  }
  walk(chapters)

  const simpleTypes = new Set(['fill', 'single_choice', 'select', 'true_false', 'short-answer'])
  for (const chapter of candidates.slice(0, 10)) {
    for (const code of chapter.codes.slice(0, 3)) {
      const composed = await request.post('/api/igclass/compose', { data: { codes: [code] } })
      if (!composed.ok()) continue
      const body = await composed.json() as { items?: Array<{ type?: string }> }
      const type = String(body.items?.[0]?.type ?? '')
      if (simpleTypes.has(type)) {
        return { sectionId: chapter.sectionId, title: chapter.title, code, type }
      }
    }
  }
  const first = candidates[0]
  return first ? { sectionId: first.sectionId, title: first.title, code: first.codes[0]!, type: 'unknown' } : null
}

export interface PaidCourseFixture {
  docId: number
  lockedSectionId: number
}

interface CoursePriceRow {
  docId: number
  priceCents: number
  isFree: boolean
  sectionCount: number
}

async function listCourseAccess(request: APIRequestContext): Promise<CoursePriceRow[]> {
  const res = await request.get('/api/igclass/courses')
  expect(res.ok(), `GET /api/igclass/courses failed with HTTP ${res.status()}`).toBeTruthy()
  const body = await res.json() as { courses?: CoursePriceRow[] }
  return body.courses ?? []
}

/**
 * Ensure there is a paid course and return one locked chapter of it.
 *
 * Fresh databases have no `igclass_course_prices` rows (every course is free),
 * so the test seeds one price row through the admin CRUD endpoint when needed.
 * Call this with an admin-authenticated context.
 */
export async function ensurePaidCourse(context: BrowserContext): Promise<PaidCourseFixture> {
  let courses = await listCourseAccess(context.request)
  let paid = courses.find(course => !course.isFree && course.priceCents > 0 && course.sectionCount > 5)

  if (!paid) {
    const docs = flattenDocs(await getGroups(context.request))
    const doc = docs.find(entry => entry.sectionCount >= 8) ?? docs[0]
    expect(doc, 'at least one seeded course is required for the paywall test').toBeTruthy()
    const create = await context.request.post('/api/dashboard/data/coursePrices', {
      data: {
        docId: doc!.id,
        originalPriceCents: 99900,
        priceCents: 49900,
        currency: 'cny',
        note: 'browser e2e paywall fixture'
      }
    })
    if (!create.ok()) {
      // A zero-priced row may already exist for this course (still "free");
      // reuse it instead of creating a duplicate.
      const listRes = await context.request.get('/api/dashboard/data/coursePrices?page=1&pageSize=500')
      const listBody = listRes.ok() ? await listRes.json() as { items?: Array<{ id: number, docId: number }> } : {}
      const row = (listBody.items ?? []).find(entry => Number(entry.docId) === doc!.id)
      expect(row, `creating a course price failed with HTTP ${create.status()} and no existing row was found`).toBeTruthy()
      const update = await context.request.put(`/api/dashboard/data/coursePrices/${row!.id}`, {
        data: { originalPriceCents: 99900, priceCents: 49900, currency: 'cny' }
      })
      expect(update.ok(), `updating the course price failed with HTTP ${update.status()}`).toBeTruthy()
    }
    courses = await listCourseAccess(context.request)
    paid = courses.find(course => course.docId === doc!.id)
  }
  expect(paid, 'a paid course fixture should exist').toBeTruthy()

  const accessRes = await context.request.get(`/api/igclass/courses/${paid!.docId}/access`)
  expect(accessRes.ok()).toBeTruthy()
  const access = await accessRes.json() as { previewSectionIds?: number[] }
  const preview = new Set(access.previewSectionIds ?? [])
  const outline = await getDocOutline(context.request, paid!.docId)
  const lockedSectionId = flattenSectionIds(outline.sections).find(id => !preview.has(id))
  expect(lockedSectionId, 'paid course should have a locked chapter').toBeTruthy()
  return { docId: paid!.docId, lockedSectionId: lockedSectionId! }
}

/** Pick the first visible multiple-choice option, or fill all text inputs. */
export async function answerVisibleQuestion(scope: Page | Locator): Promise<void> {
  const options = scope.locator('button.w-full.rounded-xl:visible')
  if (await options.count()) {
    await options.first().click()
    return
  }
  const inputs = scope.locator('input:not([type=hidden]):not([disabled]), textarea:not([disabled])')
  const count = await inputs.count()
  for (let i = 0; i < count; i++) {
    await inputs.nth(i).fill('1')
  }
}
