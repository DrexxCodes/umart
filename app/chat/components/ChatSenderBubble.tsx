import { formatTime } from '@/lib/timestamp'
import { Eye } from 'lucide-react'

interface ChatSenderBubbleProps {
  text: string
  senderName: string
  timestamp: Date
  isSystemAdmin: boolean
  isCreator: boolean
  /** Show sender name above bubble (first in a run) */
  showName?: boolean
  /** Whether the recipient has seen this message */
  seen?: boolean
  side?: 'left' | 'right'
}

export function ChatSenderBubble({
  text,
  timestamp,
  isCreator,
  isSystemAdmin,
  showName = false,
  seen = false,
  side = 'right',
}: ChatSenderBubbleProps) {
  const right = side === 'right'
  const roleLabel = isSystemAdmin && isCreator
    ? 'Admin · Seller'
    : isSystemAdmin ? 'Admin'
    : isCreator ? 'Seller'
    : null

  return (
    <div className={`flex px-1 ${right ? 'justify-end' : 'justify-start'}`}>
      <div className="max-w-[78%] sm:max-w-sm lg:max-w-md space-y-0.5">
        {showName && roleLabel && (
          <p className={`text-[10px] font-semibold text-muted-foreground px-1 mb-0.5 ${right ? 'text-right' : 'text-left'}`}>
            {roleLabel}
          </p>
        )}
        <div className={`flex items-end gap-1.5 ${right ? 'justify-end' : 'justify-start flex-row-reverse'}`}>
          <div className={`flex flex-col gap-0.5 ${right ? 'items-end' : 'items-start'}`}>
            <span className="text-[10px] text-muted-foreground/70 shrink-0">
              {formatTime(timestamp)}
            </span>
            {/* Seen indicator — eye icon below timestamp for sender's own messages */}
            <span className="flex items-center gap-0.5">
              <Eye
                className={`w-3 h-3 transition-colors ${
                  seen ? 'text-primary' : 'text-muted-foreground/30'
                }`}
              />
              <span className={`text-[9px] leading-none ${seen ? 'text-primary' : 'text-muted-foreground/30'}`}>
                {seen ? 'Seen' : 'Sent'}
              </span>
            </span>
          </div>
          <div className={`bg-primary text-primary-foreground rounded-2xl px-3.5 py-2 shadow-sm ${right ? 'rounded-br-md' : 'rounded-bl-md'}`}>
            <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{text}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
