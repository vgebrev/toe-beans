// What leaves the browser in an error report (NFR-12). Kept free of SDK and `$app` imports so it
// can be unit-tested on its own.
import type { ErrorEvent, StackFrame } from '@sentry/browser';

/**
 * Keeps the user agent (which phone and Chrome version, the main thing worth knowing) and drops
 * the URL, which can carry an invite token, along with user data and breadcrumbs. Stack frames
 * keep their file but lose its query and any invite token: a frame in a page's inline script
 * (Kit's service worker registration) is filed under the page URL. Returns null for a report
 * from Google's renderer, which makes every service worker registration fail.
 */
export function scrubBrowserEvent(event: ErrorEvent): ErrorEvent | null {
	const frames = event.exception?.values?.flatMap((value) => value.stacktrace?.frames ?? []) ?? [];
	if (frames.some(isGoogleRenderer)) return null;
	for (const frame of frames) {
		if (frame.filename) frame.filename = scrubUrl(frame.filename);
		if (frame.abs_path) frame.abs_path = scrubUrl(frame.abs_path);
	}
	const userAgent = event.request?.headers?.['User-Agent'];
	delete event.request;
	if (userAgent) event.request = { headers: { 'User-Agent': userAgent } };
	delete event.user;
	delete event.breadcrumbs;
	return event;
}

/** Google's Web Rendering Service (Googlebot and its testing tools) stubs browser APIs under `wrsParams`. */
function isGoogleRenderer(frame: StackFrame): boolean {
	return frame.function?.startsWith('wrsParams.') ?? false;
}

function scrubUrl(url: string): string {
	return url.replace(/[?#].*$/, '').replace(/\/join\/[^/]+/, '/join/[token]');
}
