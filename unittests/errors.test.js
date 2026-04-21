import { describe, test, expect, jest } from '@jest/globals';
import { errorHandler, notFoundHandler } from '../server/src/middleware/errors.js';

// Risk R1: every error type must map to the correct HTTP status code so the server
// never silently crashes or leaks internal details to visitors.

function makeRes() {
  const res = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
}

const req  = {};
const next = jest.fn();

describe('errorHandler', () => {
  test('maps LIMIT_FILE_SIZE to 413', () => {
    const res = makeRes();
    errorHandler({ code: 'LIMIT_FILE_SIZE' }, req, res, next);
    expect(res.status).toHaveBeenCalledWith(413);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'File too large' }));
  });

  test('maps LIMIT_FILE_COUNT to 413', () => {
    const res = makeRes();
    errorHandler({ code: 'LIMIT_FILE_COUNT' }, req, res, next);
    expect(res.status).toHaveBeenCalledWith(413);
  });

  test('maps LIMIT_UNEXPECTED_FILE to 400', () => {
    const res = makeRes();
    errorHandler({ code: 'LIMIT_UNEXPECTED_FILE' }, req, res, next);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  test('maps SQLITE_CONSTRAINT_UNIQUE to 409', () => {
    const res = makeRes();
    errorHandler({ code: 'SQLITE_CONSTRAINT_UNIQUE' }, req, res, next);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Duplicate entry' }));
  });

  test('maps SQLITE_CONSTRAINT_FOREIGNKEY to 400', () => {
    const res = makeRes();
    errorHandler({ code: 'SQLITE_CONSTRAINT_FOREIGNKEY' }, req, res, next);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Invalid reference' }));
  });

  test('maps ValidationError to 400', () => {
    const res = makeRes();
    errorHandler({ name: 'ValidationError', message: 'field required' }, req, res, next);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Validation failed' }));
  });

  test('maps ENOENT (missing file) to 404', () => {
    const res = makeRes();
    errorHandler({ code: 'ENOENT' }, req, res, next);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'File not found' }));
  });

  test('maps EACCES (permission denied) to 500', () => {
    const res = makeRes();
    errorHandler({ code: 'EACCES' }, req, res, next);
    expect(res.status).toHaveBeenCalledWith(500);
  });

  test('defaults to 500 for any unknown error', () => {
    const res = makeRes();
    errorHandler(new Error('something unexpected'), req, res, next);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Internal server error' })
    );
  });
});

describe('notFoundHandler', () => {
  test('responds with 404', () => {
    const res = makeRes();
    notFoundHandler({ method: 'GET', path: '/nonexistent' }, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Not found' }));
  });

  test('includes the HTTP method and path in the details', () => {
    const res = makeRes();
    notFoundHandler({ method: 'DELETE', path: '/v1/ghost' }, res);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.stringContaining('DELETE'),
      })
    );
  });
});
