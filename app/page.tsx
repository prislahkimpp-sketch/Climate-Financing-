import { getBundle } from '@/lib/data/bundle'
import { ChatHome } from '@/components/chat/chat-home'

export const dynamic = 'force-dynamic'

export default function ChatPage() {
  const bundle = getBundle()
  const files = bundle.dataset.files.map((f) => ({
    fileName: f.fileName,
    rows: f.rows,
    scrapedOn: f.scrapedOn,
  }))
  return <ChatHome files={files} />
}
