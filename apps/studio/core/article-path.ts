import { calendarDay } from '../../../packages/theme/src/lib/date-display.js';
import { normalizedDate } from '../../../packages/theme/src/lib/date-parts.js';
import type { Repository } from '../shared/repository.js';
import { StudioError } from './errors.js';
import { listRepositoryText } from './repository-text.js';

const alphabet = 'abcdefghijklmnopqrstuvwxyz';

export async function generateArticlePath(repository: Repository, date: string, timeZone?: string): Promise<string> {
  const day = calendarDay(normalizedDate(date), timeZone);
  if (!day) throw new StudioError(400, '请选择有效的日期和时间');

  // Only scan when assigning a path. Also reserve URLs used by aliases and drafts.
  const documents = await listRepositoryText(repository);
  for (let attempt = 0; attempt < 10; attempt++) {
    const randomValues = crypto.getRandomValues(new Uint32Array(5));
    let suffix = '';
    for (const value of randomValues) {
      suffix += alphabet[value % alphabet.length];
    }
    const candidate = day + '-' + suffix;
    if (!documents.some(document => document.text.includes(candidate))) return candidate;
  }
  throw new StudioError(409, '未能生成可用的文章路径，请重试或手动填写路径');
}
