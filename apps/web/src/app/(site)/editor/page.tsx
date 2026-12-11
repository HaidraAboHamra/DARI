import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui/primitives';
import { requirePermission } from '@/lib/guards';
import { ArticleForm } from './article-form';

export const metadata: Metadata = { title: 'تحرير الأخبار' };

export default async function EditorPage() {
  await requirePermission('/editor', 'content.publish');
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="نبض المدينة — تحرير" subtitle="الأخبار تُنشر بعد التحقق المحلي (blueprint §11.2)" />
      <ArticleForm />
    </div>
  );
}
