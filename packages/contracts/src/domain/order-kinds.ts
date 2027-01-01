import { ERRAND_LABEL, ERRAND_TEXT, type ErrandType } from './delivery';

/** What the first screen offers, in the order people ask for it: three errands, and a car for the person. */
export const ORDER_KINDS = ['buy_for_me', 'ride', 'citizen_to_citizen', 'document'] as const satisfies readonly (ErrandType | 'ride')[];
export type OrderKind = (typeof ORDER_KINDS)[number];

const errand = (t: ErrandType) => ({ label: ERRAND_LABEL[t], hint: ERRAND_TEXT[t].hint, href: `/delivery?type=${t}` });
/** The same addresses on the website and in the app. */
export const ORDER_KIND: Record<OrderKind, { label: string; hint: string; href: string }> = {
  buy_for_me: errand('buy_for_me'),
  ride: { label: 'وصّلني', hint: 'سيارة إلى وجهتك', href: '/go' },
  citizen_to_citizen: errand('citizen_to_citizen'),
  document: errand('document'),
};
