import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Conversation, Message } from '../src/lib/chat'

async function mockApi(page: Page, options: { failSend?: boolean; delaySend?: number; longHistory?: boolean } = {}) {
  const now = '2026-12-11T08:00:00Z'
  const conversations: Conversation[] = [
    { id: 1, title: 'Học cách xây agent', createdAt: now, updatedAt: now },
    { id: 2, title: 'Ý tưởng cuối tuần', createdAt: now, updatedAt: now },
  ]
  let nextMessageId = 3
  const histories: Record<number, Message[]> = {
    1: [
      { id: 1, conversationId: 1, role: 'user', message: 'Mình đang học C#.', sequence: 1, createdAt: now },
      { id: 2, conversationId: 1, role: 'assistant', message: 'Chào bạn! **Cùng học C# nhé.**', sequence: 2, createdAt: now },
    ],
    2: [],
  }
  if (options.longHistory) {
    histories[1] = Array.from({ length: 102 }, (_, index) => ({
      id: index + 1, conversationId: 1, role: index % 2 === 0 ? 'user' : 'assistant',
      message: `Nội dung lịch sử ${index + 1}`, sequence: index + 1, createdAt: now,
    }))
    nextMessageId = 103
  }
  let failed = false
  let sendCount = 0
  await page.route('**/api/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    const respond = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (url.pathname === '/api/conversations') {
      if (request.method() === 'POST') {
        const item = { id: conversations.length + 1, title: request.postDataJSON().title, createdAt: now, updatedAt: now }
        conversations.push(item)
        histories[item.id] = []
        return respond(item, 201)
      }
      const skip = Number(url.searchParams.get('skip') || 0)
      return respond(conversations.slice(skip, skip + 20))
    }
    const match = url.pathname.match(/^\/api\/conversations\/(\d+)\/messages(?:\/(\d+)\/retry)?$/)
    if (!match) return respond({ detail: 'Not found' }, 404)
    const id = Number(match[1])
    const history = histories[id]
    if (request.method() === 'GET') {
      const after = Number(url.searchParams.get('afterSequence') || 0)
      return respond(history.filter(message => message.sequence > after).slice(0, 100))
    }
    const retry = Boolean(match[2])
    const user: Message = retry ? history.at(-1)! : {
      id: nextMessageId++, conversationId: id, role: 'user',
      message: request.postDataJSON().message, sequence: history.length + 1, createdAt: now,
    }
    if (!retry) { history.push(user); sendCount++ }
    if (options.delaySend) await new Promise(resolve => setTimeout(resolve, options.delaySend))
    if (options.failSend && !failed) {
      failed = true
      return respond({ detail: 'Ollama đang tạm thời không khả dụng.' }, 502)
    }
    const assistant: Message = {
      id: nextMessageId++, conversationId: id, role: 'assistant',
      message: 'Mình đã đọc lịch sử. Cùng tiếp tục nhé!', sequence: user.sequence + 1, createdAt: now,
    }
    history.push(assistant)
    return respond({ userMessage: user, assistantMessage: assistant, historyTruncated: false }, retry ? 200 : 201)
  })
  return { histories, getSendCount: () => sendCount }
}

test('loads conversation list and persisted Markdown history', async ({ page }) => {
  await mockApi(page)
  await page.goto('/')
  await page.getByRole('button', { name: /Học cách xây agent/ }).click()
  await expect(page.getByRole('heading', { name: 'Học cách xây agent' })).toBeVisible()
  await expect(page.getByText('Mình đang học C#.')).toBeVisible()
  await expect(page.locator('.message-content strong')).toHaveText('Cùng học C# nhé.')
})

