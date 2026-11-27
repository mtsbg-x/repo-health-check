import { depsRules } from './deps';
import { docRules } from './doc';
import type { Rule } from './types';

export const allRules: Rule[] = [...docRules, ...depsRules];

export type { Rule, RuleContext } from './types';
