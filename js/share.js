// The little note a wanderer can send home after the Daily Hollow. It gives nothing away.

export const DAILY_LINK = 'https://open-world.win/#daily';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// `date` is YYYY-MM-DD; `hints` holds how many hints each chamber took.
export function dailyNote({ name, date, hints = [], chambers = 3, streak = 0 }) {
  const [, month, day] = date.split('-').map(Number);
  const took = Array.from({ length: chambers }, (_, i) => hints[i] || 0);
  const total = took.reduce((a, b) => a + b, 0);
  const lines = [
    `Open World · Daily Hollow, ${MONTHS[month - 1]} ${day}`,
    name,
    `${took.map((n) => (n ? '💡' : '🔥')).join('')} ${total ? `${total} hint${total > 1 ? 's' : ''}` : 'No hints'}${streak > 1 ? ` · ${streak} days running` : ''}`,
    DAILY_LINK,
  ];
  return lines.join('\n');
}
