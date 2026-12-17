import { describe, expect, it } from 'vitest';
import { healthResponseSchema } from '../src/index';

describe('healthResponseSchema', () => {
  it('accepts a valid health payload', () => {
    expect(healthResponseSchema.parse({ status: 'ok', uptimeSeconds: 12 })).toEqual({
      status: 'ok',
      uptimeSeconds: 12,
    });
  });

  it('rejects an unknown status', () => {
    expect(healthResponseSchema.safeParse({ status: 'down', uptimeSeconds: 1 }).success).toBe(
      false,
    );
  });
});
