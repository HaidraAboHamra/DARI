import type { Metadata } from 'next';
import { LegalDocumentView } from '@/components/legal/legal-document';

export const metadata: Metadata = { title: 'شروط الاستخدام' };

export default function Page() {
  return <LegalDocumentView doc="terms" />;
}
