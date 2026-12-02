// The phone's Back closes an open sheet before it leaves the page (ui.md §5.7, architecture D56).
// Each sheet adds a shallow history entry as it opens (`page.state.sheets`, the open sheets' ids,
// the top one last), so Back pops that entry and the page stays put. A sheet closed any other way
// (×, a tap outside, Escape, saving, a choice) goes back over its entry, so Back on the page then
// leaves it, as before. One sheet leading to the next (the *Add* menu, then the exercise picker)
// takes the place of the one before, so Back from any of them is back on the page. An entry whose
// sheet is gone, left under a link followed from a sheet, is passed over on the way back. A reload
// leaves Kit's `page.state` empty, so no sheet opens by itself.
//
// The current entry's sheets are kept here, not read from `page.state`, which `invalidateAll`
// empties while the entry still has them; `page.state` is believed on arriving at a page and when
// Back lands within it, where it's the entry's own. Going back cancels a data reload under way in Kit,
// so after going back over a sheet that closed itself (saving, a choice) the page's data is
// fetched again.
//
// The rules are in `SheetHistory`, which is given the history to work on, so they're testable
// without a browser; `sheets.ts` binds it to Kit, `Sheet.Root` registers each sheet and the root
// layout feeds in `page.state`.

/** What the sheets need from the browser's history and Kit's shallow routing. */
export interface SheetStack {
	/** A new shallow entry for this page with these sheets. */
	push(sheets: readonly string[]): void;
	/** The current entry, with these sheets. */
	replace(sheets: readonly string[]): void;
	/** Back `steps` entries (the browser's `history.go(-steps)`). */
	back(steps: number): void;
	/** Fetches the page's data again, keeping `page.state` (Kit's `refreshAll`). */
	refresh(): void;
	/** Runs `run` once whatever is under way has finished (`setTimeout(run, 0)`). */
	later(run: () => void): () => void;
}

interface Registered {
	open: boolean;
	close: () => void;
}

export class SheetHistory {
	readonly #stack: SheetStack;
	readonly #sheets = new Map<string, Registered>();
	/** The sheets in the current history entry, the top one last. */
	#entry: readonly string[] = [];
	/** Sheets closed this turn, whose entries go once it's over unless another sheet opens. */
	#closed = new Set<string>();
	/** One of them closed itself (saving, a choice), so the page may be reloading its data. */
	#closedByPage = false;
	#cancelLater: (() => void) | null = null;
	/** Ends `following` early, on arriving at the link's page. */
	#followed: (() => void) | null = null;
	/** A navigation away under way, from `leaving`. */
	#navigation: Promise<void> | null = null;
	/** Fetch the page's data again once Back lands. */
	#refreshOnLanding = false;
	/** Waiting for Back to land: `closeAll`'s callers, and nothing else may go back meanwhile. */
	#landing: (() => void)[] = [];
	#count = 0;
	/** The last `page.state` taken in, as arriving and landing can both report one. */
	#lastState: object | null = null;
	/** Ids never repeat across reloads, so an old entry can't name a sheet open now. */
	readonly #prefix = Date.now().toString(36);

	constructor(stack: SheetStack) {
		this.#stack = stack;
	}

	/** A new sheet, closed; `close` shuts it when Back takes its entry away. */
	register(close: () => void): string {
		const id = `${this.#prefix}-${++this.#count}`;
		this.#sheets.set(id, { open: false, close });
		return id;
	}

	/** A sheet removed while open (its page re-rendered) closes as if by its ×. */
	unregister(id: string) {
		this.closed(id, true);
		this.#sheets.delete(id);
	}

