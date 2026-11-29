// Notes a household writes, such as how they do one of their own exercises (ui.md §4.6), shown
// as light Markdown: line breaks as typed, bold, italic, lists and links. Someone else in the
// household wrote them, so they're untrusted: raw HTML is shown as the text it is, links go only
// to web and mail addresses, and images are shown as their text (architecture D49).
import { Marked, type Token, type Tokens } from 'marked';

const escape = (text: string) =>
	text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');

/** Only web and mail links; anything else (javascript:, data:, a relative path) is text. */
function safeHref(href: string): string | null {
	try {
		const url = new URL(href);
		return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null;
	} catch {
		return null;
	}
}

const markdown = new Marked({
	gfm: true,
	breaks: true,
	renderer: {
		html({ text }: Tokens.HTML | Tokens.Tag) {
			return escape(text);
		},
		heading({ tokens }: Tokens.Heading) {
			return `<p><strong>${this.parser.parseInline(tokens)}</strong></p>\n`;
		},
		link({ href, tokens }: Tokens.Link) {
			const text = this.parser.parseInline(tokens);
			const safe = safeHref(href);
			return safe
				? `<a href="${escape(safe)}" target="_blank" rel="noopener noreferrer nofollow">${text}</a>`
				: text;
		},
		image({ text }: Tokens.Image) {
			return escape(text);
		},
		table({ raw }: Tokens.Table) {
			return `<p>${escape(raw.trim()).replace(/\n/g, '<br>')}</p>\n`;
		}
	}
});

/** The notes as HTML that's safe to put on the page. */
export function notesHtml(source: string): string {
	return markdown.parse(source, { async: false });
}

function plain(tokens: readonly Token[]): string {
	return tokens
		.map((token) => {
			if ('tokens' in token && token.tokens) return plain(token.tokens);
			if (token.type === 'list')
				return (token as Tokens.List).items.map((i) => plain(i.tokens)).join(' ');
			if (token.type === 'space' || token.type === 'hr' || token.type === 'br') return ' ';
			return 'text' in token ? token.text : '';
		})
		.join(' ');
}

/** The notes as one line of plain text, for a card's or a picker row's two-line summary. */
export function notesSummary(source: string): string {
	return plain(markdown.lexer(source)).replace(/\s+/g, ' ').trim();
}
