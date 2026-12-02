import { describe, expect, it } from 'vitest';
import { notesHtml, notesSummary } from './notes.js';

describe('notesHtml', () => {
	it('keeps line breaks as typed', () => {
		expect(notesHtml('Hide a treat\nunder a cup\n\nThen release')).toBe(
			'<p>Hide a treat<br>under a cup</p>\n<p>Then release</p>\n'
		);
	});

	it('renders bold, italic and lists', () => {
		const html = notesHtml('**Calm** and *slow*\n\n- one\n- two\n\n1. first\n2. second');
		expect(html).toContain('<strong>Calm</strong>');
		expect(html).toContain('<em>slow</em>');
		expect(html).toContain('<ul>\n<li>one</li>\n<li>two</li>\n</ul>');
		expect(html).toContain('<ol>\n<li>first</li>\n<li>second</li>\n</ol>');
	});

	it('shows raw HTML as text, block and inline', () => {
		const html = notesHtml(
			'<script>alert(1)</script>\n\nA <img src=x onerror="alert(1)"> treat <b>here</b>'
		);
		expect(html).not.toMatch(/<script|<img|<b>/i);
		expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
		expect(html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
	});

	it('links only to web and mail addresses, in a new tab', () => {
		expect(notesHtml('[guide](https://example.com/a?b=1&c=2)')).toBe(
			'<p><a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer nofollow">guide</a></p>\n'
		);
		expect(notesHtml('[x](javascript:alert(1))')).toBe('<p>x</p>\n');
		expect(notesHtml('[x](JAVASCRIPT:alert(1))')).toBe('<p>x</p>\n');
		expect(notesHtml('[x](data:text/html,<script>alert(1)</script>)')).not.toContain('href');
		expect(notesHtml('[x](/settings)')).toBe('<p>x</p>\n');
		expect(notesHtml('see https://example.com')).toContain('href="https://example.com/"');
	});

	it('quotes in a link stay inside the attribute', () => {
		expect(notesHtml('[x](https://example.com/"onmouseover="alert(1))')).not.toMatch(
			/"\s*onmouseover=/
		);
	});

	it('shows an image as its text, and a heading as a bold line', () => {
		expect(notesHtml('![a cup](https://example.com/cup.png)')).toBe('<p>a cup</p>\n');
		expect(notesHtml('# Setup')).toBe('<p><strong>Setup</strong></p>\n');
	});

	it('escapes text, so entities and angle brackets show as typed', () => {
		expect(notesHtml('5 < 6 & "quoted"')).toBe('<p>5 &lt; 6 &amp; &quot;quoted&quot;</p>\n');
	});
});

describe('notesSummary', () => {
	it('is one line of plain text', () => {
		expect(notesSummary('**Calm** and *slow*\n\n- one\n- two\n\n[guide](https://x.org)')).toBe(
			'Calm and slow one two guide'
		);
	});

	it('keeps HTML as the text it is', () => {
		expect(notesSummary('A <b>treat</b>')).toBe('A <b> treat </b>');
	});
});
