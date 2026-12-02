// A dog's starter plan (architecture D54, FR-13): /api/v1/dogs/:id/starter-plan, and
// /api/v1/dogs/:id/starter-plan/dismissed/:key to set a suggestion aside or bring it back. A
// dismissal is a set membership, the same however often it's sent, so it takes no If-Match:
// there's nothing two people could overwrite (NFR-13). Someone with no household gets a 404, as if
// they'd asked for another household's dog (§4.4).
import type { StarterPlan as StarterPlanDto } from '@toe-beans/contracts';
import type { Viewer } from '../application/auth/auth.js';
import type { StarterPlans, StarterPlanView } from '../application/starter-plan/starter-plan.js';
import { checkpointKey, EARLY_UNTIL_WEEKS, exerciseKey } from '../domain/starter-plan.js';
import { isMember, noHousehold } from './member.js';
import { json, respond, type HttpResponse } from './response.js';

export interface StarterPlanHttp {
	get(viewer: Viewer, input: { dogId: string }): Promise<HttpResponse>;
	dismiss(viewer: Viewer, input: { dogId: string; key: string }): Promise<HttpResponse>;
	restore(viewer: Viewer, input: { dogId: string; key: string }): Promise<HttpResponse>;
}

export function starterPlanDto(plan: StarterPlanView): StarterPlanDto {
	const young = plan.ageWeeks !== undefined && plan.ageWeeks < EARLY_UNTIL_WEEKS;
	return {
		dog: plan.dog,
		...(plan.ageWeeks !== undefined && { ageWeeks: plan.ageWeeks }),
		exercises: plan.exercises.map(({ exercise: e, draft }) => ({
			key: exerciseKey(e.id),
			id: e.id,
			title: e.title,
			skillArea: e.skillArea,
			minutes: e.suggestedDurationMin,
			why: e.plan!.why,
			early: young && e.plan!.early,
			draft
		})),
		checkpoints: plan.checkpoints.map(({ checkpoint: c, draft }) => ({
			key: checkpointKey(c.id),
			id: c.id,
			title: c.title,
			category: c.category,
			text: c.text,
			draft
		})),
		dismissed: plan.dismissed.map((d) =>
			d.kind === 'exercise'
				? { key: exerciseKey(d.exercise.id), title: d.exercise.title }
				: { key: checkpointKey(d.checkpoint.id), title: d.checkpoint.title }
		)
	};
}

export function createStarterPlanHttp(plans: StarterPlans): StarterPlanHttp {
	const answer = (plan: StarterPlanView) => json(starterPlanDto(plan) satisfies StarterPlanDto);
	return {
		async get(viewer, { dogId }) {
			if (!isMember(viewer)) return noHousehold();
			return respond(await plans.get(viewer.member, dogId), answer);
		},
		async dismiss(viewer, { dogId, key }) {
			if (!isMember(viewer)) return noHousehold();
			return respond(await plans.dismiss(viewer.member, dogId, key), answer);
		},
		async restore(viewer, { dogId, key }) {
			if (!isMember(viewer)) return noHousehold();
			return respond(await plans.restore(viewer.member, dogId, key), answer);
		}
	};
}
