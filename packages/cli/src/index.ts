import { build, type SiteOptions } from './build.js';
import { check, type CheckResult } from './check.js';

export { build, check, type SiteOptions, type CheckResult };

export async function verify(options: SiteOptions = {}): Promise<CheckResult> {
  await build(options);
  return check(options);
}
