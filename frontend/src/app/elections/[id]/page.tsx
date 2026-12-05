'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BallotChoices, BallotPaper, Tally } from '@/components/Ballot';
import { useToast, useWallet } from '@/components/Providers';
import { BusyButton, ConnectButton, CopyButton, Countdown, Skeleton, StatusPill } from '@/components/ui';
import { useApi, useNow } from '@/lib/api';
import { CHAIN_NAME, txErrorMessage, txUrl } from '@/lib/chain';
import { formatDateTime, percent, shortAddress, shortHash, statusAt } from '@/lib/format';
import type { ChainInfo, Election, Receipt } from '@/lib/types';

type Phase = 'idle' | 'wallet' | 'mining';

export default function ElectionPage() {
  const { id } = useParams<{ id: string }>();
  const { address, voter, wrongNetwork, switchNetwork, getContract } = useWallet();
  const toast = useToast();
  const now = useNow();

  const { data, error, loading, reload } = useApi<Election>(
    `/api/elections/${id}${address ? `?voter=${address}` : ''}`,
    4000
  );
  const { data: receipts, reload: reloadReceipts } = useApi<Receipt[]>(`/api/elections/${id}/receipts`, 8000);
  const { data: info } = useApi<ChainInfo>('/api/info', 15000);

  const [selected, setSelected] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [myReceipt, setMyReceipt] = useState<{ txHash: string; candidate: string } | null>(null);

  // A different wallet means a different ballot.
  useEffect(() => {
    setSelected(null);
    setConfirming(false);
    setMyReceipt(null);
  }, [address]);

  if (error && !data) {
    return (
      <div className="container page-head">
        <Link href="/" className="back-link">
          Back to all elections
        </Link>
        <div className="empty">
          <h3>This election could not be loaded</h3>
          <p>{error}</p>
          <Link className="btn btn-primary" href="/">
            See all elections
          </Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="container page-head stack" aria-busy="true">
        <Skeleton height="1rem" width="10rem" />
        <Skeleton height="3rem" width="60%" />
        <Skeleton height="18rem" />
      </div>
    );
  }

  const election = { ...data, status: statusAt(data, now) };
  const hasVoted = Boolean(election.hasVoted || myReceipt);
  const chosen = election.candidates.find((c) => c.id === selected) ?? null;
  const busy = phase !== 'idle';
  const canMark = election.status === 'active' && Boolean(address) && !wrongNetwork && Boolean(voter?.registered) && !hasVoted;

  async function castVote() {
    if (!chosen) return;
    setPhase('wallet');
    try {
      const contract = await getContract();
      const tx = await contract.vote(election.id, chosen.id);
      setPhase('mining');
      await tx.wait();
      setMyReceipt({ txHash: tx.hash, candidate: chosen.name });
      toast('success', `Vote cast for ${chosen.name}.`);
      reload();
      reloadReceipts();
    } catch (e) {
      toast('error', txErrorMessage(e));
    } finally {
      setPhase('idle');
      setConfirming(false);
    }
  }

  function footer() {
    if (hasVoted) {
      const explorer = myReceipt ? txUrl(myReceipt.txHash) : null;
      return (
        <>
          <span className={`stamp ${myReceipt ? 'is-fresh' : ''}`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
              <path d="M4.5 12.5 10 18 19.5 6.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Vote recorded
          </span>
          {myReceipt ? (
            <p>
              You voted for <strong>{myReceipt.candidate}</strong>. Your receipt is transaction{' '}
              <CopyButton value={myReceipt.txHash} label="Copy transaction hash">
                <span className="hash">{shortHash(myReceipt.txHash)}</span>
              </CopyButton>
              {explorer && (
                <>
                  {' '}
                  <a href={explorer} target="_blank" rel="noreferrer">
                    View on the block explorer
                  </a>
                </>
              )}
            </p>
          ) : (
            <p>This wallet has already voted in this election. A vote cannot be changed.</p>
          )}
        </>
      );
    }
    if (election.status === 'upcoming') {
      return (
        <p>
          Voting opens in{' '}
          <strong>
            <Countdown to={election.startTime} />
          </strong>
          , on {formatDateTime(election.startTime)}.
        </p>
      );
    }
    if (election.status === 'ended') {
      return <p>Voting closed on {formatDateTime(election.endTime)}. The final result is shown alongside.</p>;
    }
    if (!address) {
      return (
        <>
          <p>Connect the wallet you registered with to mark this ballot.</p>
          <ConnectButton className="btn btn-primary btn-block" />
        </>
      );
    }
    if (wrongNetwork) {
      return (
        <>
          <p>Your wallet is on a different network.</p>
          <button
            className="btn btn-primary btn-block"
            onClick={() => switchNetwork().catch((e) => toast('error', txErrorMessage(e)))}
          >
            Switch to {CHAIN_NAME}
          </button>
        </>
      );
    }
    if (!voter) return <Skeleton height="2.75rem" />;
    if (!voter.registered) {
      return (
        <>
          <p>
            {voter.requestStatus === 'pending'
              ? 'Your registration is waiting for an admin to review it. You can vote as soon as it is approved.'
              : 'This wallet is not on the voter roll, so it cannot vote yet.'}
          </p>
          <Link className="btn btn-primary btn-block" href="/register">
            {voter.requestStatus === 'pending' ? 'Check registration status' : 'Register to vote'}
          </Link>
        </>
      );
    }
    if (confirming && chosen) {
      return (
        <>
          <p>
            You are voting for <strong>{chosen.name}</strong>. Once recorded, a vote cannot be changed or withdrawn.
          </p>
          <BusyButton
            className="btn btn-primary btn-block"
            busy={busy}
            busyLabel={phase === 'wallet' ? 'Confirm in your wallet' : 'Recording your vote on-chain'}
            onClick={castVote}
          >
            Cast vote for {chosen.name}
          </BusyButton>
          <button className="btn btn-ghost btn-block" disabled={busy} onClick={() => setConfirming(false)}>
            Change my choice
          </button>
        </>
      );
    }
    return (
      <button className="btn btn-primary btn-block" disabled={!chosen} onClick={() => setConfirming(true)}>
        {chosen ? `Review vote for ${chosen.name}` : 'Mark a box to continue'}
      </button>
    );
  }

  return (
    <div className="container">
      <div className="page-head">
        <Link href="/" className="back-link">
          Back to all elections
        </Link>
        <div className="row" style={{ marginBottom: '0.75rem' }}>
          <StatusPill status={election.status} />
          <span className="muted">
            {election.status === 'active' && (
              <>
                Closes in <Countdown to={election.endTime} />
              </>
            )}
            {election.status === 'upcoming' && (
              <>
                Opens in <Countdown to={election.startTime} />
              </>
            )}
            {election.status === 'ended' && <>Closed {formatDateTime(election.endTime)}</>}
          </span>
        </div>
        <h1>{election.title}</h1>
        {election.description && <p>{election.description}</p>}
      </div>

      <div className="two-col">
        <BallotPaper title="Ballot paper" serial={`No. ${String(election.id + 1).padStart(4, '0')}`}>
          <p className="ballot-instruction">
            {canMark ? 'Mark one box. You can vote once in this election.' : 'One vote per registered wallet.'}
          </p>
          <BallotChoices
            name={`election-${election.id}`}
            candidates={election.candidates}
            selected={selected}
            onSelect={
              canMark
                ? (cid) => {
                    setSelected(cid);
                    setConfirming(false);
                  }
                : undefined
            }
            disabled={busy || confirming}
          />
          <div className="ballot-foot">{footer()}</div>
        </BallotPaper>

        <div className="stack" style={{ ['--gap' as string]: '1.25rem' }}>
          <section className="panel">
            <div className="row spread" style={{ marginBottom: '1rem' }}>
              <h2>{election.status === 'ended' ? 'Final result' : 'Live count'}</h2>
              <span className="muted">
                {election.totalVotes} {election.totalVotes === 1 ? 'vote' : 'votes'}
                {info && info.voterCount > 0 && `, ${percent(election.totalVotes, info.voterCount)}% turnout`}
              </span>
            </div>
            <Tally
              candidates={election.candidates}
              totalVotes={election.totalVotes}
              leaders={election.leaders}
              final={election.status === 'ended'}
            />
            {election.status === 'ended' && election.totalVotes === 0 && (
              <p className="muted small" style={{ marginTop: '1rem' }}>
                Nobody voted in this election.
              </p>
            )}
          </section>

          <section className="panel">
            <h3>Voting window</h3>
            <table className="table" style={{ margin: '-0.4rem -1rem', width: 'calc(100% + 2rem)' }}>
              <tbody>
                <tr>
                  <td className="muted">Opens</td>
                  <td>{formatDateTime(election.startTime)}</td>
                </tr>
                <tr>
                  <td className="muted">Closes</td>
                  <td>{formatDateTime(election.endTime)}</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section className="panel">
            <h3>Vote receipts</h3>
            <p className="muted small" style={{ marginBottom: '0.5rem' }}>
              Each vote is a public transaction. Anyone can look these up on-chain and recount the result.
            </p>
            {!receipts ? (
              <Skeleton height="2rem" />
            ) : receipts.length === 0 ? (
              <p className="muted">No votes recorded yet.</p>
            ) : (
              <ul className="receipts">
                {receipts.map((r) => (
                  <li key={r.txHash}>
                    <span>
                      <span className="hash">{shortAddress(r.voter)}</span>
                      {r.voter === address && <span className="tag">You</span>}
                    </span>
                    <CopyButton value={r.txHash} label="Copy transaction hash">
                      <span className="hash">{shortHash(r.txHash)}</span>
                    </CopyButton>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
