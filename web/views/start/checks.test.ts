import { describe, expect, it } from 'vitest';
import { Email, Password } from '../../../shared/schema.ts';
import { LEAST, MOST, emailProblem, isInside, lengthWords, nameProblem, passwordProblem, resetCommand } from './checks.ts';

describe('names', () => {
  it('needs something other than spaces', () => {
    expect(nameProblem('  ')).toBe('Type a name');
    expect(nameProblem(' Priya ')).toBeNull();
    expect(nameProblem('n'.repeat(121))).toMatch(/too long/);
  });
});

describe('email addresses', () => {
  it('takes what the server takes', () => {
    for (const email of ['kim@example.com', ' Kim@Example.com ', 'a.b+c@mail.example.org']) {
      expect(emailProblem(email)).toBeNull();
      expect(Email.safeParse(email).success).toBe(true);
    }
  });
  it('says what is wrong with the rest', () => {
    expect(emailProblem(' ')).toBe('Type an email address');
    expect(emailProblem('kim')).toMatch(/whole email address/);
    expect(emailProblem('kim@example')).toMatch(/whole email address/);
  });
});

describe('passwords', () => {
  it('judges them by length alone, the way the server does', () => {
    for (const password of ['', 'short', 'aaaaaaaaa', 'aaaaaaaaaa', 'maple river lantern', 'x'.repeat(MOST), 'x'.repeat(MOST + 1)]) {
      expect(passwordProblem(password) === null).toBe(Password.safeParse(password).success);
      expect(lengthWords(password).enough).toBe(Password.safeParse(password).success);
    }
  });
  it('counts down as it is typed', () => {
    expect(lengthWords('').words).toContain(`${LEAST} characters`);
    expect(lengthWords('abcdef').words).toBe('4 more to go');
    expect(lengthWords('abcdefghij').words).toBe('Long enough');
    expect(lengthWords('maple river lantern').words).toBe('Good and long');
    expect(lengthWords('x'.repeat(MOST + 3)).words).toBe('Too long by 3');
  });
});

describe('where to go after signing in', () => {
  it('stays inside Farend', () => {
    expect(isInside('/sites/brewery?at=device.core')).toBe(true);
    for (const path of [null, '', 'sites', '//elsewhere.example', '/\\elsewhere.example', 'https://elsewhere.example']) expect(isInside(path)).toBe(false);
  });
});

describe('the reset command', () => {
  it('fills in the address that was typed', () => {
    expect(resetCommand(' Priya@Saltbush.example ')).toBe('node dist/farend.mjs --reset-password priya@saltbush.example');
  });
  it('never puts anything a terminal would act on into it', () => {
    for (const email of ['', 'priya', 'a@b.example; rm -rf /', '$(x)@b.example', '`x`@b.example', '-x@b.example', 'a b@c.example', "o'hara@b.example"]) {
      expect(resetCommand(email)).toBe('node dist/farend.mjs --reset-password you@example.com');
    }
  });
});
