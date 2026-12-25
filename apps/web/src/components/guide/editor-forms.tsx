'use client';

import { type AdminGuideArticle, type ContentStatus, GUIDE_FIELD_LABEL, type GuideField, type GuideImage, type GuideRoute, type GuideSource, type MediaUpload } from '@dari/contracts';
import { type ReactNode, useState } from 'react';
import { publishGuide, saveGuideArticle, saveGuideRoute } from '@/actions/guide';
import { useKeptForm } from '@/components/places/use-kept-form';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Textarea } from '@/components/ui/primitives';
import { GUIDE_TEXTS } from '@/lib/guide-form';

const ROWS: Partial<Record<GuideField, number>> = { description: 8, history: 8, directions: 4 };

function Saved({ message }: { message?: string | null }) {
  return message ? (
    <p role="status" className="rounded-2xl bg-success/10 px-4 py-3 text-sm font-medium text-success">
      {message}
    </p>
  ) : null;
}

/** «مؤكَّد»: someone checked this field against its source. */
function Confirmed({ field, unconfirmed }: { field: GuideField; unconfirmed: GuideField[] }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <input type="checkbox" name={`confirmed:${field}`} defaultChecked={!unconfirmed.includes(field)} className="size-5 accent-gold" />
      راجعتُ «{GUIDE_FIELD_LABEL[field]}» وهو صحيح
    </label>
  );
}

const Block = ({ children }: { children: ReactNode }) => <div className="flex flex-col gap-1 border-t border-sand/70 pt-4">{children}</div>;

export function ArticleEditor({ article: a }: { article: AdminGuideArticle }) {
  const { state, pending, onSubmit } = useKeptForm(saveGuideArticle.bind(null, a.slug));
  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-4 p-5">
      <Field label="الاسم" error={state.fieldErrors?.name}>
        <Input name="name" required maxLength={120} defaultValue={a.name} />
      </Field>
      {GUIDE_TEXTS.map((f) => (
        <Block key={f}>
          <Field label={GUIDE_FIELD_LABEL[f]} error={state.fieldErrors?.[f]}>
            <Textarea name={f} rows={ROWS[f] ?? 2} defaultValue={a[f] ?? ''} />
          </Field>
          <Confirmed field={f} unconfirmed={a.unconfirmed} />
        </Block>
      ))}
      <Block>
        <ImagesEditor initial={a.images} />
        <Confirmed field="images" unconfirmed={a.unconfirmed} />
      </Block>
      <Block>
        <SourcesEditor initial={a.sources} />
        <Confirmed field="sources" unconfirmed={a.unconfirmed} />
      </Block>
      <Block>
        <Field label="ملاحظة للمراجعين" hint="لا يراها الزوار." error={state.fieldErrors?.editorNote}>
          <Textarea name="editorNote" rows={4} defaultValue={a.editorNote ?? ''} />
        </Field>
      </Block>
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-navy">
        <input type="checkbox" name="reviewed" className="size-5 accent-gold" />
        راجعتُ الصفحة كلها اليوم
      </label>
      <FormError message={state.error} />
      <Saved message={state.ok ? state.message : null} />
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? 'نحفظ…' : 'احفظ'}
      </Button>
    </form>
  );
}

