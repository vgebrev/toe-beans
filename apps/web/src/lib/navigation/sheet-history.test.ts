import { describe, expect, it } from 'vitest';
import { SheetHistory, type SheetStack } from './sheet-history.js';

/** A page's history entries, each with its sheets; Back lands when `pop()` is called. */
function setup() {
	const entries: string[][] = [[]];
	let at = 0;
	let pendingBack = 0;
	const queued: (() => void)[] = [];
	let refreshes = 0;
	const stack: SheetStack = {
		push: (s) => {
			entries.splice(at + 1, Infinity, [...s]);
			at++;
		},
		replace: (s) => {
			entries[at] = [...s];
		},
		back: (steps) => (pendingBack += steps),
		refresh: () => refreshes++,
		later: (run) => {
			queued.push(run);
			return () => queued.splice(queued.indexOf(run), 1);
		}
	};
	const history = new SheetHistory(stack);
	const closedByBack: string[] = [];
	const sheet = () => {
		const id: string = history.register(() => closedByBack.push(id));
		return id;
	};
	return {
		history,
		sheet,
		closedByBack,
		entries: () => entries.slice(0, at + 1),
		/** The browser lands on the entry Back asked for (popstate). */
		pop: () => {
			at -= pendingBack;
			pendingBack = 0;
			history.popped({ sheets: entries[at]! });
		},
		/** The person presses the phone's Back. */
		pressBack: () => {
			at--;
			history.popped({ sheets: entries[at]! });
		},
		/** The current turn ends: deferred work runs. */
		endTurn: () => queued.splice(0).forEach((run) => run()),
		backAsked: () => pendingBack,
		refreshes: () => refreshes
	};
}

describe('SheetHistory', () => {
	it('adds an entry when a sheet opens, and Back closes it with the page staying', () => {
		const t = setup();
		const a = t.sheet();
		t.history.opened(a);
		expect(t.entries()).toEqual([[], [a]]);
		t.pressBack();
		expect(t.closedByBack).toEqual([a]);
		expect(t.entries()).toEqual([[]]);
		// The sheet reports itself closed; nothing more happens.
		t.history.closed(a, false);
		t.endTurn();
		expect(t.backAsked()).toBe(0);
	});

	it('goes back over the entry when a sheet is closed another way (×, saving)', () => {
		const t = setup();
		const a = t.sheet();
		t.history.opened(a);
		t.history.closed(a, true);
		expect(t.backAsked()).toBe(0);
		t.endTurn();
		expect(t.backAsked()).toBe(1);
		t.pop();
		expect(t.entries()).toEqual([[]]);
		expect(t.closedByBack).toEqual([]);
		// Closed by the person: nothing was saved, so nothing to fetch again.
		expect(t.refreshes()).toBe(0);
	});

	it('fetches the page again after going back over a sheet that closed itself', () => {
		const t = setup();
		const a = t.sheet();
		t.history.opened(a);
		t.history.closed(a, false);
		t.endTurn();
		expect(t.refreshes()).toBe(0);
		t.pop();
		expect(t.refreshes()).toBe(1);
	});

	it('takes a state in once, whether arriving or landing reports it first', () => {
		const t = setup();
		const fresh = t.sheet();
		const state = { sheets: ['old-1'] };
		t.history.popped(state);
		t.history.arrived(state);
		expect(t.backAsked()).toBe(1);
		void fresh;
	});

	it('lets the next sheet in a chain take the closed one’s entry', () => {
		const t = setup();
		const menu = t.sheet();
		const picker = t.sheet();
		t.history.opened(menu);
		t.history.closed(menu, true);
		t.history.opened(picker);
		t.endTurn();
		expect(t.backAsked()).toBe(0);
		expect(t.entries()).toEqual([[], [picker]]);
		t.pressBack();
		expect(t.closedByBack).toEqual([picker]);
	});

	it('closes the top sheet only when one opened over another', () => {
		const t = setup();
		const form = t.sheet();
		const photo = t.sheet();
		t.history.opened(form);
		t.history.opened(photo);
		expect(t.entries()).toEqual([[], [form], [form, photo]]);
		t.pressBack();
		expect(t.closedByBack).toEqual([photo]);
		t.pressBack();
		expect(t.closedByBack).toEqual([photo, form]);
	});

	it('replaces the entry when a sheet under another closes', () => {
		const t = setup();
		const form = t.sheet();
		const photo = t.sheet();
		t.history.opened(form);
		t.history.opened(photo);
		t.history.closed(form, true);
		t.endTurn();
		expect(t.backAsked()).toBe(0);
		expect(t.entries()).toEqual([[], [form], [photo]]);
	});

	it('leaves a closed sheet’s entry under a navigation away, and passes over it on return', () => {
		const t = setup();
		const menu = t.sheet();
		t.history.opened(menu);
		t.history.closed(menu, true);
		t.history.leaving();
		t.endTurn();
		expect(t.backAsked()).toBe(0);
		// The page is left and comes back with fresh sheets: the old entry names none of them.
		t.history.unregister(menu);
		const fresh = t.sheet();
		t.history.arrived({ sheets: [menu] });
		expect(t.backAsked()).toBe(1);
		expect(t.closedByBack).toEqual([]);
		void fresh;
	});

	it('closes every sheet before a navigation and resolves once Back has landed', async () => {
		const t = setup();
		const menu = t.sheet();
		t.history.opened(menu);
		let done = false;
		const closing = t.history.closeAll().then(() => (done = true));
		t.history.closed(menu, true);
		t.endTurn();
		expect(t.backAsked()).toBe(1);
		await Promise.resolve();
		expect(done).toBe(false);
		t.pop();
		await closing;
		expect(t.entries()).toEqual([[]]);
	});

	it('resolves at once when no sheet has an entry', async () => {
		const t = setup();
		await t.history.closeAll();
		expect(t.backAsked()).toBe(0);
	});

	it('closes a sheet removed while open as if by its ×', () => {
		const t = setup();
		const a = t.sheet();
		t.history.opened(a);
		t.history.unregister(a);
		t.endTurn();
		expect(t.backAsked()).toBe(1);
	});

	it('gives each sheet its own id', () => {
		const t = setup();
		expect(t.sheet()).not.toBe(t.sheet());
	});

	it('keeps a sheet’s entry when a link in it was followed', () => {
		const t = setup();
		const menu = t.sheet();
		t.history.opened(menu);
		t.history.following();
		t.history.closed(menu, false);
		t.endTurn();
		expect(t.backAsked()).toBe(0);
		t.history.arrived({});
	});
});
