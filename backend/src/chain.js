import { Contract, JsonRpcProvider, Wallet } from 'ethers';
import { config } from './config.js';

export const provider = new JsonRpcProvider(config.rpcUrl);
export const contract = new Contract(config.contractAddress, config.abi, provider);

const relayer = config.relayerKey ? new Wallet(config.relayerKey, provider) : null;
const relayerContract = relayer ? contract.connect(relayer) : null;
export const relayerAddress = relayer ? relayer.address : null;

function statusOf(startTime, endTime, now = Math.floor(Date.now() / 1000)) {
  if (now < startTime) return 'upcoming';
  if (now < endTime) return 'active';
  return 'ended';
}

export async function getElectionCount() {
  return Number(await contract.electionCount());
}

export async function readElection(id) {
  const [e, rawCandidates] = await Promise.all([contract.getElection(id), contract.getCandidates(id)]);
  const candidates = rawCandidates.map((c, index) => ({
    id: index,
    name: c.name,
    voteCount: Number(c.voteCount),
  }));
  const startTime = Number(e.startTime);
  const endTime = Number(e.endTime);
  const top = Math.max(0, ...candidates.map((c) => c.voteCount));

  return {
    id,
    title: e.title,
    description: e.description,
    startTime,
    endTime,
    totalVotes: Number(e.totalVotes),
    status: statusOf(startTime, endTime),
    candidates,
    // More than one id means a tie; empty means no votes yet.
    leaders: top === 0 ? [] : candidates.filter((c) => c.voteCount === top).map((c) => c.id),
  };
}

export async function readAllElections() {
  const count = await getElectionCount();
  const elections = await Promise.all(Array.from({ length: count }, (_, id) => readElection(id)));
  return elections.reverse(); // newest first
}

/** Most recent VoteCast events for an election, newest first. */
export async function readVoteReceipts(id, limit = 25) {
  const events = await contract.queryFilter(contract.filters.VoteCast(id), config.deployBlock);
  return events
    .slice(-limit)
    .reverse()
    .map((ev) => ({
      voter: ev.args.voter,
      txHash: ev.transactionHash,
      blockNumber: ev.blockNumber,
    }));
}

export async function readVoter(address) {
  const [registered, isAdmin] = await Promise.all([
    contract.isRegisteredVoter(address),
    contract.admins(address),
  ]);
  return { registered, isAdmin };
}

export const hasVoted = (id, address) => contract.hasVoted(id, address);
export const isAdmin = (address) => contract.admins(address);

// Relayer transactions are sent one at a time so their nonces never collide.
let queue = Promise.resolve();

/** Registers a voter on-chain. Returns the tx hash, or null if already registered. */
export function registerVoterOnChain(address) {
  const run = async () => {
    if (!relayerContract) {
      const err = new Error('The server has no RELAYER_PRIVATE_KEY, so it cannot approve registrations.');
      err.status = 503;
      throw err;
    }
    if (await contract.isRegisteredVoter(address)) return null;
    if (!(await contract.admins(relayer.address))) {
      const err = new Error(
        `Relayer ${relayer.address} is not an admin on the contract. The owner must call setAdmin for it.`
      );
      err.status = 503;
      throw err;
    }
    const tx = await relayerContract.registerVoter(address);
    await tx.wait();
    return tx.hash;
  };
  const result = queue.then(run, run);
  queue = result.catch(() => {});
  return result;
}
