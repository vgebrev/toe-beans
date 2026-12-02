import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	defaultOrder,
	inOrder,
	ORDER_STORAGE_PREFIX,
	ORDERS_LIVE_ATTRIBUTE,
	readOrder,
	saveOrder,
	switchLabel
} from './list-order.svelte.js';

function memoryStorage() {
	const items = new Map<string, string>();
	return {
		items,
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value),
		removeItem: (key: string) => void items.delete(key)
	};
}

describe('one order for lists (P1-I)', () => {
	it('runs what’s ahead soonest first and what’s past newest first', () => {
		expect(defaultOrder('ahead')).toBe('oldest');
		expect(defaultOrder('past')).toBe('newest');
	});

	it('labels the button with the order a tap switches to', () => {
		expect(switchLabel('past', 'newest')).toBe('Show oldest first');
		expect(switchLabel('past', 'oldest')).toBe('Show newest first');
		expect(switchLabel('ahead', 'oldest')).toBe('Show latest first');
		expect(switchLabel('ahead', 'newest')).toBe('Show soonest first');
	});

	it('keeps a section’s choice on the device, and forgets it back on the rule', () => {
		const storage = memoryStorage();
		expect(readOrder('today-done', 'past', storage)).toBe('newest');
		saveOrder('today-done', 'past', 'oldest', storage);
		expect(storage.items.get('toe-beans:order:today-done')).toBe('oldest');
		expect(readOrder('today-done', 'past', storage)).toBe('oldest');
		expect(readOrder('today-skipped', 'past', storage)).toBe('newest');
		saveOrder('today-done', 'past', 'newest', storage);
		expect(storage.items.has('toe-beans:order:today-done')).toBe(false);
	});

	it('falls back to the rule when storage is blocked or holds something else', () => {
		const blocked = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('blocked');
			},
			removeItem: () => {}
		};
		expect(readOrder('plan-day', 'ahead', blocked)).toBe('oldest');
		expect(() => saveOrder('plan-day', 'ahead', 'newest', blocked)).not.toThrow();
		const odd = memoryStorage();
		odd.items.set('toe-beans:order:plan-day', 'sideways');
		expect(readOrder('plan-day', 'ahead', odd)).toBe('oldest');
	});

	it('sorts earliest first, and newest first as its exact reverse, ties included', () => {
		const items = [
			{ id: 'b', at: '2026-11-10 09:00' },
			{ id: 'a', at: '2026-11-10 08:00' },
			{ id: 'c', at: '2026-11-10 09:00' }
		];
		const ids = (list: typeof items) => list.map((i) => i.id);
		expect(ids(inOrder(items, 'oldest', (i) => i.at))).toEqual(['a', 'b', 'c']);
		expect(ids(inOrder(items, 'newest', (i) => i.at))).toEqual(['c', 'b', 'a']);
		expect(ids(items)).toEqual(['b', 'a', 'c']);
	});
});

describe('the pre-paint script in app.html (§5.6)', () => {
	const html = readFileSync(new URL('../../app.html', import.meta.url), 'utf8');

	it('reads the same storage keys and stands down on the same attribute', () => {
		expect(html).toContain(`'${ORDER_STORAGE_PREFIX}'`);
		expect(html).toContain(`html:not([${ORDERS_LIVE_ATTRIBUTE}])`);
	});

	it('reverses lists and swaps icons by the attributes the page uses', () => {
		for (const hook of [
			'[data-list="',
			'[data-sort="',
			'[data-sort-icon="now"]',
			'[data-sort-icon="flip"]'
		])
			expect(html).toContain(hook);
	});
});
