// Wallet sign-in: the client signs a one-time message, the server checks the
// signature and issues a short-lived JWT. No passwords are involved.
import { randomBytes } from 'node:crypto';
import { getAddress, isAddress, verifyMessage } from 'ethers';
import jwt from 'jsonwebtoken';
import { isAdmin } from './chain.js';
import { config } from './config.js';

const NONCE_TTL_MS = 5 * 60 * 1000;
const TOKEN_TTL = '12h';
const pending = new Map(); // address -> { message, expires }

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export function parseAddress(value) {
  if (typeof value !== 'string' || !isAddress(value)) throw httpError(400, 'Invalid wallet address.');
  return getAddress(value);
}

export function createChallenge(rawAddress) {
  const address = parseAddress(rawAddress);
  const now = Date.now();
  for (const [key, entry] of pending) if (entry.expires < now) pending.delete(key);

  const message = [
    'ChainVote: sign this message to prove you own this wallet.',
    'It costs no gas and sends no transaction.',
    '',
    `Wallet: ${address}`,
    `Nonce: ${randomBytes(16).toString('hex')}`,
    `Issued: ${new Date(now).toISOString()}`,
  ].join('\n');
  pending.set(address, { message, expires: now + NONCE_TTL_MS });
  return { address, message };
}

export function verifyChallenge(rawAddress, signature) {
  const address = parseAddress(rawAddress);
  const entry = pending.get(address);
  pending.delete(address); // single use, whether it succeeds or not
  if (!entry || entry.expires < Date.now()) {
    throw httpError(401, 'Sign-in request expired. Please try again.');
  }

  let signer;
  try {
    signer = verifyMessage(entry.message, String(signature));
  } catch {
    throw httpError(401, 'Malformed signature.');
  }
  if (signer !== address) throw httpError(401, 'Signature does not match this wallet.');

  return jwt.sign({ sub: address }, config.jwtSecret, { expiresIn: TOKEN_TTL });
}

export function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(httpError(401, 'Sign in with your wallet first.'));
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    req.user = { address: getAddress(payload.sub) };
    next();
  } catch {
    next(httpError(401, 'Session expired. Please sign in again.'));
  }
}

// Admin status is read from the contract on every request, so revoking an
// admin on-chain takes effect immediately.
export async function requireAdmin(req, _res, next) {
  if (!(await isAdmin(req.user.address))) throw httpError(403, 'This wallet is not an election admin.');
  next();
}
