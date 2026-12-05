export type ElectionStatus = 'upcoming' | 'active' | 'ended';

export type Candidate = { id: number; name: string; voteCount: number };

export type Election = {
  id: number;
  title: string;
  description: string;
  startTime: number;
  endTime: number;
  totalVotes: number;
  status: ElectionStatus;
  candidates: Candidate[];
  leaders: number[];
  hasVoted?: boolean;
};

export type ChainInfo = {
  chainId: number;
  blockNumber: number;
  contractAddress: string;
  owner: string;
  electionCount: number;
  voterCount: number;
  relayer: string | null;
  relayerIsAdmin: boolean;
};

export type RequestStatus = 'pending' | 'approved' | 'rejected';

export type VoterInfo = {
  address: string;
  registered: boolean;
  isAdmin: boolean;
  requestStatus: RequestStatus | null;
};

export type Registration = {
  id: string;
  address: string;
  fullName: string;
  idNumber: string;
  status: RequestStatus;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  txHash: string | null;
  reason: string | null;
};

export type Receipt = { voter: string; txHash: string; blockNumber: number };
