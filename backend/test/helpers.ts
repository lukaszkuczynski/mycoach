import { vi, type Mock } from 'vitest';

/** An unsigned JWT whose payload has the given `exp` (seconds). */
export function makeJwt(exp: number): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${enc({ alg: 'none' })}.${enc({ exp })}.sig`;
}

export const nowSec = () => Math.floor(Date.now() / 1000);

export const textResponse = (body: string, status = 200) => new Response(body, { status });

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Replaces global fetch with a mock; returns it for assertions. */
export function mockFetch(): Mock<typeof fetch> {
  const fn = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fn);
  return fn;
}

export const calledUrls = (fn: Mock<typeof fetch>) => fn.mock.calls.map(([url]) => String(url));

export const authHeader = (fn: Mock<typeof fetch>, call: number) =>
  (fn.mock.calls[call][1]?.headers as Record<string, string>).Authorization;
