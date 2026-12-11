import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { ChatMessage } from './components/ChatMessage'
import { Icon } from './components/Icon'
import {
  conversationMessages, conversationPage, createConversation, errorMessage, retryMessage, sendMessage,
} from './lib/chat'
import type { Conversation, Message } from './lib/chat'

type Busy = { conversationId: number | null; text: string; startedAt: number; retry: boolean }
const date = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit' })
const suggestions = [
  { label: 'Cùng học một điều mới', text: 'Giải thích dependency injection trong C# bằng một ví dụ đơn giản.' },
  { label: 'Gỡ rối một ý tưởng', text: 'Giúp mình chia nhỏ các bước để học cách xây một AI agent cá nhân.' },
  { label: 'Sắp xếp công việc', text: 'Giúp mình lập một kế hoạch làm việc tập trung cho buổi sáng.' },
]

function mergeConversations(old: Conversation[], incoming: Conversation[]) {
  return [...new Map([...old, ...incoming].map(c => [c.id, c])).values()]
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || b.id - a.id)
}

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const activeRef = useRef<number | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState('')
  const [hasMore, setHasMore] = useState(false)
  const nextPage = useRef(0)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [truncated, setTruncated] = useState<Record<number, boolean>>({})
  const [busy, setBusy] = useState<Busy | null>(null)
  const busyRef = useRef(false)
  const [elapsed, setElapsed] = useState(0)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const historyAbort = useRef<AbortController | null>(null)
  const listRequest = useRef(0)
  const messageEnd = useRef<HTMLDivElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const key = activeId === null ? 'new' : String(activeId)
  const draft = drafts[key] || ''
  const activeConversation = conversations.find(c => c.id === activeId)
  const pending = messages.at(-1)?.role === 'user' ? messages.at(-1)! : null
  const activeBusy = busy !== null && busy.conversationId === activeId
  const error = errors[key] || ''

  const refreshList = useCallback(async (more = false, signal?: AbortSignal) => {
    const version = ++listRequest.current
    setListLoading(true)
    setListError('')
    try {
      const offset = more ? nextPage.current : 0
      const page = await conversationPage(offset, signal)
      if (version !== listRequest.current) return
      setConversations(old => mergeConversations(old, page))
      nextPage.current = offset + page.length
      setHasMore(page.length === 20)
    } catch (cause) {
      if (!signal?.aborted && version === listRequest.current) setListError(errorMessage(cause))
    } finally {
      if (!signal?.aborted && version === listRequest.current) setListLoading(false)
    }
  }, [])

  const loadHistory = useCallback(async (id: number) => {
    historyAbort.current?.abort()
    const controller = new AbortController()
    historyAbort.current = controller
    setHistoryLoading(true)
    setHistoryError('')
    try {
      const history = await conversationMessages(id, controller.signal)
      if (!controller.signal.aborted && activeRef.current === id) {
        setMessages(history)
        return history
      }
    } catch (cause) {
      if (!controller.signal.aborted && activeRef.current === id) setHistoryError(errorMessage(cause))
    } finally {
      if (!controller.signal.aborted && activeRef.current === id) setHistoryLoading(false)
    }
    return undefined
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void refreshList(false, controller.signal)
    return () => controller.abort()
  }, [refreshList])

  useEffect(() => {
    if (activeId === null) return
    void loadHistory(activeId)
    return () => historyAbort.current?.abort()
  }, [activeId, loadHistory])

  useEffect(() => {
    if (!busy) return
    const tick = () => setElapsed(Math.floor((Date.now() - busy.startedAt) / 1000))
    tick()
    const interval = setInterval(tick, 1000)
    return () => clearInterval(interval)
  }, [busy])

  useEffect(() => {
    messageEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy, activeId])

  useEffect(() => {
    if (textarea.current) {
      textarea.current.style.height = 'auto'
      textarea.current.style.height = Math.min(textarea.current.scrollHeight, 160) + 'px'
    }
  }, [draft])

  useEffect(() => {
    if (!sidebarOpen) return
    const close = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [sidebarOpen])

  function selectConversation(id: number | null) {
    if (id !== activeRef.current) {
      historyAbort.current?.abort()
      activeRef.current = id
      setActiveId(id)
      setMessages([])
      setHistoryError('')
      setHistoryLoading(id !== null)
    }
    setSidebarOpen(false)
  }

  function setDraft(value: string) {
    setDrafts(old => ({ ...old, [key]: value }))
  }

  async function submit(retry = false) {
    if (busyRef.current || historyLoading || historyError) return
    const text = draft.trim()
    if (!retry && (!text || pending)) return
    if (retry && (!pending || activeId === null)) return
    busyRef.current = true
    let id = activeId
    const originalKey = key
    const previousSequence = messages.at(-1)?.sequence ?? 0
    setErrors(old => ({ ...old, [originalKey]: '' }))
    setBusy({ conversationId: id, text: retry ? pending!.message : text, startedAt: Date.now(), retry })
    try {
      if (id === null) {
        const created = await createConversation(text.split('\n')[0].slice(0, 80))
        id = created.id
        setConversations(old => mergeConversations(old, [created]))
        if (activeRef.current === null) selectConversation(id)
        setBusy(old => old ? { ...old, conversationId: id } : old)
      }
      const conversationId = id
      if (!retry) setDrafts(old => ({ ...old, [originalKey]: '', [String(conversationId)]: '' }))
      const reply = retry
        ? await retryMessage(conversationId, pending!.id)
        : await sendMessage(conversationId, text)
      setTruncated(old => ({ ...old, [conversationId]: reply.historyTruncated }))
      setErrors(old => ({ ...old, [String(conversationId)]: '' }))
      setConversations(old => old.map(c => c.id === conversationId
        ? { ...c, updatedAt: reply.assistantMessage.createdAt } : c)
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)))
      if (activeRef.current === conversationId) await loadHistory(conversationId)
      void refreshList()
    } catch (cause) {
      const errorKey = id === null ? originalKey : String(id)
      setErrors(old => ({ ...old, [errorKey]: errorMessage(cause) }))
      // A failed HTTP response does not prove the user message was not saved.
      // Re-read persisted history before enabling retry or another send.
      if (id !== null && activeRef.current === id) {
        const history = await loadHistory(id)
        const userWasSaved = history?.some(message =>
          message.role === 'user' && message.sequence > previousSequence && message.message === text)
        if (history && !retry && !userWasSaved) {
          setDrafts(old => ({ ...old, [String(id)]: old[String(id)] || text }))
        }
      }
      void refreshList()
    } finally {
      busyRef.current = false
      setBusy(null)
    }
  }

  function onSubmit(event: FormEvent) { event.preventDefault(); void submit() }
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void submit()
    }
  }

  const showOptimistic = activeBusy && !busy.retry &&
    !(pending && pending.message === busy.text)
  const composerDisabled = Boolean(busy || historyLoading || historyError || pending)
  const optimisticMessage: Message | null = showOptimistic ? {
    id: -1, conversationId: activeId ?? -1, role: 'user', message: busy.text,
    sequence: -1, createdAt: new Date(busy.startedAt).toISOString(),
  } : null

  return <div className="workspace">
    {sidebarOpen && <button className="sidebar-overlay" aria-label="Đóng lịch sử" onClick={() => setSidebarOpen(false)} />}
    <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`} aria-label="Danh sách cuộc trò chuyện">
      <a className="brand" href="/" onClick={event => { event.preventDefault(); selectConversation(null) }}>
        <span className="brand-mark"><Icon name="spark" size={22} /></span>
        <span>Agent<span className="brand-light">space</span><small>TRỢ LÝ CÁ NHÂN</small></span>
      </a>
      <button className="new-chat" onClick={() => { selectConversation(null); textarea.current?.focus() }}>
        <Icon name="plus" size={18} /> Cuộc trò chuyện mới <span>↗</span>
      </button>
      <div className="sidebar-heading"><span>LỊCH SỬ HỘI THOẠI</span>
        <button className="icon-button" title="Tải lại danh sách" aria-label="Tải lại danh sách" disabled={listLoading}
          onClick={() => void refreshList()}><Icon name="refresh" size={15} /></button>
      </div>
      <nav className="conversation-list" aria-label="Lịch sử hội thoại">
        {listLoading && !conversations.length && <p className="sidebar-note" role="status">Đang tải lịch sử…</p>}
        {!listLoading && !listError && !conversations.length && <div className="sidebar-empty">
          <Icon name="chat" size={26} /><p>Mọi ý tưởng bắt đầu<br />từ một cuộc trò chuyện.</p>
        </div>}
        {conversations.map(c => <button key={c.id}
          className={`conversation ${activeId === c.id ? 'conversation-active' : ''}`}
          aria-current={activeId === c.id ? 'page' : undefined}
          onClick={() => selectConversation(c.id)}>
          <Icon name="chat" size={17} />
          <span className="conversation-text"><strong>{c.title}</strong><small>{date.format(new Date(c.updatedAt))}
            {busy?.conversationId === c.id ? ' · Đang trả lời…' : ' · Cuộc trò chuyện'}</small></span>
          {activeId === c.id && <span className="active-dot" />}
        </button>)}
        {hasMore && <button className="load-more" disabled={listLoading} onClick={() => void refreshList(true)}>
          {listLoading ? 'Đang tải…' : 'Xem thêm cuộc trò chuyện'}</button>}
        {listError && <div className="sidebar-error" role="alert"><p>{listError}</p>
          <button onClick={() => void refreshList()}>Thử tải lại</button></div>}
      </nav>
      <div className="sidebar-footer"><span className="local-icon"><Icon name="spark" size={18} /></span>
        <div><strong>Không gian của bạn</strong><small>Lịch sử lưu trên máy</small></div><span className="local-dot" /></div>
    </aside>

    <main className="chat-panel">
      <header className="chat-header">
        <button className="icon-button mobile-menu" aria-label="Mở lịch sử" onClick={() => setSidebarOpen(true)}><Icon name="menu" /></button>
        <div className="header-title"><span className="header-eyebrow">KHÔNG GIAN LÀM VIỆC</span>
          <h1>{activeConversation?.title || (activeId ? 'Cuộc trò chuyện' : 'Cuộc trò chuyện mới')}</h1></div>
        <span className="local-badge"><span /> Ollama local</span>
      </header>

      <section className="chat-scroll" aria-label="Nội dung cuộc trò chuyện" aria-busy={historyLoading}>
        <div className="chat-content">
          {historyLoading ? <div className="history-state" role="status"><span className="spinner" />Đang tải cuộc trò chuyện…</div> :
            historyError ? <div className="history-state history-failure" role="alert">
              <Icon name="chat" size={32} /><h2>Chưa tải được lịch sử</h2><p>{historyError}</p>
              <button className="secondary-button" onClick={() => activeId && void loadHistory(activeId)}><Icon name="refresh" size={16} />Tải lại lịch sử</button>
            </div> : <>
              {!messages.length && !activeBusy && <div className="welcome">
                <div className="welcome-mark"><Icon name="spark" size={34} /></div>
                <span className="welcome-eyebrow">MỘT CHÚT RÕ RÀNG CHO NGÀY CỦA BẠN</span>
                <h2>Cùng bắt đầu<br /><span>một ý tưởng mới.</span></h2>
                <p>Học một điều mới, gỡ rối suy nghĩ hay sắp xếp công việc.<br className="desktop-break" /> Trợ lý của bạn sẵn sàng lắng nghe.</p>
                <div className="suggestions">{suggestions.map((s, index) =>
                  <button key={s.label} onClick={() => { setDraft(s.text); textarea.current?.focus() }}>
                    <span className="suggestion-number">0{index + 1}</span><strong>{s.label}</strong>
                    <span className="suggestion-copy">{s.text}</span><Icon name="chevron" size={17} />
                  </button>)}</div>
              </div>}
              {messages.map(message => <ChatMessage key={message.id} message={message} />)}
              {optimisticMessage && <ChatMessage message={optimisticMessage} optimistic />}
              {activeBusy && <div className="thinking" role="status">
                <span className="avatar avatar-agent"><Icon name="spark" size={18} /></span>
                <div><strong>Trợ lý đang suy nghĩ<span className="thinking-dots"><i /><i /><i /></span></strong>
                  <p>{elapsed}s · Model local có thể cần vài phút để trả lời.</p></div>
              </div>}
              {pending && !activeBusy && <div className="pending-notice">
                <span className="notice-symbol">!</span><div><strong>Tin nhắn đã được lưu, chưa có câu trả lời.</strong>
                  <p>Bạn có thể thử lại tin này mà không tạo thêm bản sao.</p></div>
                <button className="secondary-button" disabled={Boolean(busy)} onClick={() => void submit(true)}>
                  <Icon name="refresh" size={15} />Thử lại</button>
              </div>}
            </>}
          <div ref={messageEnd} />
        </div>
      </section>

      <footer className="composer-area">
        <div className="composer-container">
          {error && <div className="error-banner" role="alert"><span>{error}</span>
            <button className="icon-button" aria-label="Đóng thông báo lỗi" onClick={() => setErrors(old => ({ ...old, [key]: '' }))}><Icon name="close" size={16} /></button>
          </div>}
          {activeId !== null && truncated[activeId] && <p className="context-note">Hội thoại đã dài: model đang dùng phần lịch sử gần nhất. Nội dung cũ vẫn được lưu.</p>}
          {busy && !activeBusy && <p className="context-note">Trợ lý đang trả lời một cuộc trò chuyện khác. Bạn có thể đọc lịch sử trong lúc chờ.</p>}
          <form className={`composer ${composerDisabled ? 'composer-disabled' : ''}`} onSubmit={onSubmit}>
            <label className="sr-only" htmlFor="chat-input">Tin nhắn cho trợ lý</label>
            <textarea id="chat-input" ref={textarea} rows={1} maxLength={4000}
              placeholder={pending && !activeBusy ? 'Thử lại tin nhắn phía trên để tiếp tục…' : 'Bạn đang nghĩ về điều gì?'}
              value={draft} disabled={composerDisabled}
              onChange={event => setDraft(event.target.value)} onKeyDown={onKeyDown} />
            <div className="composer-bottom"><span><Icon name="spark" size={14} />Trợ lý cá nhân</span>
              <div><span className="character-count">{draft.length > 0 && `${draft.length}/4000`}</span>
                <button className="send-button" type="submit" aria-label="Gửi tin nhắn" disabled={composerDisabled || !draft.trim()}>
                  <Icon name="arrow" size={20} /></button></div>
            </div>
          </form>
          <div className="composer-caption"><span>Enter để gửi <span className="caption-divider">·</span> Shift + Enter để xuống dòng</span><span>AI có thể mắc lỗi. Hãy kiểm tra thông tin quan trọng.</span></div>
        </div>
      </footer>
    </main>
  </div>
}
