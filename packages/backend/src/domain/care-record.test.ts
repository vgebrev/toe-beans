import { describe, expect, it } from 'vitest';
import type { PlainDate } from './calendar.js';
import { cleanHealthNote, cleanWeight, gramsFrom } from './care-record.js';

const now = new Date('2026-11-29T10:00:00Z');

describe('gramsFrom', () => {
	it('takes kilograms to two decimals', () => {
		expect(gramsFrom(12.4)).toBe(12_400);
		expect(gramsFrom(0.35)).toBe(350);
		expect(gramsFrom(0.1 + 0.2)).toBe(300);
		expect(gramsFrom(12.345)).toBeNull();
	});

	it('refuses what no dog weighs', () => {
		for (const kg of [0, 0.04, -3, 150.01, Number.NaN, Number.POSITIVE_INFINITY]) {
			expect(gramsFrom(kg)).toBeNull();
		}
		expect(gramsFrom(150)).toBe(150_000);
	});
});

describe('cleanWeight', () => {
	it('needs a day and a weight for a new entry', () => {
		expect(cleanWeight({}, {}, now)).toMatchObject({
			ok: false,
			error: { fields: { date: [expect.any(String)], kg: [expect.any(String)] } }
		});
		expect(cleanWeight({ date: '2026-11-29', kg: 12.4, note: ' after dinner ' }, {}, now)).toEqual({
			ok: true,
			value: { date: '2026-11-29', grams: 12_400, note: 'after dinner' }
		});
	});

	it('refuses a day ahead, or before 1990', () => {
		for (const date of ['2026-12-01', '1989-12-31', '29/11/2026']) {
			expect(cleanWeight({ date, kg: 5 }, {}, now)).toMatchObject({
				ok: false,
				error: { fields: { date: [expect.any(String)] } }
			});
		}
		// Today somewhere on Earth is fine.
		expect(cleanWeight({ date: '2026-11-30', kg: 5 }, {}, now).ok).toBe(true);
	});

	it('applies an edit over the entry, null clearing the note', () => {
		const base = { date: '2026-11-20' as PlainDate, grams: 12_000, note: 'Vet scale' };
		expect(cleanWeight({ kg: 12.2, note: null }, base, now)).toEqual({
			ok: true,
			value: { date: '2026-11-20', grams: 12_200 }
		});
	});
});

describe('cleanHealthNote', () => {
	it('needs a day and some text', () => {
		expect(cleanHealthNote({ date: '2026-11-29', text: '  ' }, {}, now)).toMatchObject({
			ok: false,
			error: { fields: { text: [expect.any(String)] } }
		});
		expect(
			cleanHealthNote({ date: '2026-11-29', text: 'Limping.\r\nRest for a week.' }, {}, now)
		).toEqual({ ok: true, value: { date: '2026-11-29', text: 'Limping.\nRest for a week.' } });
	});

	it('keeps the text when an edit changes only the day', () => {
		const base = { date: '2026-11-20' as PlainDate, text: 'Limping.' };
		expect(cleanHealthNote({ date: '2026-11-21' }, base, now)).toEqual({
			ok: true,
			value: { date: '2026-11-21', text: 'Limping.' }
		});
	});
});
