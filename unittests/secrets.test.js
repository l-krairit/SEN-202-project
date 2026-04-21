import { describe, test, expect, jest } from '@jest/globals';
import { requireClientSecret, requireAdminSecret } from '../server/src/middleware/secrets.js';

// Risk R5: auth middleware must reject any request that does not carry the correct secret.
// Secrets are defined in setup.js via process.env before config.js is loaded.
const CLIENT_SECRET = 'test-client-secret';
const ADMIN_SECRET  = 'test-admin-secret';

function makeRes() {
  const res = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
}

describe('requireClientSecret', () => {
  test('calls next() when the correct client secret is supplied', () => {
    const req  = { headers: { 'x-client-secret': CLIENT_SECRET } };
    const res  = makeRes();
    const next = jest.fn();

    requireClientSecret(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  test('returns 401 when the secret is incorrect', () => {
    const req  = { headers: { 'x-client-secret': 'wrong-secret' } };
    const res  = makeRes();
    const next = jest.fn();

    requireClientSecret(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  test('returns 401 when the header is entirely missing', () => {
    const req  = { headers: {} };
    const res  = makeRes();
    const next = jest.fn();

    requireClientSecret(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  test('returns 401 when the header value is an empty string', () => {
    const req  = { headers: { 'x-client-secret': '' } };
    const res  = makeRes();
    const next = jest.fn();

    requireClientSecret(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
  });

  test('response body contains the Unauthorized error key', () => {
    const req  = { headers: {} };
    const res  = makeRes();
    const next = jest.fn();

    requireClientSecret(req, res, next);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Unauthorized' })
    );
  });
});

describe('requireAdminSecret', () => {
  test('calls next() when the correct admin secret is supplied', () => {
    const req  = { headers: { 'x-admin-secret': ADMIN_SECRET } };
    const res  = makeRes();
    const next = jest.fn();

    requireAdminSecret(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
  });

  test('returns 401 when the admin secret is wrong', () => {
    const req  = { headers: { 'x-admin-secret': 'bad-secret' } };
    const res  = makeRes();
    const next = jest.fn();

    requireAdminSecret(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  test('returns 401 when the admin header is missing', () => {
    const req  = { headers: {} };
    const res  = makeRes();
    const next = jest.fn();

    requireAdminSecret(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
  });

  test('rejects the client secret when presented to an admin endpoint', () => {
    // The two secrets must be independent — client secret must not unlock admin routes.
    const req  = { headers: { 'x-admin-secret': CLIENT_SECRET } };
    const res  = makeRes();
    const next = jest.fn();

    requireAdminSecret(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});
