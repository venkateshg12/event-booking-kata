import { describe, expect, it } from 'vitest';

import { registerSchema } from './auth.js';

const validRegistration = {
  name: 'Asha Rao',
  email: 'asha.rao@example.com',
  password: 'secret123',
};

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

  it('rejects an invalid email', () => {
    const result = registerSchema.safeParse({ ...validRegistration, email: 'not-an-email' });

    expect(result.success).toBe(false);
  });

  describe('password', () => {
    it('rejects a password shorter than 8 characters', () => {
      const result = registerSchema.safeParse({ ...validRegistration, password: '1234567' });

      expect(result.success).toBe(false);
    });

    it('rejects a password longer than 72 characters (bcrypt ignores the rest)', () => {
      const result = registerSchema.safeParse({ ...validRegistration, password: 'a'.repeat(73) });

      expect(result.success).toBe(false);
    });

    it('accepts passwords of exactly 8 and exactly 72 characters', () => {
      expect(
        registerSchema.safeParse({ ...validRegistration, password: 'a'.repeat(8) }).success,
      ).toBe(true);
      expect(
        registerSchema.safeParse({ ...validRegistration, password: 'a'.repeat(72) }).success,
      ).toBe(true);
    });
  });

  describe('name', () => {
    it('rejects a missing name', () => {
      const { email, password } = validRegistration;

      expect(registerSchema.safeParse({ email, password }).success).toBe(false);
    });

    it('rejects a name that is only spaces', () => {
      const result = registerSchema.safeParse({ ...validRegistration, name: '   ' });

      expect(result.success).toBe(false);
    });

    it('rejects a name longer than 100 characters', () => {
      const result = registerSchema.safeParse({ ...validRegistration, name: 'a'.repeat(101) });

      expect(result.success).toBe(false);
    });
  });
});
