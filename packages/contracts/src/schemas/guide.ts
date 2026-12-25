import { z } from 'zod';
import { GUIDE_FIELDS } from '../domain/guide';
import type { GuideField } from '../types-guide';
import { urlSchema } from './common';

const text = (max: number) => z.string().trim().min(2).max(max).nullable();
/** Photos live on our server: an uploaded file, or one shipped with the site. */
const imageUrl = z.union([urlSchema, z.string().regex(/^\/(?!\/)[\w./-]+$/).max(300)]);

export const guideImageSchema = z.object({
  url: imageUrl,
  alt: z.string().trim().min(2, 'صف الصورة').max(200),
  author: z.string().trim().min(2, 'اكتب اسم صاحب الصورة').max(120),
  license: z.string().trim().min(2, 'اكتب ترخيص الصورة').max(120),
  licenseUrl: urlSchema.nullable(),
  sourceUrl: urlSchema.nullable(),
});
export const guideSourceSchema = z.object({ title: z.string().trim().min(2, 'اكتب اسم المصدر').max(200), url: urlSchema.nullable() });

export const saveGuideArticleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  summary: text(300),
  description: text(8000),
  history: text(8000),
  images: z.array(guideImageSchema).max(12),
  directions: text(2000),
  bestTime: text(300),
  duration: text(120),
  siteCondition: text(1000),
  safety: text(1000),
  sources: z.array(guideSourceSchema).max(20),
  /** Filled fields still waiting for someone to confirm them. */
  unconfirmed: z.array(z.enum(GUIDE_FIELDS as [GuideField, ...GuideField[]])),
  editorNote: text(2000),
  /** Someone checked the page today: moves «آخر مراجعة». */
  reviewed: z.boolean().default(false),
});
export type SaveGuideArticleInput = z.infer<typeof saveGuideArticleSchema>;

export const saveGuideRouteSchema = z.object({
  title: z.string().trim().min(2).max(120),
  summary: text(300),
  description: text(4000),
  duration: text(120),
});
export type SaveGuideRouteInput = z.infer<typeof saveGuideRouteSchema>;

export const publishGuideSchema = z.object({ published: z.boolean() });
