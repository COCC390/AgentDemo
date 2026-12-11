import { expect, test } from '@playwright/test'
import type { Conversation } from '../src/lib/chat'

test('reads real PostgreSQL conversations through the Vite API proxy', async ({ page, request }) => {
  test.skip(process.env.LIVE_API_TESTS !== '1', 'Run explicitly with the local backend and database available.')
  const response = await request.get('/api/conversations?skip=0&take=20')
  expect(response.status()).toBe(200)
  const conversations: Conversation[] = await response.json()
  await page.goto('/')
  if (conversations.length > 0) {
    const first = conversations[0]
    await page.getByRole('button').filter({ hasText: first.title }).first().click()
    await expect(page.getByRole('heading', { name: first.title, exact: true })).toBeVisible()
    await expect(page.getByText('Đang tải cuộc trò chuyện…')).toHaveCount(0)
    await expect(page.getByText('Chưa tải được lịch sử')).toHaveCount(0)
    const history = await request.get(`/api/conversations/${first.id}/messages?take=100`)
    expect(history.status()).toBe(200)
    const messages = await history.json()
    if (messages.length > 0) await expect(page.locator('.message').first()).toContainText(messages[0].message)
  } else {
    await expect(page.getByText('Mọi ý tưởng bắt đầu')).toBeVisible()
  }
  await page.screenshot({ path: 'test-results/chat-live-api.png', fullPage: true })
})
