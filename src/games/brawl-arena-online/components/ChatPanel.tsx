import React, { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import type { ChatMessage } from '../net/client';

interface ChatPanelProps {
  title: string;
  messages: ChatMessage[];
  myClientId: string | null;
  disabled?: boolean;
  placeholder?: string;
  quickPhrases?: readonly string[];
  compact?: boolean;
  onSend: (text: string) => void;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const ChatPanel: React.FC<ChatPanelProps> = ({
  title,
  messages,
  myClientId,
  disabled = false,
  placeholder = 'メッセージを入力...',
  quickPhrases = ['よろしくお願いします！', '準備OK！', 'もう一戦！', 'ナイスファイト！'],
  compact = false,
  onSend,
}) => {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setText('');
  };

  return (
    <div className="bg-[#131A26] border border-slate-800 rounded-xl flex flex-col overflow-hidden h-full">
      <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <span className="text-xs font-bold text-slate-200">{title}</span>
        <span className="text-[11px] font-mono-num text-slate-400">
          {messages.filter((m) => m.kind === 'user').length}件
        </span>
      </div>

      <div
        ref={listRef}
        className={`overlay-scroll flex-1 overflow-y-auto px-3.5 py-2.5 space-y-2 ${
          compact ? 'min-h-[130px] max-h-[190px]' : 'min-h-[180px] max-h-[280px]'
        }`}
      >
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 py-6">
            まだメッセージはありません
          </div>
        ) : (
          messages.map((m) => {
            if (m.kind === 'system') {
              return (
                <div key={m.id} className="text-[11px] text-slate-400 text-center py-0.5">
                  {m.text}
                </div>
              );
            }
            const isMine = myClientId !== null && m.senderId === myClientId;
            return (
              <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-0.5">
                  <span className={isMine ? 'text-sky-400 font-bold' : 'text-rose-300 font-bold'}>
                    {m.senderName}
                  </span>
                  <span className="font-mono-num">{formatTime(m.ts)}</span>
                </div>
                <div
                  className={`max-w-[88%] px-3 py-1.5 rounded-lg text-xs break-words leading-relaxed ${
                    isMine
                      ? 'bg-sky-500/20 border border-sky-500/35 text-sky-100'
                      : 'bg-[#0B0F17] border border-slate-700/80 text-slate-100'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      {quickPhrases.length > 0 && (
        <div className="px-3 py-1.5 border-t border-slate-800/80 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {quickPhrases.map((phrase) => (
            <button
              key={phrase}
              type="button"
              disabled={disabled}
              onClick={() => onSend(phrase)}
              className="px-2 py-1 rounded bg-[#0B0F17] hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-300 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
            >
              {phrase}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="p-2.5 border-t border-slate-800 flex items-center gap-2 bg-[#0E141E] shrink-0"
      >
        <input
          type="text"
          maxLength={200}
          disabled={disabled}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={disabled ? '接続待機中...' : placeholder}
          className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
        />
        <button
          type="submit"
          disabled={disabled || !text.trim()}
          className="px-3 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
        >
          <Send className="w-3.5 h-3.5" />
          <span>送信</span>
        </button>
      </form>
    </div>
  );
};
