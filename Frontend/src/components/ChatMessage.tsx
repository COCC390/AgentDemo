import { useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Message } from '../lib/chat'
import { Icon } from './Icon'

const time = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' })

export function ChatMessage({ message, optimistic = false }: { message: Message; optimistic?: boolean }) {
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const user = message.role === 'user'

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.message)
      setCopied(true)
      setCopyError(false)
      setTimeout(() => setCopied(false), 2000)
    } catch { setCopyError(true) }
  }

  return <article className={`message ${user ? 'message-user' : 'message-assistant'}`}>
    <div className={`avatar ${user ? 'avatar-user' : 'avatar-agent'}`}>
      {user ? 'B' : <Icon name="spark" size={18} />}
    </div>
    <div className="message-body">
      <div className="message-meta">
        <strong>{user ? 'Bạn' : 'Trợ lý'}</strong>
        <span>{optimistic ? 'Đang gửi' : time.format(new Date(message.createdAt))}</span>
      </div>
      <div className="message-content">
        {user ? <p className="user-text">{message.message}</p> :
          <Markdown remarkPlugins={[remarkGfm]} components={{
            a: ({ children, href }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
          }}>{message.message}</Markdown>}
      </div>
      {!user && <button className="copy-button" onClick={() => void copy()} aria-label="Sao chép câu trả lời">
        <Icon name={copied ? 'check' : 'copy'} size={14} />{copied ? 'Đã sao chép' : copyError ? 'Không thể sao chép' : 'Sao chép'}
      </button>}
    </div>
  </article>
}
