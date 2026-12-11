import { describe, expect, it } from 'vitest';

import { registerSchema } from './auth.js';

describe('registerSchema', () => {
  it('accepts a valid registration, trimming the name and lowercasing the email', () => {
    const result = registerSchema.parse({
      name: '  Asha Rao  ',
      email: '  Asha.Rao@Example.COM ',
      password: 'secret123',
    });

    expect(result).toEqual({
      name: 'Asha Rao',
      email: 'asha.rao@example.com',
      password: 'secret123',
    });
  });
});
