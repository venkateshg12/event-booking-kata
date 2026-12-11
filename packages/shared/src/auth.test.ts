import { describe, expect, it } from 'vitest';

import { registerSchema } from './auth.js';

const validRegistration = {
  name: 'Asha Rao',
  email: 'asha.rao@example.com',
  password: 'secret123',
  confirmPassword: 'secret123',
};

const withPassword = (password: string) => ({
  ...validRegistration,
  password,
  confirmPassword: password,
});

describe('registerSchema', () => {
  it('accepts a valid registration, trimming the name and lowercasing the email', () => {
    const result = registerSchema.parse({
      ...validRegistration,
      name: '  Asha Rao  ',
      email: '  Asha.Rao@Example.COM ',
    });

    expect(result).toEqual(validRegistration);
  });

  it('rejects an invalid email', () => {
    const result = registerSchema.safeParse({ ...validRegistration, email: 'not-an-email' });

    expect(result.success).toBe(false);
  });

  describe('password', () => {
    it('rejects a password shorter than 8 characters', () => {
      expect(registerSchema.safeParse(withPassword('1234567')).success).toBe(false);
    });

    it('rejects a password longer than 72 characters (bcrypt ignores the rest)', () => {
      expect(registerSchema.safeParse(withPassword('a'.repeat(73))).success).toBe(false);
    });

    it('accepts passwords of exactly 8 and exactly 72 characters', () => {
      expect(registerSchema.safeParse(withPassword('a'.repeat(8))).success).toBe(true);
      expect(registerSchema.safeParse(withPassword('a'.repeat(72))).success).toBe(true);
    });

    it('rejects passwords that do not match', () => {
      const result = registerSchema.safeParse({
        ...validRegistration,
        confirmPassword: 'other123',
      });

      expect(result.success).toBe(false);
    });
  });

  describe('name', () => {
    it('rejects a missing name', () => {
      const result = registerSchema.safeParse({ ...validRegistration, name: undefined });

      expect(result.success).toBe(false);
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
