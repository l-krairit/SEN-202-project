// k6/helpers/auth.js — Returns auth header object for X-Client-Secret.
import { AUTH_HEADERS } from '../config.js';

export function authHeaders() {
  return AUTH_HEADERS;
}
