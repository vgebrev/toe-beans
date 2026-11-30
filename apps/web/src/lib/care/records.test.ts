import { describe, expect, it } from 'vitest';
import { formatKg, mapsHref, parseKg, telHref, weightChange } from './records.js';

describe('parseKg', () => {
	it('takes a decimal point or comma, and a trailing kg', () => {
		expect(parseKg('12.4')).toBe(12.4);
		expect(parseKg(' 12,4 ')).toBe(12.4);
		expect(parseKg('12.4 kg')).toBe(12.4);
		expect(parseKg('.5')).toBe(0.5);
		expect(parseKg('12')).toBe(12);
	});

	it("refuses what isn't a number", () => {
		for (const text of ['', 'twelve', '12.4.1', '-3', '1e3', '12 400'])
			expect(parseKg(text)).toBeNull();
	});
});

describe('weights in words', () => {
	it('formats to two decimals at most', () => {
		expect(formatKg(12.4, 'en')).toBe('12.4 kg');
		expect(formatKg(0.35, 'en')).toBe('0.35 kg');
	});

	it('says how a weight compares with the one before', () => {
		expect(weightChange(12.4, 11.8, 'en')).toBe('up 0.6 kg');
		expect(weightChange(11.8, 12.05, 'en')).toBe('down 0.25 kg');
		expect(weightChange(12, 12, 'en')).toBe('no change');
	});
});

describe('telHref', () => {
	it('keeps the digits and a leading plus', () => {
		expect(telHref('+27 (11) 555-0123')).toBe('tel:+27115550123');
	});
});

describe('mapsHref', () => {
	const address = '12 Main Road\nRondebosch, Cape Town';
	it('hands the address to the phone’s maps app on Android', () => {
		expect(mapsHref(address, true)).toBe(
			'geo:0,0?q=12%20Main%20Road%2C%20Rondebosch%2C%20Cape%20Town'
		);
	});
	it('uses Google Maps’ search elsewhere', () => {
		expect(mapsHref(address, false)).toBe(
			'https://www.google.com/maps/search/?api=1&query=12%20Main%20Road%2C%20Rondebosch%2C%20Cape%20Town'
		);
	});
});
