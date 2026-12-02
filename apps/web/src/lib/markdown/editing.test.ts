import { describe, expect, it } from 'vitest';
import { continueList, toggleList, toggleWrap } from './editing.js';

/** Writes `[` and `]` where an edit's selection starts and ends. */
function show({ value, start, end }: { value: string; start: number; end: number }) {
	return start === end
		? value.slice(0, start) + '|' + value.slice(start)
		: value.slice(0, start) + '[' + value.slice(start, end) + ']' + value.slice(end);
}

/** Reads a selection marked with `[` `]`, or a caret with `|`. */
function at(marked: string): [string, number, number] {
	const caret = marked.indexOf('|');
	if (caret !== -1) return [marked.slice(0, caret) + marked.slice(caret + 1), caret, caret];
	const start = marked.indexOf('[');
	const close = marked.indexOf(']');
	const value = marked.slice(0, start) + marked.slice(start + 1, close) + marked.slice(close + 1);
	return [value, start, close - 1];
}

describe('toggleWrap', () => {
	it('wraps the selection, keeping it selected', () => {
		expect(show(toggleWrap(...at('a [calm] dog'), '**'))).toBe('a **[calm]** dog');
	});

	it('leaves spaces outside the markers', () => {
		expect(show(toggleWrap(...at('a[ calm ]dog'), '_'))).toBe('a _[calm]_ dog');
	});

	it('puts the caret between empty markers', () => {
		expect(show(toggleWrap(...at('go |'), '**'))).toBe('go **|**');
	});

	it('unwraps on a second press, whether the markers are selected or not', () => {
		expect(show(toggleWrap(...at('a **[calm]** dog'), '**'))).toBe('a [calm] dog');
		expect(show(toggleWrap(...at('a [**calm**] dog'), '**'))).toBe('a [calm] dog');
	});
});

describe('toggleList', () => {
	it('makes the caret’s line a bullet', () => {
		expect(show(toggleList(...at('one\ntw|o\nthree'), 'bullet'))).toBe('one\n- two|\nthree');
	});

	it('numbers each selected line, skipping blank ones', () => {
		expect(show(toggleList(...at('[a\n\nb\nc]'), 'number'))).toBe('[1. a\n\n2. b\n3. c]');
	});

	it('turns bullets into numbers', () => {
		expect(show(toggleList(...at('[- a\n- b]'), 'number'))).toBe('[1. a\n2. b]');
	});

	it('undoes a list on a second press', () => {
		expect(show(toggleList(...at('[1. a\n2. b]'), 'number'))).toBe('[a\nb]');
	});

	it('starts a list on an empty line', () => {
		expect(show(toggleList(...at('|'), 'bullet'))).toBe('- |');
	});
});

describe('continueList', () => {
	it('starts the next item', () => {
		expect(show(continueList(...(at('- one|').slice(0, 2) as [string, number]))!)).toBe(
			'- one\n- |'
		);
		expect(show(continueList(...(at('1. one|').slice(0, 2) as [string, number]))!)).toBe(
			'1. one\n2. |'
		);
	});

	it('ends the list on an empty item', () => {
		expect(show(continueList(...(at('- one\n- |').slice(0, 2) as [string, number]))!)).toBe(
			'- one\n|'
		);
	});

	it('leaves Enter alone outside a list', () => {
		expect(continueList('plain', 5)).toBeNull();
	});
});
