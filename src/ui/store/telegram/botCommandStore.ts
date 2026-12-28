/**
 * Commands of bots in conversations:
 * - Telegram Bot 1-1 chats: dynamic commands fetched from Telegram (`lists[botListKey]`).
 * - Conversations with an attached Zagi Connect AI / plugin assistant: per-conversation assistant name & commands
 *   fetched via `plugins:getThreadBotCommands` (`threadBots[threadBotKey]`).
 */
import { create } from 'zustand';
import ipc from '@/lib/ipc';
import type { SlashCommandItem } from '@/lib/chat/telegram/botCommandSuggest';

export interface BotCommandItem {
  /** Without "/". */
  command: string;
  description: string;
  needsArgs?: boolean;
  argHint?: string;
}

export interface ThreadBotInfo {
  attached: boolean;
  assistantName: string;
  commands: SlashCommandItem[];
}

interface BotCommandState {
  /** By botListKey; no entry = never read (Telegram bot 1-1). */
  lists: Record<string, BotCommandItem[]>;
  reading: Record<string, boolean>;
  /** By threadBotKey; per-conversation attached AI assistant & its slash commands. */
  threadBots: Record<string, ThreadBotInfo>;
  threadBotReading: Record<string, boolean>;
  refresh: (accountId: string, botId: string) => Promise<void>;
  refreshThreadBot: (accountId: string, threadId: string, topicId?: string | number | null) => Promise<void>;
}

export const botListKey = (accountId?: string | null, botId?: string | null): string => `${accountId || ''}:${botId || ''}`;
export const threadBotKey = (accountId?: string | null, threadId?: string | null, topicId?: string | number | null): string =>
  `${accountId || ''}:${threadId || ''}:${topicId ?? ''}`;

export const useBotCommandStore = create<BotCommandState>((set, get) => ({
  lists: {},
  reading: {},
  threadBots: {},
  threadBotReading: {},

  refresh: async (accountId, botId) => {
    const key = botListKey(accountId, botId);
    if (!accountId || !botId || get().reading[key]) return;
    set((state) => ({ reading: { ...state.reading, [key]: true } }));
    try {
      const res = await ipc.telegramUser?.getBotCommands({ accountId, botId });
      const commands = res?.success ? res.commands : undefined;
      if (commands) set((state) => ({ lists: { ...state.lists, [key]: commands } }));
    } catch {
      // The list known from before stays
    } finally {
      set((state) => ({ reading: { ...state.reading, [key]: false } }));
    }
  },

  refreshThreadBot: async (accountId, threadId, topicId) => {
    const key = threadBotKey(accountId, threadId, topicId);
    if (!accountId || !threadId || get().threadBotReading[key]) return;
    set((state) => ({ threadBotReading: { ...state.threadBotReading, [key]: true } }));
    try {
      const res = await (ipc.plugins as any)?.getThreadBotCommands?.({
        accountId,
        threadId,
        topicId: topicId ?? '',
      });
      if (res?.success) {
        set((state) => ({
          threadBots: {
            ...state.threadBots,
            [key]: {
              attached: Boolean(res.attached),
              assistantName: String(res.assistantName || ''),
              commands: Array.isArray(res.commands) ? res.commands : [],
            },
          },
        }));
      }
    } catch {
      // Keep previous cached state on transient errors
    } finally {
      set((state) => ({ threadBotReading: { ...state.threadBotReading, [key]: false } }));
    }
  },
}));
