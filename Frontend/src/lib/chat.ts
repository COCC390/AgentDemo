import { ApiError, requestJson } from './api'

export interface Conversation {
  id: number
  title: string
  createdAt: string
  updatedAt: string
}

export interface Message {
  id: number
  conversationId: number
  role: 'user' | 'assistant'
  message: string
  sequence: number
  createdAt: string
}

export interface ChatReply {
  userMessage: Message
  assistantMessage: Message
  historyTruncated: boolean
}

export const conversationPage = (skip = 0, signal?: AbortSignal) =>
  requestJson<Conversation[]>(`/conversations?skip=${skip}&take=20`, { signal })

export const createConversation = (title: string) =>
  requestJson<Conversation>('/conversations', { method: 'POST', body: { title } })

export const sendMessage = (id: number, message: string) =>
  requestJson<ChatReply>(`/conversations/${id}/messages`, { method: 'POST', body: { message } })

export const retryMessage = (id: number, messageId: number) =>
  requestJson<ChatReply>(`/conversations/${id}/messages/${messageId}/retry`, { method: 'POST' })

export async function conversationMessages(id: number, signal?: AbortSignal): Promise<Message[]> {
  const result: Message[] = []
  let sequence = 0
  while (true) {
    const page = await requestJson<Message[]>(
      `/conversations/${id}/messages?afterSequence=${sequence}&take=100`, { signal })
    result.push(...page)
    if (page.length < 100) return result
    const next = page[page.length - 1].sequence
    if (next <= sequence) throw new Error('Lịch sử trả về không đúng thứ tự.')
    sequence = next
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.details && typeof error.details === 'object') {
      const details = error.details as { detail?: string; title?: string; errors?: Record<string, string[]> }
      if (details.detail) return details.detail
      if (details.errors) return Object.values(details.errors).flat().join(' ')
      if (details.title) return details.title
    }
    return `Không thể xử lý yêu cầu (HTTP ${error.status}). Kiểm tra backend rồi thử lại.`
  }
  if (error instanceof DOMException && error.name === 'TimeoutError')
    return 'Đã hết thời gian chờ. Hãy tải lại lịch sử để kiểm tra câu trả lời trước khi thử lại.'
  if (error instanceof TypeError)
    return 'Không kết nối được API. Kiểm tra backend và kết nối local của bạn.'
  return error instanceof Error ? error.message : 'Có lỗi xảy ra. Vui lòng thử lại.'
}
