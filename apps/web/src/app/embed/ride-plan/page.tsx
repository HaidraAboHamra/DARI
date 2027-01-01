import type { Metadata } from 'next';
import { PlanMap } from '@/components/rides/plan-map';

export const metadata: Metadata = { title: 'المشوار على الخريطة', robots: { index: false } };

/** For the app: both places and the cars around, before anything is ordered. */
export default function EmbeddedRidePlan() {
  return <main className="fixed inset-0"><PlanMap /></main>;
}
