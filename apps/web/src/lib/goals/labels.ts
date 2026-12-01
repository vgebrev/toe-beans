// Training goals in words (ui.md §4.5, D52): the stages, a goal's history as lines, and when its
// stage was last set. The stage is the caregivers' call; nothing here judges it from outcomes.
import type { Goal, GoalStage } from '@toe-beans/contracts';
import { dayPhrase, formatDate, todayIn } from '#lib/planner/dates.js';

export const GOAL_STAGES: readonly GoalStage[] = ['introduced', 'developing', 'reliable'];

export const stageLabels: Record<GoalStage, { label: string; hint: string; step: 1 | 2 | 3 }> = {
	introduced: { label: 'Introduced', hint: 'Just started: learning what it means', step: 1 },
	developing: { label: 'Developing', hint: 'Getting it, with help or in easy places', step: 2 },
	reliable: { label: 'Reliable', hint: 'Does it here, nearly every time', step: 3 }
};

const rank = (stage: GoalStage) => stageLabels[stage].step;

/** The household's day an instant fell on. */
export const dayOf = (iso: string, timeZone: string): string => todayIn(timeZone, new Date(iso));

type Entry = Goal['history'][number];

/**
 * One history entry as a line: "Reliable · in the kitchen", or "Moved on: Developing · in the
 * garden" when the context changed and the stage went down. `before` is the entry before it.
 */
export function historyText(entry: Entry, before: Entry | undefined): string {
	const where = entry.context ? ` · ${entry.context}` : '';
	switch (entry.event) {
		case 'started':
			return `Set at ${stageLabels[entry.stage].label}${where}`;
		case 'achieved':
			return 'Achieved';
		case 'set_aside':
			return 'Set aside';
		case 'reopened':
			return 'Back to work on';
		case 'changed': {
			const movedOn =
				before !== undefined &&
				before.context !== entry.context &&
				entry.context !== undefined &&
				rank(entry.stage) < rank(before.stage);
			return `${movedOn ? 'Moved on: ' : ''}${stageLabels[entry.stage].label}${where}`;
		}
	}
}

/** When the goal reached its current stage: the oldest of the latest run of entries at it. */
export function stageSince(goal: Goal): string | undefined {
	let since: string | undefined;
	for (const entry of goal.history) {
		if (entry.stage !== goal.stage) break;
		if (entry.event === 'started' || entry.event === 'changed') since = entry.at;
	}
	return since;
}

/** "Developing since Tue 12 Nov · practised yesterday", for a goal's card. */
export function goalSummary(goal: Goal, timeZone: string, now = new Date()): string {
	const today = todayIn(timeZone, now);
	const since = stageSince(goal);
	const parts = [
		since
			? `${stageLabels[goal.stage].label} since ${formatDate(dayOf(since, timeZone), undefined, undefined, today)}`
			: stageLabels[goal.stage].label
	];
	const last = goal.recent[0];
	parts.push(
		last ? `practised ${dayPhrase(dayOf(last.practisedAt, timeZone), today)}` : 'not practised yet'
	);
	return parts.join(' · ');
}
