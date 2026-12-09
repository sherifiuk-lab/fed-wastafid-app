/** «حاسس بإيه؟» — the server accepts only these keys. */
export const MOODS = [
  { key: 'happy', emoji: '😊' },
  { key: 'calm', emoji: '☕' },
  { key: 'grateful', emoji: '🤍' },
  { key: 'motivated', emoji: '💪' },
  { key: 'loving', emoji: '🥰' },
  { key: 'praying', emoji: '🙏' },
  { key: 'thinking', emoji: '🤔' },
  { key: 'tired', emoji: '😴' },
  { key: 'sad', emoji: '😢' },
] as const;
export type MoodKey = (typeof MOODS)[number]['key'];

export const moodOf = (key: string | null | undefined) => MOODS.find((m) => m.key === key) ?? null;
