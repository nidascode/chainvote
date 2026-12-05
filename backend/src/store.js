// Voter registration requests. Personal details stay off-chain in a JSON file;
// only the approved wallet address is ever written to the blockchain.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.js';

const file = join(config.dataDir, 'registrations.json');

let registrations = [];
if (existsSync(file)) {
  registrations = JSON.parse(readFileSync(file, 'utf8'));
}

function save() {
  mkdirSync(config.dataDir, { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(registrations, null, 2));
  renameSync(tmp, file); // write-then-rename so a crash never leaves a half-written file
}

export const store = {
  all() {
    return [...registrations].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  byId(id) {
    return registrations.find((r) => r.id === id) || null;
  },

  /** Latest request made by a wallet. */
  byAddress(address) {
    return this.all().find((r) => r.address === address) || null;
  },

  /** A live (pending or approved) request from another wallet using the same ID number. */
  idNumberTakenBy(idNumber, exceptAddress) {
    const key = idNumber.toLowerCase();
    return (
      registrations.find(
        (r) => r.idNumber.toLowerCase() === key && r.address !== exceptAddress && r.status !== 'rejected'
      ) || null
    );
  },

  create({ address, fullName, idNumber }) {
    const record = {
      id: randomUUID(),
      address,
      fullName,
      idNumber,
      status: 'pending',
      createdAt: new Date().toISOString(),
      decidedAt: null,
      decidedBy: null,
      txHash: null,
      reason: null,
    };
    registrations.push(record);
    save();
    return record;
  },

  update(id, patch) {
    const record = this.byId(id);
    if (!record) return null;
    Object.assign(record, patch);
    save();
    return record;
  },
};
