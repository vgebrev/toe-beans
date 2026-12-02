// The curated exercise library (architecture §3.8, §5.2, FR-03, NFR-14). Exercises are content,
// not data: they're read from files, never written by the app, and the rules here gate what may
// ship.

/** FR-03's nine skill areas, in the order the library shows them. */
export const SKILL_AREAS = [
	'name-recognition',
	'recall',
	'toileting',
	'greetings',
	'settling',
	'doorbell',
	'barking',
	'loose-leash',
	'cats'
] as const;
export type SkillArea = (typeof SKILL_AREAS)[number];

export interface ExerciseSource {
	title: string;
	url: string;
	kind: 'article' | 'video';
}

/**
 * Where an exercise sits in the starter plan (FR-13, D54): the youngest age it's suggested at, the
 * exercises a dog should have started first, and whether it's best begun young. No upper age: an
 * older dog is offered everything. Reviewed on its own, so an exercise can ship before its place in
 * the plan is checked; an unreviewed plan isn't suggested in prod.
 */
export interface ExercisePlan {
	fromWeeks: number;
	after: readonly string[];
	/** Listed first while the dog is under `EARLY_UNTIL_WEEKS`: socialisation and toileting. */
	early: boolean;
	/** One line shown with the suggestion. */
	why: string;
	review?: { by: string; at: string };
}

export interface Exercise {
	/** A stable slug, e.g. `recall-basics`. Logs keep it, so it never changes once shipped. */
	id: string;
	/** Bumped on any substantive edit; logs keep the version they were practised against. */
	contentVersion: number;
	title: string;
	skillArea: SkillArea;
	goal: string;
	setup: string;
	steps: readonly string[];
	suggestedDurationMin: number;
	successCriteria: string;
	ifStruggling: string;
	safetyNotes?: string;
	sources: readonly ExerciseSource[];
	/** Who reviewed it, and when. Both or neither: without them it's a draft. */
	review?: { by: string; at: string };
	/** Flagged terms the reviewer read in context and kept (see `flaggedTerms`). */
	reviewedTerms: readonly string[];
	/** Left out, the exercise is never suggested by the starter plan. */
	plan?: ExercisePlan;
}

/**
 * Words that often signal punitive or aversive methods (NFR-14). A match isn't always wrong
 * ("the correct spot"), so the reviewer either rewrites it or lists the term in `reviewedTerms`.
 */
export const FLAGGED_TERMS: Readonly<Record<string, RegExp>> = {
	correct: /\bcorrect(?:s|ed|ing|ion|ions|ive)?\b/i,
	punish: /\bpunish(?:es|ed|ing|ment|ments)?\b/i,
	alpha: /\balpha\b/i,
	dominance: /\bdomina(?:nce|nt|te|tes|ting|tion)\b/i,
	'pack leader': /\bpack[- ]leader/i,
	submission: /\bsubmi(?:ssion|ssive|t)\b/i,
	'leash pop': /\b(?:leash|lead)[- ](?:pop|jerk|correction)s?\b/i,
	scruff: /\bscruff/i,
	'aversive collar': /\b(?:choke|prong|pinch|shock|e-|electric|spray|citronella)[- ]?collars?\b/i,
	'spray bottle': /\bspray(?:ing)? (?:bottle|water)\b/i,
	'physical force': /\b(?:hit|hitting|smack|smacking|slap|slapping|yank|yanking|jerk|jerking)\b/i,
	scold: /\b(?:scold|scolding|tell(?:ing)? (?:them|it|your puppy|your dog) off)\b/i,
	shout: /\b(?:shout|shouting|yell|yelling)\b/i,
	'rub nose': /\brub(?:bing)? (?:their|its|the puppy's|your puppy's) nose\b/i
};

const textOf = (e: Exercise): [field: string, text: string][] => [
	['title', e.title],
	['goal', e.goal],
	['setup', e.setup],
	...e.steps.map((s, i): [string, string] => [`steps[${i}]`, s]),
	['successCriteria', e.successCriteria],
	['ifStruggling', e.ifStruggling],
	...(e.safetyNotes ? [['safetyNotes', e.safetyNotes] as [string, string]] : []),
	...(e.plan ? [['plan.why', e.plan.why] as [string, string]] : [])
];

/** Every flagged term in the exercise's text, with where it was found. */
export function flaggedTerms(e: Exercise): { term: string; field: string }[] {
	const found: { term: string; field: string }[] = [];
	for (const [field, text] of textOf(e)) {
		for (const [term, pattern] of Object.entries(FLAGGED_TERMS)) {
			if (pattern.test(text)) found.push({ term, field });
		}
	}
	return found;
}

/**
 * What stops the library shipping: an unreviewed exercise, a flagged term nobody has looked at, a
 * stale acknowledgement, or a skill area with no exercise (architecture §3.8). Empty when it may ship.
 */
export function libraryProblems(exercises: readonly Exercise[]): string[] {
	const problems: string[] = [];
	for (const e of exercises) {
		if (!e.review) problems.push(`${e.id}: not reviewed yet (set reviewedBy and reviewedAt)`);
		const flagged = flaggedTerms(e);
		for (const { term, field } of flagged) {
			if (!e.reviewedTerms.includes(term)) {
				problems.push(
					`${e.id}: "${term}" in ${field} may describe an aversive method; reword it, or list it in reviewedTerms once checked`
				);
			}
		}
		for (const term of e.reviewedTerms) {
			if (!(term in FLAGGED_TERMS)) {
				problems.push(`${e.id}: reviewedTerms lists "${term}", which isn't a flagged term`);
			} else if (!flagged.some((f) => f.term === term)) {
				problems.push(`${e.id}: reviewedTerms lists "${term}", which no longer appears`);
			}
		}
	}
	problems.push(...planProblems(exercises));
	const covered = new Set(exercises.map((e) => e.skillArea));
	for (const area of SKILL_AREAS) {
		if (!covered.has(area)) problems.push(`no exercise covers the "${area}" skill area (FR-03)`);
	}
	return problems;
}

/**
 * A plan that can't be followed: an `after` naming no exercise, or itself, or a loop of them, which
 * would leave an exercise never suggested.
 */
function planProblems(exercises: readonly Exercise[]): string[] {
	const problems: string[] = [];
	const byId = new Map(exercises.map((e) => [e.id, e]));
	for (const e of exercises) {
		for (const id of e.plan?.after ?? []) {
			const first = byId.get(id);
			if (!first) problems.push(`${e.id}: plan.after names "${id}", which isn't in the library`);
			else if (!first.plan) problems.push(`${e.id}: plan.after names "${id}", which has no plan`);
		}
	}
	const looping = new Set<string>();
	const visit = (id: string, path: readonly string[]): void => {
		if (path.includes(id)) {
			looping.add(id);
			return;
		}
		for (const next of byId.get(id)?.plan?.after ?? []) visit(next, [...path, id]);
	};
	for (const e of exercises) if (e.plan) visit(e.id, []);
	for (const id of looping) problems.push(`${id}: plan.after leads back to itself`);
	return problems;
}

/** The library's order: by skill area, then as given (file name order). */
export function sortExercises(exercises: readonly Exercise[]): Exercise[] {
	const rank = (e: Exercise) => SKILL_AREAS.indexOf(e.skillArea);
	return [...exercises].sort((a, b) => rank(a) - rank(b));
}