	opened(id: string) {
		const sheet = this.#sheets.get(id);
		if (!sheet || sheet.open) return;
		sheet.open = true;
		const now = this.#entry;
		if (now.includes(id)) return;
		if (this.#cancelLater) {
			// A sheet leading to the next: the new one takes the closed one's entry.
			this.#cancelLater();
			this.#cancelLater = null;
			const kept = now.filter((s) => !this.#closed.has(s));
			this.#closed.clear();
			this.#closedByPage = false;
			this.#set([...kept, id], true);
			return;
		}
		// The page's own entry says it has no sheets, so landing back on it is told apart from
		// `invalidateAll` emptying `page.state`.
		if (now.length === 0) this.#stack.replace([]);
		this.#set([...now, id], false);
	}

	/** `byPerson`: closed by its ×, a tap outside or Escape, so nothing was saved. */
	closed(id: string, byPerson: boolean) {
		const sheet = this.#sheets.get(id);
		if (!sheet?.open) return;
		sheet.open = false;
		// Back closed it (its entry has gone), or its entry is already being left.
		if (!this.#entry.includes(id) || this.#landing.length > 0 || this.#navigation) return;
		this.#closed.add(id);
		if (!byPerson) this.#closedByPage = true;
		this.#cancelLater ??= this.#stack.later(() => this.#settle());
	}

	#set(sheets: readonly string[], replace: boolean) {
		this.#entry = sheets;
		if (replace) this.#stack.replace(sheets);
		else this.#stack.push(sheets);
	}

	/** The closed sheets' entries go: back over them when they're on top, replaced if not. */
	#settle() {
		this.#cancelLater = null;
		if (this.#navigation) return this.#forget();
		const now = this.#entry;
		const kept = now.filter((s) => !this.#closed.has(s));
		const byPage = this.#closedByPage;
		this.#closed.clear();
		this.#closedByPage = false;
		if (kept.length === now.length) return;
		const onTop = kept.every((s, i) => now[i] === s);
		if (!onTop) return this.#set(kept, true);
		this.#refreshOnLanding = byPage;
		this.#goBack(now.length - kept.length);
	}

	#goBack(steps: number) {
		this.#entry = this.#entry.slice(0, -steps);
		this.#stack.back(steps);
	}

	/**
	 * A navigation away from the page is starting, until `done` settles: a closed sheet's entry
	 * stays under it (and is passed over when the person comes back), since going back now would
	 * undo the navigation.
	 */
	leaving(done?: Promise<unknown>) {
		if (done) {
			const navigation = done.then(
				() => undefined,
				() => undefined
			);
			this.#navigation = navigation;
			void navigation.then(() => {
				if (this.#navigation === navigation) this.#navigation = null;
			});
		}
		this.#forget();
	}

	/**
	 * A link in a sheet was tapped: Kit reports its navigation only once the sheet has closed, and
	 * going back over the sheet's entry meanwhile would cancel it. Held until a page is arrived at,
	 * or a second if the link went nowhere.
	 */
	following() {
		this.leaving(
			new Promise<void>((resolve) => {
				this.#followed = resolve;
				setTimeout(resolve, 1000);
			})
		);
	}

	#forget() {
		this.#cancelLater?.();
		this.#cancelLater = null;
		this.#closed.clear();
		this.#closedByPage = false;
	}

	/**
	 * Back over every sheet's entry, resolving once there. Call it before a `goto` that follows
	 * closing a sheet, so the navigation starts from the page's own entry: one that replaces the
	 * page (a deleted goal, History's filters) replaces the page, not the sheet's entry.
	 */
	closeAll(): Promise<void> {
		this.#forget();
		const steps = this.#entry.length;
		if (steps === 0 && this.#landing.length === 0) return Promise.resolve();
		const landed = new Promise<void>((resolve) => this.#landing.push(resolve));
		if (steps > 0) this.#goBack(steps);
		return landed;
	}

	/** A page was arrived at: its entry's sheets, from its `page.state`. */
	arrived(state: { sheets?: readonly string[] }) {
		this.#followed?.();
		this.#followed = null;
		if (state === this.#lastState) return;
		this.#lastState = state;
		this.#entry = [];
		this.#landed(state.sheets ?? []);
	}

	/**
	 * Back (or Forward) landed on this page's entry, with this `page.state`. Only then is it the
	 * entry's own: `invalidateAll` empties `page.state` while the entry keeps its sheets.
	 */
	popped(state: { sheets?: readonly string[] }) {
		if (state === this.#lastState) return;
		this.#lastState = state;
		this.#landed(state.sheets ?? []);
	}

	/** Close what Back took away, and pass over a stale entry. */
	#landed(sheets: readonly string[]) {
		const before = this.#entry;
		this.#entry = sheets;
		for (const id of before) {
			if (sheets.includes(id)) continue;
			const sheet = this.#sheets.get(id);
			if (sheet?.open) {
				sheet.open = false;
				sheet.close();
			}
		}
		if (this.#landing.length > 0) {
			if (sheets.length > 0) return;
			const waiting = this.#landing;
			this.#landing = [];
			for (const resolve of waiting) resolve();
			return;
		}
		if (this.#refreshOnLanding && sheets.length === 0) {
			this.#refreshOnLanding = false;
			this.#stack.refresh();
		}
		// The open sheets at the bottom of the entry are real; anything above them is stale.
		let real = 0;
		while (real < sheets.length && this.#sheets.get(sheets[real]!)?.open) real++;
		if (real < sheets.length) this.#goBack(sheets.length - real);
	}
}