function ImagesEditor({ initial }: { initial: GuideImage[] }) {
  const [images, setImages] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const edit = (i: number, part: Partial<GuideImage>) => setImages((list) => list.map((x, j) => (i === j ? { ...x, ...part } : x)));

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.set('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body });
      const data = (await res.json()) as MediaUpload & { error?: { message: string } };
      if (!res.ok) throw new Error(data.error?.message ?? 'تعذر رفع الصورة');
      setImages((list) => [...list, { url: data.url, alt: '', author: '', license: '', licenseUrl: null, sourceUrl: null }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر رفع الصورة');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm font-semibold text-navy">الصور (الأولى هي الغلاف)</span>
      <input type="hidden" name="images" value={JSON.stringify(images)} />
      {images.map((img, i) => (
        <div key={img.url} className="flex flex-col gap-2 rounded-2xl border border-sand p-3">
          <img src={img.url} alt={img.alt} className="aspect-[3/2] w-full rounded-xl object-cover" />
          <Input required aria-label="وصف الصورة" placeholder="ماذا في الصورة؟" value={img.alt} onChange={(e) => edit(i, { alt: e.target.value })} />
          <Input required aria-label="صاحب الصورة" placeholder="صاحب الصورة" value={img.author} onChange={(e) => edit(i, { author: e.target.value })} />
          <Input required aria-label="الترخيص" placeholder="الترخيص، مثال: CC BY-SA 4.0 أو بإذن صاحبها" value={img.license} onChange={(e) => edit(i, { license: e.target.value })} />
          <Input type="url" dir="ltr" aria-label="رابط الترخيص" placeholder="رابط الترخيص (اختياري)" value={img.licenseUrl ?? ''} onChange={(e) => edit(i, { licenseUrl: e.target.value || null })} />
          <Input type="url" dir="ltr" aria-label="صفحة المصدر" placeholder="صفحة المصدر (اختياري)" value={img.sourceUrl ?? ''} onChange={(e) => edit(i, { sourceUrl: e.target.value || null })} />
          <div className="flex gap-2">
            {i > 0 && (
              <Button type="button" variant="ghost" onClick={() => setImages([img, ...images.filter((x) => x !== img)])}>
                اجعلها الغلاف
              </Button>
            )}
            <Button type="button" variant="danger" onClick={() => setImages(images.filter((x) => x !== img))}>
              احذف الصورة
            </Button>
          </div>
        </div>
      ))}
      <label className="inline-flex h-11 cursor-pointer items-center self-start rounded-full border border-navy/80 px-5 text-sm font-semibold text-navy focus-within:ring-2 focus-within:ring-gold">
        {busy ? 'جارٍ الرفع…' : '+ صورة'}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={busy || images.length >= 12}
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
      <p className="text-xs text-muted">لا ترفع صورة إلا إذا كانت لك أو كان ترخيصها يسمح بنشرها.</p>
      <FormError message={error} />
    </div>
  );
}

function SourcesEditor({ initial }: { initial: GuideSource[] }) {
  const [sources, setSources] = useState(initial);
  const edit = (i: number, part: Partial<GuideSource>) => setSources((list) => list.map((x, j) => (i === j ? { ...x, ...part } : x)));
  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm font-semibold text-navy">المصادر</span>
      <input type="hidden" name="sources" value={JSON.stringify(sources)} />
      {sources.map((s, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-2xl border border-sand p-3">
          <Input required aria-label="اسم المصدر" placeholder="اسم المصدر" value={s.title} onChange={(e) => edit(i, { title: e.target.value })} />
          <Input type="url" dir="ltr" aria-label="رابط المصدر" placeholder="الرابط (اختياري)" value={s.url ?? ''} onChange={(e) => edit(i, { url: e.target.value || null })} />
          <Button type="button" variant="danger" className="self-start" onClick={() => setSources(sources.filter((_, j) => j !== i))}>
            احذف المصدر
          </Button>
        </div>
      ))}
      <Button type="button" variant="secondary" className="self-start" disabled={sources.length >= 20} onClick={() => setSources([...sources, { title: '', url: null }])}>
        + مصدر
      </Button>
    </div>
  );
}

export function RouteEditor({ route: r }: { route: GuideRoute }) {
  const { state, pending, onSubmit } = useKeptForm(saveGuideRoute.bind(null, r.slug));
  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-4 p-5">
      <Field label="العنوان" error={state.fieldErrors?.title}>
        <Input name="title" required maxLength={120} defaultValue={r.title} />
      </Field>
      <Field label="نبذة" error={state.fieldErrors?.summary}>
        <Textarea name="summary" rows={2} defaultValue={r.summary ?? ''} />
      </Field>
      <Field label="الوصف" error={state.fieldErrors?.description}>
        <Textarea name="description" rows={6} defaultValue={r.description ?? ''} />
      </Field>
      <Field label="المدة" error={state.fieldErrors?.duration}>
        <Input name="duration" maxLength={120} defaultValue={r.duration ?? ''} />
      </Field>
      <FormError message={state.error} />
      <Saved message={state.ok ? state.message : null} />
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? 'نحفظ…' : 'احفظ'}
      </Button>
    </form>
  );
}

/** Publishes what is saved, and says first what is still missing. */
export function PublishForm({ kind, slug, status, blockers }: { kind: 'articles' | 'routes'; slug: string; status: ContentStatus; blockers: string[] }) {
  const { state, pending, onSubmit } = useKeptForm(publishGuide.bind(null, kind, slug));
  const live = status === 'published';
  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-3 p-5">
      <h2 className="text-lg font-bold text-navy">{live ? 'منشورة، يراها الناس' : 'مسودة، لا يراها الناس'}</h2>
      {!live && blockers.length > 0 && (
        <div className="text-sm leading-relaxed">
          <p className="font-semibold text-danger">قبل النشر:</p>
          <ul className="list-disc ps-5">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      )}
      <input type="hidden" name="published" value={live ? 'no' : 'yes'} />
      <FormError message={state.error} />
      <Saved message={state.ok ? state.message : null} />
      <Button type="submit" variant={live ? 'danger' : 'night'} disabled={pending || (!live && blockers.length > 0)}>
        {pending ? '…' : live ? 'أخفِها عن الناس' : 'انشرها'}
      </Button>
    </form>
  );
}
