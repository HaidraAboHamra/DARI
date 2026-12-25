import type { AdminGuideArticle } from '@dari/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArticleEditor, PublishForm } from '@/components/guide/editor-forms';
import { BackLink } from '@/components/ui/back-link';
import { ButtonLink } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/primitives';
import { apiOrNull } from '@/lib/api';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'تعديل صفحة في الدليل' };

export default async function GuideArticleAdminPage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = decodeURIComponent((await params).slug);
  await requirePermission(`/admin/guide/${encodeURIComponent(slug)}`, 'content.publish');
  const article = await apiOrNull<AdminGuideArticle>(`/admin/guide/articles/${encodeURIComponent(slug)}`);
  if (!article) notFound();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <BackLink href="/admin/guide">الدليل السياحي</BackLink>
      <PageHeader title={article.name}>
        <ButtonLink href={`/guide/${encodeURIComponent(article.slug)}`} variant="secondary">
          كما تظهر للزائر
        </ButtonLink>
      </PageHeader>
      <PublishForm kind="articles" slug={article.slug} status={article.status} blockers={article.blockers} />
      <ArticleEditor article={article} />
    </div>
  );
}
