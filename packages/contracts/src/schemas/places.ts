import { z } from 'zod';
import { openingHoursSchema } from './business';
import { cursorQuerySchema, idSchema, phoneSchema, urlSchema } from './common';

/** What the city file covers (west, south, east, north), Shmemis castle included. */
export const SALAMIYAH_BOUNDS = [36.95, 34.95, 37.15, 35.08] as const;
const [W, S, E, N] = SALAMIYAH_BOUNDS;
const OUTSIDE = 'الموقع خارج خريطة سلمية';
const lat = z.number().min(S, OUTSIDE).max(N, OUTSIDE);
const lng = z.number().min(W, OUTSIDE).max(E, OUTSIDE);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'اكتب الوقت هكذا: 20:00');
const day = z.iso.date();

const name = z.string().trim().min(2, 'اكتب اسم المكان').max(120);
const addressHint = z.string().trim().min(2).max(200);
const note = z.string().trim().min(2).max(500);
/** Landlines too (033…), which the sign-in schema does not need. */
const phone = z
  .string()
  .trim()
  .transform((raw) => raw.replace(/[\s\-()]/g, ''))
  .transform((p) => (/^0[1-8]\d{6,9}$/.test(p) ? `+963${p.slice(1)}` : p))
  .pipe(phoneSchema);
const layer = z.string().trim().min(2).max(40);

export const SUGGESTION_KINDS = ['new', 'correction'] as const;
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];
export const SUGGESTION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];
export const MAX_SUGGESTION_PHOTOS = 3;

/** The fields a visitor may propose. In a correction, only what they say is wrong. */
export const placeProposalSchema = z.object({
  name: name.optional(),
  layer: layer.optional(),
  addressHint: addressHint.optional(),
  lat: lat.optional(),
  lng: lng.optional(),
  phone: phone.optional(),
  whatsapp: phoneSchema.optional(),
  openingHours: openingHoursSchema.min(1).optional(),
});
export type PlaceProposal = z.infer<typeof placeProposalSchema>;

const suggestionBase = {
  /** Made by the sender's device: sending the same suggestion twice stores it once. */
  clientKey: idSchema,
  note: note.optional(),
  photos: z.array(urlSchema).max(MAX_SUGGESTION_PHOTOS).default([]),
};

export const createSuggestionSchema = z
  .discriminatedUnion('kind', [
    z.object({
      ...suggestionBase,
      kind: z.literal('new'),
      city: z.string().trim().min(2).max(60),
      proposal: placeProposalSchema.extend({ name, layer, lat, lng }),
    }),
    z.object({
      ...suggestionBase,
      kind: z.literal('correction'),
      placeId: idSchema,
      proposal: placeProposalSchema.default({}),
      /** «المكان لم يعد موجوداً». */
      gone: z.boolean().default(false),
    }),
  ])
  .superRefine((s, ctx) => {
    if ((s.proposal.lat === undefined) !== (s.proposal.lng === undefined)) ctx.addIssue({ code: 'custom', path: ['proposal', 'lat'], message: 'حدّد الموقع على الخريطة' });
    if (s.kind === 'correction' && !s.gone && !s.note && !s.photos.length && !Object.values(s.proposal).some((v) => v !== undefined))
      ctx.addIssue({ code: 'custom', path: ['note'], message: 'اكتب المعلومة الصحيحة أو ما الخطأ' });
  });
export type CreateSuggestionInput = z.infer<typeof createSuggestionSchema>;

/** A place as the manager saves it. `null` = unknown, shown as unknown. */
export const savePlaceSchema = z.object({
  name,
  layer,
  addressHint: addressHint.nullable(),
  lat,
  lng,
  phone: phone.nullable(),
  whatsapp: phoneSchema.nullable(),
  openingHours: openingHoursSchema.min(1).nullable(),
  published: z.boolean(),
  /** The manager checked the facts today: moves «آخر تحقق». */
  verified: z.boolean().default(false),
});
export type SavePlaceInput = z.infer<typeof savePlaceSchema>;

export const approveSuggestionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), place: savePlaceSchema }),
  /** «لم يعد موجوداً» confirmed: the place leaves the map. */
  z.object({ action: z.literal('remove') }),
]);
export type ApproveSuggestionInput = z.infer<typeof approveSuggestionSchema>;

export const rejectSuggestionSchema = z.object({ reason: z.string().trim().min(3, 'اكتب سبب الرفض ليصل لصاحب الاقتراح').max(300) });
export type RejectSuggestionInput = z.infer<typeof rejectSuggestionSchema>;

export const suggestionsQuerySchema = cursorQuerySchema.extend({ city: z.string().trim().min(2).max(60), status: z.enum(SUGGESTION_STATUSES).default('pending') });
export type SuggestionsQuery = z.infer<typeof suggestionsQuerySchema>;

export const adminPlacesQuerySchema = z.object({
  city: z.string().trim().min(2).max(60),
  q: z.string().trim().max(80).optional(),
  layer: layer.optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
export type AdminPlacesQuery = z.infer<typeof adminPlacesQuerySchema>;

/** How far ahead a duty table may be filled. */
export const MAX_DUTY_DAYS_AHEAD = 92;
export const dutyQuerySchema = z.object({ city: z.string().trim().min(2).max(60), from: day, to: day });
export type DutyQuery = z.infer<typeof dutyQuerySchema>;

/** Replaces the whole duty list of one day; an empty list clears it. */
export const saveDutySchema = z.object({
  city: z.string().trim().min(2).max(60),
  date: day,
  shifts: z
    .array(
      z
        .object({ placeId: idSchema, from: time.nullable(), to: time.nullable() })
        .refine((s) => (s.from === null) === (s.to === null), { path: ['to'], message: 'اكتب بداية المناوبة ونهايتها معاً، أو اترك الاثنتين' }),
    )
    .max(30)
    .refine((list) => new Set(list.map((s) => s.placeId)).size === list.length, 'الصيدلية مكررة في اليوم نفسه'),
});
export type SaveDutyInput = z.infer<typeof saveDutySchema>;
