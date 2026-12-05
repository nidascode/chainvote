import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const artifactPath = fileURLToPath(new URL('./contract/VotingSystem.json', import.meta.url));
if (!existsSync(artifactPath)) {
  console.error(
    '\nContract artifact not found. Start a chain and deploy first:\n' +
      '  npm run chain    (in one terminal)\n' +
      '  npm run deploy   (in another)\n'
  );
  process.exit(1);
}
const artifact = JSON.parse(readFileSync(artifactPath, 'utf8'));

const rpcUrl = process.env.RPC_URL || 'http://127.0.0.1:8545';
const isLocalRpc = /\/\/(127\.0\.0\.1|localhost)[:/]/.test(rpcUrl);

// Hardhat's well-known test account #1. It is public, holds no real funds and
// is only ever used as a fallback against a local chain.
const HARDHAT_ACCOUNT_1_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d';

if (!process.env.JWT_SECRET && !isLocalRpc) {
  console.warn('JWT_SECRET is not set: sessions will be invalidated on every restart.');
}

export const config = {
  port: Number(process.env.PORT || 4000),
  rpcUrl,
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  jwtSecret: process.env.JWT_SECRET || randomBytes(32).toString('hex'),
  relayerKey: process.env.RELAYER_PRIVATE_KEY || (isLocalRpc ? HARDHAT_ACCOUNT_1_KEY : null),
  contractAddress: process.env.CONTRACT_ADDRESS || artifact.address,
  deployBlock: Number(process.env.DEPLOY_BLOCK || artifact.deployBlock || 0),
  abi: artifact.abi,
  dataDir: fileURLToPath(new URL('../data/', import.meta.url)),
};