test('creates a conversation and sends exactly once', async ({ page }) => {
  const api = await mockApi(page, { delaySend: 400 })
  await page.goto('/')
  await page.getByLabel('Tin nhắn cho trợ lý').fill('Xin chào, mình là Khánh.')
  await page.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Gửi tin nhắn', exact: true })).toBeDisabled()
  await expect(page.getByText('Mình đã đọc lịch sử. Cùng tiếp tục nhé!')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Xin chào, mình là Khánh.' })).toBeVisible()
  expect(api.getSendCount()).toBe(1)
  expect(api.histories[3]).toHaveLength(2)
})

test('failed send recovers saved user and retries without duplication', async ({ page }) => {
  const api = await mockApi(page, { failSend: true })
  await page.goto('/')
  await page.getByLabel('Tin nhắn cho trợ lý').fill('Nhớ giúp mình tên Khánh.')
  await page.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Ollama đang tạm thời không khả dụng.')
  await expect(page.getByText('Tin nhắn đã được lưu, chưa có câu trả lời.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Gửi tin nhắn', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click()
  await expect(page.getByText('Mình đã đọc lịch sử. Cùng tiếp tục nhé!')).toBeVisible()
  expect(api.getSendCount()).toBe(1)
  expect(api.histories[3].filter(message => message.role === 'user')).toHaveLength(1)
})

test('loads all history pages instead of stopping at 100 messages', async ({ page }) => {
  await mockApi(page, { longHistory: true })
  await page.goto('/')
  await page.getByRole('button', { name: /Học cách xây agent/ }).click()
  await expect(page.locator('.message')).toHaveCount(102)
  await expect(page.getByText('Nội dung lịch sử 102', { exact: true })).toBeVisible()
})

test('switching conversation during inference does not leak messages into another chat', async ({ page }) => {
  await mockApi(page, { delaySend: 1000 })
  await page.goto('/')
  await page.getByLabel('Tin nhắn cho trợ lý').fill('Tin mới đang xử lý')
  await page.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  await expect(page.getByText('Trợ lý đang suy nghĩ')).toBeVisible()
  await page.getByRole('button', { name: /Học cách xây agent/ }).click()
  await expect(page.getByText('Mình đang học C#.')).toBeVisible()
  await expect(page.getByText('Trợ lý đang trả lời một cuộc trò chuyện khác.', { exact: false })).toHaveCount(0)
  await expect(page.getByText('Mình đã đọc lịch sử. Cùng tiếp tục nhé!')).toHaveCount(0)
  await page.getByRole('button', { name: /Tin mới đang xử lý/ }).click()
  await expect(page.getByText('Mình đã đọc lịch sử. Cùng tiếp tục nhé!')).toBeVisible()
})

test('mobile sidebar works and the page fits the viewport', async ({ page }) => {
  await mockApi(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Mở lịch sử' }).click()
  await page.getByRole('button', { name: /Học cách xây agent/ }).click()
  await expect(page.getByRole('heading', { name: 'Học cách xây agent' })).toBeVisible()
  await expect(page.getByText('Mình đang học C#.')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: 'test-results/chat-mobile.png', fullPage: true })
})

test('Enter sends while Shift+Enter inserts a newline', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/')
  const input = page.getByLabel('Tin nhắn cho trợ lý')
  await input.fill('Dòng đầu')
  await input.press('Shift+Enter')
  await input.pressSequentially('Dòng sau')
  await expect(input).toHaveValue('Dòng đầu\nDòng sau')
  await input.press('Enter')
  await expect(page.getByText('Mình đã đọc lịch sử. Cùng tiếp tục nhé!')).toBeVisible()
  expect(api.histories[3][0].message).toBe('Dòng đầu\nDòng sau')
})

test('shows API unavailability and can reload list', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({
    status: 503, contentType: 'application/json', body: JSON.stringify({ detail: 'Backend chưa sẵn sàng.' }),
  }))
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Backend chưa sẵn sàng.')
  await expect(page.getByRole('button', { name: 'Thử tải lại' })).toBeVisible()
})

test('captures desktop welcome', async ({ page }) => {
  await mockApi(page)
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/')
  await expect(page.getByRole('button', { name: /Học cách xây agent/ })).toBeVisible()
  await page.screenshot({ path: 'test-results/chat-desktop.png', fullPage: true })
})
