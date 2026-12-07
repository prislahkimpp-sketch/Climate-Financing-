import path from 'path'
import { DB_FILE } from '@/lib/db/client'
import { ChatHome } from '@/components/chat/chat-home'

export const dynamic = 'force-dynamic'

export default function ChatPage() {
  return <ChatHome databaseFile={path.basename(DB_FILE)} />
}
