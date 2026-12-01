// A dog's last 7 days, /api/v1/dogs/:id/last-7-days (architecture D53, FR-14). Someone with no
// household gets a 404, as if they'd asked for another household's dog (§4.4).
import type { LastSevenDays as LastSevenDaysDto } from '@toe-beans/contracts';
import type { Viewer } from '../application/auth/auth.js';
import type { Progress } from '../application/progress/progress.js';
import { isMember, noHousehold } from './member.js';
import { json, respond, type HttpResponse } from './response.js';

export interface ProgressHttp {
	lastSevenDays(viewer: Viewer, input: { dogId: string }): Promise<HttpResponse>;
}

export function createProgressHttp(progress: Progress): ProgressHttp {
	return {
		async lastSevenDays(viewer, { dogId }) {
			if (!isMember(viewer)) return noHousehold();
			return respond(await progress.lastSevenDays(viewer.member, dogId), (summary) =>
				json(summary satisfies LastSevenDaysDto)
			);
		}
	};
}
