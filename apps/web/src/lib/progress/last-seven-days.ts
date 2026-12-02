// The words of a dog's *Last 7 days* on its profile (ui.md §4.5, architecture D53, FR-14). Each
// line is there only when it has something in it. Practice and outcomes are separate lines, and the
// outcomes are counts side by side: no rate, total or score, Not assessed its own count.
import type { EventCategory, LastSevenDays, Outcome } from '@toe-beans/contracts';
import { CATEGORIES } from '#lib/journal/labels.js';
import { OUTCOMES } from '#lib/training-log/labels.js';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Practised on 5 of the last 7 days · 9 sessions", or null with nothing logged. */
export function practiceLine(summary: LastSevenDays): string | null {
	if (summary.sessions === 0) return null;
	return `Practised on ${summary.practisedDays} of the last 7 days · ${plural(summary.sessions, 'session')}`;
}

/** "Planned 6: 4 done · 1 skipped · 1 missed", leaving out the noughts; null with nothing planned. */
export function planLine({ planned }: LastSevenDays): string | null {
	const total = planned.completed + planned.skipped + planned.missed;
	if (total === 0) return null;
	const parts = [
		[planned.completed, 'done'],
		[planned.skipped, 'skipped'],
		[planned.missed, 'missed']
	] as const;
	return `Planned ${total}: ${parts
		.filter(([n]) => n > 0)
		.map(([n, word]) => `${n} ${word}`)
		.join(' · ')}`;
}

/** Each outcome logged and how often, in the outcomes' order; Not assessed is one of them. */
export const outcomeCounts = ({ outcomes }: LastSevenDays): { outcome: Outcome; count: number }[] =>
	OUTCOMES.filter((o) => (outcomes[o] ?? 0) > 0).map((outcome) => ({
		outcome,
		count: outcomes[outcome]!
	}));

const eventWords: Record<EventCategory, (n: number) => string> = {
	barking: (n) => `${n} barking`,
	cat_interaction: (n) => plural(n, 'cat interaction'),
	fear: (n) => plural(n, 'fearful moment'),
	toileting_accident: (n) => plural(n, 'accident'),
	visitor: (n) => plural(n, 'visitor'),
	other: (n) => plural(n, 'other event')
};

/** "Events: 2 accidents · 1 barking", most first; null with none. */
export function eventsLine({ events }: LastSevenDays): string | null {
	const happened = CATEGORIES.filter((c) => (events[c] ?? 0) > 0).sort(
		(a, b) => events[b]! - events[a]!
	);
	if (happened.length === 0) return null;
	return `Events: ${happened.map((c) => eventWords[c](events[c]!)).join(' · ')}`;
}
