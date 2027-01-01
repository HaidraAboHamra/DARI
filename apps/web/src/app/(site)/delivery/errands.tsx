import type { ErrandType } from '@dari/contracts';
import type { ComponentProps, ReactNode } from 'react';
import { BagIcon, BoxIcon, PaperIcon } from '@/components/ui/icons';

/** How each kind of errand introduces itself, here and on the home page. */
export const ERRANDS: Record<ErrandType, { Icon: (p: ComponentProps<'svg'>) => ReactNode; hint: string; ask: string; example: string }> = {
  buy_for_me: { Icon: BagIcon, hint: 'من أي محل', ask: 'ماذا نشتري لك؟', example: 'ربطتا خبز، كيلو بندورة، علبة حليب' },
  citizen_to_citizen: { Icon: BoxIcon, hint: 'من باب إلى باب', ask: 'ما الغرض الذي ننقله؟', example: 'كيس ثياب، مفتاح، طبخة للأهل' },
  document: { Icon: PaperIcon, hint: 'معاملة أو ظرف', ask: 'ما الأوراق؟', example: 'ظرف فيه معاملة من مكتب المحامي' },
};
