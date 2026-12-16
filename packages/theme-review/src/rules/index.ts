import type { Rule } from '../types'
import { THEME_015 } from './blocks'
import { THEME_014 } from './presets'
import { THEME_008, THEME_009, THEME_010, THEME_011, THEME_012 } from './php-scan'
import {
  THEME_001,
  THEME_002,
  THEME_003,
  THEME_004,
  THEME_005,
  THEME_006,
  THEME_007,
  THEME_013,
} from './structure'

/** Every rule, in id order. Add new rules here and nowhere else. */
export const RULES: Rule[] = [
  THEME_001,
  THEME_002,
  THEME_003,
  THEME_004,
  THEME_005,
  THEME_006,
  THEME_007,
  THEME_008,
  THEME_009,
  THEME_010,
  THEME_011,
  THEME_012,
  THEME_013,
  THEME_014,
  THEME_015,
]
