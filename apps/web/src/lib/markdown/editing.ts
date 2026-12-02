// What the notes toolbar does to a textarea's text (ui.md §4.6): wraps the selection in bold or
// italic markers, or makes its lines a list, and says where the selection lands afterwards. A
// second press undoes the first. Plain functions, so they're tested without a browser.

export interface Edit {
	value: string;
	start: number;
	end: number;
}

/** Wraps the selection in `marker` (`**` or `_`), or unwraps it if it's already wrapped. */
export function toggleWrap(value: string, start: number, end: number, marker: string): Edit {
	const n = marker.length;
	const before = value.slice(0, start);
	const selected = value.slice(start, end);
	const after = value.slice(end);
	if (before.endsWith(marker) && after.startsWith(marker)) {
		return {
			value: before.slice(0, -n) + selected + after.slice(n),
			start: start - n,
			end: end - n
		};
	}
	if (selected.length >= 2 * n && selected.startsWith(marker) && selected.endsWith(marker)) {
		return { value: before + selected.slice(n, -n) + after, start, end: end - 2 * n };
	}
	// Spaces stay outside the markers, or Markdown wouldn't read them as bold.
	const lead = selected.length - selected.trimStart().length;
	const trail = selected.length - selected.trimEnd().length;
	const core = selected.trim();
	const wrapped =
		selected.slice(0, lead) + marker + core + marker + selected.slice(selected.length - trail);
	return {
		value: before + wrapped + after,
		start: start + lead + n,
		end: start + lead + n + core.length
	};
}

const BULLET = /^(\s*)[-*+] /;
const NUMBER = /^(\s*)\d+[.)] /;

/** Makes each line the selection touches a list item, or plain lines if they all already are. */
export function toggleList(
	value: string,
	start: number,
	end: number,
	kind: 'bullet' | 'number'
): Edit {
	const from = value.lastIndexOf('\n', start - 1) + 1;
	const next = value.indexOf('\n', end > start && value[end - 1] === '\n' ? end - 1 : end);
	const to = next === -1 ? value.length : next;
	const lines = value.slice(from, to).split('\n');
	const pattern = kind === 'bullet' ? BULLET : NUMBER;
	const filled = lines.filter((line) => line.trim() !== '');
	const undo = filled.length > 0 && filled.every((line) => pattern.test(line));
	let number = 0;
	const changed = lines.map((line) => {
		const bare = line.replace(BULLET, '$1').replace(NUMBER, '$1');
		if (undo) return bare;
		if (line.trim() === '' && lines.length > 1) return line;
		const indent = /^\s*/.exec(bare)![0];
		number++;
		return `${indent}${kind === 'bullet' ? '-' : `${number}.`} ${bare.slice(indent.length)}`;
	});
	const block = changed.join('\n');
	return {
		value: value.slice(0, from) + block + value.slice(to),
		start: lines.length === 1 ? from + block.length : from,
		end: from + block.length
	};
}

/**
 * Enter at the end of a list item starts the next one; on an empty item it ends the list.
 * Null when the caret isn't in a list item, so Enter does what it always does.
 */
export function continueList(value: string, caret: number): Edit | null {
	const from = value.lastIndexOf('\n', caret - 1) + 1;
	const line = value.slice(from, caret);
	const bullet = /^(\s*)([-*+]) /.exec(line);
	const number = /^(\s*)(\d+)([.)]) /.exec(line);
	const prefix = bullet ?? number;
	if (!prefix) return null;
	if (line.slice(prefix[0].length).trim() === '') {
		return { value: value.slice(0, from) + value.slice(caret), start: from, end: from };
	}
	const nextPrefix = bullet
		? `${bullet[1]}${bullet[2]} `
		: `${number![1]}${Number(number![2]) + 1}${number![3]} `;
	const insert = `\n${nextPrefix}`;
	const at = caret + insert.length;
	return { value: value.slice(0, caret) + insert + value.slice(caret), start: at, end: at };
}
