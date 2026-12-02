// The app's one `SheetHistory` (sheet-history.ts), on Kit's shallow routing. `pushState` and
// `replaceState`, not `goto(…, { shallow })`: a shallow `goto` cancels a data reload under way
// (a sheet opened while the page reloads after a save) and runs the navigation hooks.
import { pushState, refreshAll, replaceState } from '$app/navigation';
import { page } from '$app/state';
import { SheetHistory } from './sheet-history.js';

const withSheets = (sheets: readonly string[]) => ({ ...page.state, sheets: [...sheets] });

/** The app's sheets. Only used in the browser (from effects and navigation hooks). */
export const sheets = new SheetHistory({
	// The address as it is, which a shallow change (Today dropping `?add`) leaves different from
	// `page.url`; the same page, so there's no route to resolve.
	// eslint-disable-next-line svelte/no-navigation-without-resolve
	push: (s) => void pushState(location.href, withSheets(s)),
	// eslint-disable-next-line svelte/no-navigation-without-resolve
	replace: (s) => void replaceState(location.href, withSheets(s)),
	back: (steps) => history.go(-steps),
	refresh: () => void refreshAll(),
	later: (run) => {
		const timer = setTimeout(run, 0);
		return () => clearTimeout(timer);
	}
});

/** Before a `goto` that follows closing a sheet: see `SheetHistory.closeAll`. */
export const closeSheets = () => sheets.closeAll();
