import type { ErrorEvent } from '@sentry/browser';
import { describe, expect, it } from 'vitest';
import { scrubBrowserEvent } from './sentry-scrub.js';

describe('scrubBrowserEvent', () => {
	it('keeps only the user agent from the request', () => {
		const event: ErrorEvent = {
			type: undefined,
			request: {
				url: 'https://toebeans.co.za/join/secret-token?x=1',
				query_string: 'x=1',
				headers: {
					'User-Agent': 'Mozilla/5.0 (Linux; Android 15; SM-S711B)',
					Referer: 'https://toebeans.co.za/join/secret-token'
				}
			},
			user: { ip_address: '{{auto}}' },
			breadcrumbs: [{ category: 'navigation', data: { to: '/join/secret-token' } }],
			tags: { route: '/join/[token]' }
		};
		const scrubbed = scrubBrowserEvent(event);
		expect(scrubbed?.request).toEqual({
			headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 15; SM-S711B)' }
		});
		expect(JSON.stringify(scrubbed)).not.toMatch(/secret-token|ip_address/);
		expect(scrubbed?.tags).toEqual({ route: '/join/[token]' });
	});

	it('copes with an event that has no request', () => {
		expect(scrubBrowserEvent({ type: undefined, message: 'x' })).toEqual({
			type: undefined,
			message: 'x'
		});
	});

	it('drops the page query and invite token from stack frames', () => {
		const page = 'https://toebeans.co.za/join/secret-token?returnTo=%2Fmore#x';
		const scrubbed = scrubBrowserEvent({
			type: undefined,
			exception: {
				values: [
					{
						type: 'Error',
						stacktrace: {
							frames: [
								{ filename: '/join/secret-token', abs_path: page },
								{ filename: 'https://toebeans.co.za/_app/immutable/chunks/a.js' }
							]
						}
					}
				]
			}
		});
		expect(scrubbed?.exception?.values?.[0]?.stacktrace?.frames).toEqual([
			{ filename: '/join/[token]', abs_path: 'https://toebeans.co.za/join/[token]' },
			{ filename: 'https://toebeans.co.za/_app/immutable/chunks/a.js' }
		]);
	});

	it("drops a report from Google's renderer", () => {
		const event: ErrorEvent = {
			type: undefined,
			exception: {
				values: [
					{
						type: 'Error',
						value: 'Rejected',
						stacktrace: {
							frames: [
								{ abs_path: 'https://toebeans.co.za/sign-in', lineno: 107 },
								{
									function: 'wrsParams.serviceWorkers.navigator.serviceWorker.register',
									filename: '<anonymous>'
								}
							]
						}
					}
				]
			}
		};
		expect(scrubBrowserEvent(event)).toBeNull();
	});
});
