import cors from 'cors';
import express from 'express';
import {
  contract,
  getElectionCount,
  hasVoted,
  provider,
  readAllElections,
  readElection,
  readVoteReceipts,
  readVoter,
  registerVoterOnChain,
  relayerAddress,
} from './chain.js';
import { createChallenge, parseAddress, requireAdmin, requireAuth, verifyChallenge } from './auth.js';
import { config } from './config.js';
import { store } from './store.js';

const app = express();
app.use(cors({ origin: config.corsOrigins }));
app.use(express.json({ limit: '20kb' }));

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function parseElectionId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 0) throw httpError(400, 'Invalid election id.');
  if (id >= (await getElectionCount())) throw httpError(404, 'Election not found.');
  return id;
}

// What a voter may see of their own request: the ID number is masked.
function publicRegistration(r) {
  if (!r) return null;
  const { idNumber, ...rest } = r;
  return { ...rest, idNumberMasked: idNumber.length > 4 ? `${'•'.repeat(idNumber.length - 4)}${idNumber.slice(-4)}` : '••••' };
}

// ───────────── Chain info ─────────────

app.get('/api/info', async (_req, res) => {
  const [network, blockNumber, electionCount, voterCount, owner, relayerIsAdmin] = await Promise.all([
    provider.getNetwork(),
    provider.getBlockNumber(),
    contract.electionCount(),
    contract.voterCount(),
    contract.owner(),
    relayerAddress ? contract.admins(relayerAddress) : false,
  ]);
  res.json({
    chainId: Number(network.chainId),
    blockNumber,
    contractAddress: config.contractAddress,
    owner,
    electionCount: Number(electionCount),
    voterCount: Number(voterCount),
    relayer: relayerAddress,
    relayerIsAdmin,
  });
});

// ───────────── Elections ─────────────

app.get('/api/elections', async (_req, res) => {
  res.json(await readAllElections());
});

app.get('/api/elections/:id', async (req, res) => {
  const id = await parseElectionId(req.params.id);
  const election = await readElection(id);
  if (req.query.voter) {
    election.hasVoted = await hasVoted(id, parseAddress(req.query.voter));
  }
  res.json(election);
});

app.get('/api/elections/:id/receipts', async (req, res) => {
  const id = await parseElectionId(req.params.id);
  res.json(await readVoteReceipts(id));
});

// ───────────── Voters ─────────────

app.get('/api/voters/:address', async (req, res) => {
  const address = parseAddress(req.params.address);
  const onChain = await readVoter(address);
  const request = store.byAddress(address);
  res.json({ address, ...onChain, requestStatus: request ? request.status : null });
});

// ───────────── Wallet sign-in ─────────────

app.get('/api/auth/nonce', (req, res) => {
  res.json(createChallenge(req.query.address));
});

app.post('/api/auth/verify', (req, res) => {
  const { address, signature } = req.body || {};
  res.json({ token: verifyChallenge(address, signature) });
});

// ───────────── Voter registration requests ─────────────

app.get('/api/registrations/me', requireAuth, (req, res) => {
  res.json(publicRegistration(store.byAddress(req.user.address)));
});

app.post('/api/registrations', requireAuth, async (req, res) => {
  const address = req.user.address;
  const fullName = String(req.body?.fullName ?? '').trim();
  const idNumber = String(req.body?.idNumber ?? '').trim();

  if (fullName.length < 2 || fullName.length > 80) throw httpError(400, 'Enter your full name (2 to 80 characters).');
  if (!/^[A-Za-z0-9-]{4,30}$/.test(idNumber)) {
    throw httpError(400, 'ID number must be 4 to 30 letters, digits or dashes.');
  }

  const { registered } = await readVoter(address);
  if (registered) throw httpError(409, 'This wallet is already a registered voter.');

  const existing = store.byAddress(address);
  if (existing?.status === 'pending') throw httpError(409, 'You already have a request waiting for review.');
  if (store.idNumberTakenBy(idNumber, address)) {
    throw httpError(409, 'This ID number is already registered with another wallet.');
  }

  res.status(201).json(publicRegistration(store.create({ address, fullName, idNumber })));
});

app.get('/api/registrations', requireAuth, requireAdmin, (_req, res) => {
  res.json(store.all());
});

app.post('/api/registrations/:id/approve', requireAuth, requireAdmin, async (req, res) => {
  const record = store.byId(req.params.id);
  if (!record) throw httpError(404, 'Registration request not found.');
  if (record.status !== 'pending') throw httpError(409, `This request was already ${record.status}.`);

  const txHash = await registerVoterOnChain(record.address);
  res.json(
    store.update(record.id, {
      status: 'approved',
      decidedAt: new Date().toISOString(),
      decidedBy: req.user.address,
      txHash,
    })
  );
});

app.post('/api/registrations/:id/reject', requireAuth, requireAdmin, (req, res) => {
  const record = store.byId(req.params.id);
  if (!record) throw httpError(404, 'Registration request not found.');
  if (record.status !== 'pending') throw httpError(409, `This request was already ${record.status}.`);

  res.json(
    store.update(record.id, {
      status: 'rejected',
      decidedAt: new Date().toISOString(),
      decidedBy: req.user.address,
      reason: String(req.body?.reason ?? '').trim().slice(0, 200) || null,
    })
  );
});

// ───────────── Errors ─────────────

app.use((_req, _res, next) => next(httpError(404, 'Not found.')));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' });

  console.error(err);
  const chainDown = ['ECONNREFUSED', 'NETWORK_ERROR', 'TIMEOUT', 'SERVER_ERROR'].includes(err.code);
  const noContract = err.code === 'BAD_DATA' || err.code === 'CALL_EXCEPTION';
  if (chainDown) {
    return res.status(503).json({ error: `Cannot reach the blockchain node at ${config.rpcUrl}.` });
  }
  if (noContract) {
    return res.status(503).json({
      error: 'The voting contract did not respond. If the local chain was restarted, run "npm run deploy" again.',
    });
  }
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

app.listen(config.port, () => {
  console.log(`ChainVote API listening on http://localhost:${config.port}`);
  console.log(`  RPC:      ${config.rpcUrl}`);
  console.log(`  Contract: ${config.contractAddress}`);
  console.log(`  Relayer:  ${relayerAddress ?? 'not configured'}`);
});
