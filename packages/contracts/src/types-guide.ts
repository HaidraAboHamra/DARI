import type { ContentStatus } from './enums';

/** A photo is shown only with its owner and licence. `url` is on our own server. */
export interface GuideImage {
  url: string;
  alt: string;
  author: string;
  license: string;
  licenseUrl: string | null;
  /** The page the photo came from. */
  sourceUrl: string | null;
}

export interface GuideSource {
  title: string;
  url: string | null;
}

/** What the guide says about a landmark. `null` = not known yet, never guessed. */
export interface GuideFacts {
  summary: string | null;
  description: string | null;
  history: string | null;
  images: GuideImage[];
  directions: string | null;
  bestTime: string | null;
  duration: string | null;
  siteCondition: string | null;
  safety: string | null;
  sources: GuideSource[];
}
export type GuideField = keyof GuideFacts;

export interface GuideCard {
  slug: string;
  name: string;
  summary: string | null;
  image: GuideImage | null;
  status: ContentStatus;
  /** Demo data («تجريبي»): never created in production. */
  isSample: boolean;
}

/** Where a landmark is; absent when its place left the map. */
export interface GuidePlace {
  slug: string;
  name: string;
  lat: number;
  lng: number;
}

export interface GuideArticle extends GuideFacts {
  slug: string;
  name: string;
  status: ContentStatus;
  isSample: boolean;
  place: GuidePlace | null;
  lastReviewedAt: string | null;
  /** Staff only («يحتاج مراجعة»): empty fields and unconfirmed ones. Empty for visitors. */
  needsReview: GuideField[];
  /** Staff only: what the sources disagree about. */
  editorNote: string | null;
}

/** A page as its editor sees it. */
export interface AdminGuideArticle extends GuideArticle {
  unconfirmed: GuideField[];
  /** What still stops it from being published; empty = ready. */
  blockers: string[];
}

export interface GuideRouteCard {
  slug: string;
  title: string;
  summary: string | null;
  stopCount: number;
  status: ContentStatus;
  isSample: boolean;
}

export interface GuideStop {
  place: GuidePlace;
  note: string | null;
  /** A paid stop: always labelled «إعلان». */
  isAd: boolean;
  /** The landmark's page, when it is published. */
  articleSlug: string | null;
}

export interface GuideRoute extends Omit<GuideRouteCard, 'stopCount'> {
  description: string | null;
  duration: string | null;
  stops: GuideStop[];
}

export interface GuideIndex {
  articles: GuideCard[];
  routes: GuideRouteCard[];
}
