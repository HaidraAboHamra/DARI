import type { Metadata } from 'next';
import { LegalDocumentView } from '@/components/legal/legal-document';

export const metadata: Metadata = { title: 'سياسة الخصوصية' };

export default function Page() {
  return <LegalDocumentView doc="privacy" />;
}
