/** Pure helpers for the Dashboard: the rotating quotes and the current preparation phase. */
export interface Quote {
  text: string;
  by: string;
}

export const QUOTES: Quote[] = [
  { text: 'You will not have a united India if you have not a good All-India Service which has the independence to speak out its mind.', by: 'Sardar Vallabhbhai Patel, Constituent Assembly, 1949' },
  { text: 'However good a Constitution may be, it is sure to turn out bad because those who are called to work it happen to be a bad lot.', by: 'B. R. Ambedkar, Constituent Assembly, 1949' },
  { text: 'Recall the face of the poorest and the weakest man whom you may have seen, and ask yourself if the step you contemplate is going to be of any use to him.', by: 'Mahatma Gandhi' },
  { text: 'At the stroke of the midnight hour, when the world sleeps, India will awake to life and freedom.', by: 'Jawaharlal Nehru, Tryst with Destiny' },
  { text: 'She was like some ancient palimpsest on which layer upon layer of thought and reverie had been inscribed.', by: 'Jawaharlal Nehru, The Discovery of India' },
  { text: 'Nothing has been left undone, either by man or Nature, to make India the most extraordinary country that the sun visits on his rounds.', by: 'Mark Twain, Following the Equator' },
  { text: 'Where the mind is without fear and the head is held high.', by: 'Rabindranath Tagore, Gitanjali' },
  { text: 'Arise, awake, and stop not till the goal is reached.', by: 'Swami Vivekananda' },
  { text: 'You have a right to your work alone, never to its fruits.', by: 'Bhagavad Gita 2.47' },
  { text: 'It is not because things are difficult that we do not dare; it is because we do not dare that they are difficult.', by: 'Seneca, Letters to Lucilius' },
  { text: 'No great thing is created suddenly.', by: 'Epictetus, Discourses' },
  { text: 'Great works are performed not by strength but by perseverance.', by: 'Samuel Johnson, Rasselas' },
  { text: 'Life is not easy for any of us. But what of that? We must have perseverance and above all confidence in ourselves.', by: 'Marie Curie' },
  { text: 'When we are no longer able to change a situation, we are challenged to change ourselves.', by: "Viktor Frankl, Man's Search for Meaning" },
  { text: 'It is not the critic who counts. The credit belongs to the man who is actually in the arena.', by: 'Theodore Roosevelt' },
];

const MINE = ['You can doooo it!', 'One more chapter. You can doooo it!', 'Bad mock? Fine. You can still doooo it!', 'Sit down, start the timer. You can doooo it!'].map(
  (text): Quote => ({ text, by: 'Nishchay Chaudhary' }),
);

/** The i-th quote of the endless loop: every fourth one is Nishchay's. */
export function quoteAt(i: number): Quote {
  if (i % 4 === 3) return MINE[Math.floor(i / 4) % MINE.length]!;
  return QUOTES[(i - Math.floor(i / 4)) % QUOTES.length]!;
}

/** The next exam still ahead names the phase; null when no future date is set. */
export function examPhase(countdowns: { kind: 'PRELIMS' | 'MAINS' | 'INTERVIEW'; daysLeft: number | null }[]): string | null {
  const next = (['PRELIMS', 'MAINS', 'INTERVIEW'] as const).find((k) => (countdowns.find((c) => c.kind === k)?.daysLeft ?? -1) >= 0);
  return next ? `${next[0]}${next.slice(1).toLowerCase()} Focus` : null;
}
