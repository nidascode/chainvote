import { Interface, type InterfaceAbi } from 'ethers';
import artifact from '@/contract/VotingSystem.json';

export const CONTRACT_ADDRESS: string = artifact.address;
export const CHAIN_ID: number = artifact.chainId;
export const ABI = artifact.abi as InterfaceAbi;
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || 'http://127.0.0.1:8545';

const KNOWN_CHAINS: Record<number, { name: string; explorer?: string }> = {
  31337: { name: 'Hardhat Local' },
  11155111: { name: 'Sepolia', explorer: 'https://sepolia.etherscan.io' },
  1: { name: 'Ethereum', explorer: 'https://etherscan.io' },
};

export const CHAIN_NAME = KNOWN_CHAINS[CHAIN_ID]?.name ?? `Chain ${CHAIN_ID}`;
export const txUrl = (hash: string) => {
  const explorer = KNOWN_CHAINS[CHAIN_ID]?.explorer;
  return explorer ? `${explorer}/tx/${hash}` : null;
};

const iface = new Interface(ABI);

const REVERT_MESSAGES: Record<string, string> = {
  NotOwner: 'Only the contract owner can do this.',
  NotAdmin: 'This wallet is not an election admin.',
  ZeroAddress: 'That address is not valid.',
  InvalidTimeRange: 'The closing time must be after the opening time and in the future.',
  InvalidCandidateCount: 'An election needs between 2 and 50 candidates.',
  EmptyName: 'Titles and candidate names cannot be empty.',
  ElectionNotFound: 'This election does not exist on-chain.',
  ElectionNotStarted: 'Voting has not opened yet.',
  ElectionEnded: 'Voting has closed.',
  NotRegisteredVoter: 'This wallet is not on the voter roll.',
  AlreadyVoted: 'This wallet has already voted in this election.',
  InvalidCandidate: 'That candidate is not on this ballot.',
};

// Wallets wrap revert data at different depths, so look for it wherever it may be.
function findRevertName(err: any): string | null {
  if (err?.revert?.name) return err.revert.name;
  const candidates = [err?.data, err?.error?.data, err?.info?.error?.data, err?.info?.error?.data?.data, err?.data?.data];
  for (const data of candidates) {
    if (typeof data === 'string' && data.startsWith('0x') && data.length >= 10) {
      try {
        const parsed = iface.parseError(data);
        if (parsed) return parsed.name;
      } catch {
        /* not one of ours */
      }
    }
  }
  return null;
}

/** Turns a wallet or contract failure into a sentence a voter can act on. */
export function txErrorMessage(err: any): string {
  if (err?.code === 'ACTION_REJECTED' || err?.code === 4001 || err?.info?.error?.code === 4001) {
    return 'You cancelled the request in your wallet.';
  }
  const name = findRevertName(err);
  if (name) return REVERT_MESSAGES[name] ?? `The contract rejected this: ${name}.`;
  if (err?.code === 'INSUFFICIENT_FUNDS') return 'This wallet does not have enough ETH to pay the gas fee.';
  if (err?.code === 'NETWORK_ERROR') return 'Your wallet lost its connection to the network.';
  if (/nonce/i.test(err?.message ?? '')) {
    return 'Your wallet is out of sync with the chain. In MetaMask: Settings, Advanced, Clear activity tab data.';
  }
  return err?.shortMessage || err?.message || 'The transaction failed.';
}
