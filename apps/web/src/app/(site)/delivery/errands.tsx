import type { ErrandType } from '@dari/contracts';
import type { ComponentProps, ReactNode } from 'react';
import { BagIcon, BoxIcon, PaperIcon } from '@/components/ui/icons';

export const ERRAND_ICON: Record<ErrandType, (p: ComponentProps<'svg'>) => ReactNode> = { buy_for_me: BagIcon, citizen_to_citizen: BoxIcon, document: PaperIcon };
