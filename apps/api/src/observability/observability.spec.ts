import { levelsFrom } from './json-logger.js';
import { resolveRequestId } from './request-context.js';

describe('observability helpers', () => {
  it('maps a minimum level to the enabled levels', () => {
    expect(levelsFrom('warn')).toEqual(['fatal', 'error', 'warn']);
    expect(levelsFrom('verbose')).toHaveLength(6);
  });

  it('keeps safe request ids and replaces others', () => {
    expect(resolveRequestId('abc-1.2:3_4')).toBe('abc-1.2:3_4');
    for (const bad of [undefined, '', 'a b', 'x'.repeat(129), ['a']]) {
      expect(resolveRequestId(bad)).toMatch(/^[0-9a-f-]{36}$/);
    }
  });
});
