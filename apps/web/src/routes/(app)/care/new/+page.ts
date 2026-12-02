// Adding a care task (ui.md J6): `?date=` to start from, if any. A starter plan prompt (D54) opens
// it with `?dog=`, `?category=` and `?title=` filled in and the date left for the person.
import { CareCategory } from '@toe-beans/contracts';
import { isPlainDate, todayIn } from '#lib/planner/dates.js';

export async function load({ url, parent }) {
	const { household } = await parent();
	const date = url.searchParams.get('date');
	const category = CareCategory.safeParse(url.searchParams.get('category'));
	const title = url.searchParams.get('title')?.trim().slice(0, 80) ?? '';
	return {
		today: todayIn(household.timeZone),
		date: isPlainDate(date) ? date : '',
		dogId: url.searchParams.get('dog') ?? '',
		category: category.success ? category.data : null,
		title
	};
}
