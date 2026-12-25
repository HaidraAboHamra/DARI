import type { GuideField, GuideImage, GuideSource } from '@dari/contracts';

const osm = (type: 'node' | 'way', id: number): GuideSource => ({ title: 'OpenStreetMap: الموقع والاسم', url: `https://www.openstreetmap.org/${type}/${id}` });

/** Wikimedia Commons, CC BY-SA 3.0; resized only. */
const commons = (file: string, url: string, author: string, alt: string): GuideImage => ({
  url: `/guide-photos/${url}.jpg`,
  alt,
  author,
  license: 'CC BY-SA 3.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
  sourceUrl: `https://commons.wikimedia.org/wiki/File:${file}`,
});

export interface GuideDraft {
  slug: string;
  name: string;
  /** Slug of its pin (`osm-…`). */
  place: string;
  summary?: string;
  description?: string;
  history?: string;
  directions?: string;
  siteCondition?: string;
  images?: GuideImage[];
  sources: GuideSource[];
  unconfirmed: GuideField[];
  editorNote: string;
}

/**
 * Unpublished drafts, in every environment. Only what a listed source says is written, and it is
 * marked «يحتاج مراجعة»; what no source settles stays empty, with the disagreement in the note.
 */
export const GUIDE_DRAFTS: GuideDraft[] = [
  {
    slug: 'qalaat-shmemis',
    name: 'قلعة شميميس',
    place: 'osm-n572556364',
    summary: 'آثار قلعة أيوبية فوق مخروط بركاني خامد شمال غرب سلمية.',
    description: 'بقايا قلعة تقوم على القمة المسطحة لمخروط بركاني خامد، على بعد بضعة كيلومترات شمال غرب سلمية، وتُرى من طريق حماة – سلمية.',
    history: 'أعاد بناءها أسد الدين شيركوه صاحب حمص الأيوبي في القرن السابع الهجري (الثالث عشر الميلادي)، وتختلف المصادر في السنة بين 1228 و1231م. وتذكر المصادر أن المغول دمّروها سنة 1260م.',
    directions: 'القلعة شمال طريق حماة – سلمية عند الطرف الغربي لسلمية، ثم صعود على الأقدام قُدّر بنحو نصف ساعة (مصدر من عام 2013).',
    siteCondition: 'متهدمة في معظمها، بحسب وصف من عام 2013.',
    sources: [
      osm('node', 572556364),
      { title: 'Syria Photo Guide: Qalaat al-Shamamis (2013)', url: 'https://syriaphotoguide.com/?p=1702' },
      { title: 'Wikipedia: Shmemis', url: 'https://en.wikipedia.org/wiki/Shmemis' },
      { title: 'سانا (2025)', url: 'https://sana.sy/en/syria/2262908/' },
    ],
    images: [
      commons('Ash_Shmemis-sunset.jpg', 'shmemis-sunset', 'Heretiq', 'قلعة شميميس فوق تلتها عند الغروب، عام 2005'),
      commons('Shmemis_Castle.jpg', 'shmemis-castle', 'Jdowny', 'قلعة شميميس، عام 2009'),
    ],
    unconfirmed: ['summary', 'description', 'history', 'images', 'directions', 'siteCondition'],
    editorNote: 'أصل القلعة قبل الأيوبيين مختلف عليه: سانا تعيده إلى أواخر القرن الثاني قبل الميلاد، وويكيبيديا إلى القرن الأول قبل الميلاد، فلم يُكتب. وصف الحالة والصعود قديم (2013): يلزم من يزور الموقع ويؤكد حالته وسلامة الصعود قبل النشر.',
  },
  {
    slug: 'hammam-salamiyah',
    name: 'الحمام الأثري',
    place: 'osm-w1307234583',
    summary: 'حمّام قديم في وسط سلمية.',
    sources: [
      osm('way', 1307234583),
      { title: 'ويكيميديا كومنز: صور الحمام (2010)', url: 'https://commons.wikimedia.org/wiki/Category:Salamiyah_Hammam' },
      { title: 'Wikipedia: Salamiyah', url: 'https://en.wikipedia.org/wiki/Salamiyah' },
    ],
    images: [
      commons('Ottoman_Hammam_in_Salamiyah_1.jpg', 'hammam-1', 'Schumeru', 'الحمام الأثري في سلمية، عام 2010'),
      commons('Ottoman_Hammam_in_Salamiyah_3_Ceiling.jpg', 'hammam-ceiling', 'Schumeru', 'سقف الحمام الأثري، عام 2010'),
      commons('Ottoman_Hammam_in_Salamiyah_2.jpg', 'hammam-2', 'Schumeru', 'الحمام الأثري في سلمية، عام 2010'),
    ],
    unconfirmed: ['summary', 'images'],
    editorNote: 'زمن البناء مختلف عليه: أيوبي في ويكيبيديا الإنكليزية، وعثماني في وصف صور كومنز، وروماني الأساس في ويكيبيديا العربية، وكلها بلا مرجع. وُصف عام 2010 بأنه متحف، وأُعلن عن ترميمه؛ يلزم التأكد من حالته الآن وهل يُزار.',
  },
  {
    slug: 'maqam-imam-ismail',
    name: 'مقام الإمام إسماعيل',
    place: 'osm-w1117580004',
    summary: 'مسجد ومقام في سلمية يقصده الزوار.',
    sources: [
      osm('way', 1117580004),
      { title: 'Syria Photo Guide: Salamiyeh (2013)', url: 'https://syriaphotoguide.com/?p=1607' },
      { title: 'Monuments of Syria: Selemiye (2015)', url: 'https://monumentsofsyria.com/places/selemiye-%D8%A7%D9%84%D8%B3%D9%84%D9%85%D9%8A%D8%A9/' },
      { title: 'Wikipedia: Salamiyah', url: 'https://en.wikipedia.org/wiki/Salamiyah' },
    ],
    unconfirmed: ['summary'],
    editorNote: 'المصادر تختلف في صاحب المقام (الإمام إسماعيل أو الإمام عبد الله) وفي تواريخ البناء والترميم (1009، تسعينيات القرن الحادي عشر، 1991، 1993). موضوع ديني حساس: يُكتب التاريخ بعد مراجعة القائمين على المقام، مع آداب الزيارة وأوقاتها.',
  },
];

/** Draft route over real places. The order is a proposal for the reviewer. */
export const GUIDE_ROUTE_DRAFT = {
  slug: 'day-in-salamiyah',
  title: 'يوم في سلمية',
  summary: 'معالم وسط المدينة ثم قلعة شميميس.',
  stops: ['osm-w1117580004', 'osm-w1307234583', 'osm-w1307786203', 'osm-w1307234584', 'osm-n572556364'],
};
