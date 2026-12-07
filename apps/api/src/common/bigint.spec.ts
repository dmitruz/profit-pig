import { parseId } from './bigint.js';

describe('parseId', () => {
  it.each(['1', '42', '9223372036854775807'])('accepts %s', (v) =>
    expect(parseId(v)).toBe(BigInt(v)),
  );
  it.each(['', '0', '-1', '01', '1.5', 'abc', '1e3', '99999999999999999999'])(
    'rejects %s',
    (v) => expect(parseId(v)).toBeNull(),
  );
});
