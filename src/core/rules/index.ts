import { depsRules } from './deps';
import { docRules } from './doc';
import { pathRules } from './paths';
import { scriptRules } from './scripts';
import { secretRules } from './secrets';
import type { Rule } from './types';

export const allRules: Rule[] = [
  ...docRules,
  ...depsRules,
  ...scriptRules,
  ...pathRules,
  ...secretRules
];

export type { Rule, RuleContext } from './types';
