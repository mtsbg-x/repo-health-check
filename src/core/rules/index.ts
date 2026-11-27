import { docRules } from './doc';
import type { Rule } from './types';

export const allRules: Rule[] = [...docRules];

export type { Rule, RuleContext } from './types';
