// Which end of a list comes first (backlog P1-I, ui.md §5.1). A paged list (History, Care's *Done
// and cancelled*) passes it to the API as `order`, so the database sorts it; the backend's
// application holds the same list.
export const listOrders = ['newest', 'oldest'] as const;
export type ListOrder = (typeof listOrders)[number];
