'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { BallotPaper, Tally } from '@/components/Ballot';
import { useWallet } from '@/components/Providers';
import { CopyButton, Countdown, Skeleton, StatusPill } from '@/components/ui';
import { useApi, useNow } from '@/lib/api';
import { formatDateTime, percent, shortAddress, statusAt } from '@/lib/format';
import type { ChainInfo, Election, ElectionStatus } from '@/lib/types';

type Filter = 'all' | ElectionStatus;

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Open' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'ended', label: 'Closed' },
];

function ElectionRow({ election }: { election: Election }) {
  const leader = election.candidates.find((c) => c.id === election.leaders[0]);
  const tied = election.leaders.length > 1;
  return (
    <li className="election-row">
      <div>
        <h3>
          <Link href={`/elections/${election.id}`}>{election.title}</Link>
        </h3>
        <div className="election-meta">
          <StatusPill status={election.status} />
          {election.status === 'active' && (
            <span>
              Closes in <Countdown to={election.endTime} />
            </span>
          )}
          {election.status === 'upcoming' && (
            <span>
              Opens in <Countdown to={election.startTime} />
            </span>
          )}
          {election.status === 'ended' && <span>Closed {formatDateTime(election.endTime)}</span>}
          <span>{election.candidates.length} candidates</span>
        </div>
      </div>
      <div className="election-lead">
        {election.totalVotes === 0 ? (
          <span className="muted">No votes yet</span>
        ) : (
          <>
            <div className="row spread" style={{ ['--gap' as string]: '0.5rem' }}>
              <strong>
                {tied
                  ? `${election.leaders.length}-way tie`
                  : `${leader?.name}${election.status === 'ended' ? ' won' : ' leads'}`}
              </strong>
              <span className="muted">
                {election.totalVotes} {election.totalVotes === 1 ? 'vote' : 'votes'}
              </span>
            </div>
            <div className="tally-row is-leading">
              <div className="tally-track">
                <div className="tally-fill" style={{ width: `${percent(leader?.voteCount ?? 0, election.totalVotes)}%` }} />
              </div>
            </div>
          </>
        )}
      </div>
      <svg className="chevron" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="m7.5 4.5 5.5 5.5-5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </li>
  );
}

export default function HomePage() {
  const { data, error, loading } = useApi<Election[]>('/api/elections', 5000);
  const { data: info } = useApi<ChainInfo>('/api/info', 5000);
  const { voter } = useWallet();
  const now = useNow();
  const [filter, setFilter] = useState<Filter>('all');

  // Re-derive status against the local clock so rows flip the moment a window opens or closes.
  const elections = useMemo(() => (data ?? []).map((e) => ({ ...e, status: statusAt(e, now) })), [data, now]);
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: elections.length, active: 0, upcoming: 0, ended: 0 };
    for (const e of elections) c[e.status]++;
    return c;
  }, [elections]);
  const visible = filter === 'all' ? elections : elections.filter((e) => e.status === filter);
  const featured = elections.find((e) => e.status === 'active') ?? elections.find((e) => e.status === 'upcoming');

  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <h1>Every vote, counted in the open.</h1>
            <p className="hero-lede">
              ChainVote records each ballot as a transaction on a public blockchain. One registered wallet gets one
              vote, nobody can change the count, and anyone can check it.
            </p>
            <div className="hero-actions">
              <a className="btn btn-primary" href="#elections">
                See the elections
              </a>
              {!voter?.registered && (
                <Link className="btn btn-ghost" href="/register">
                  Register to vote
                </Link>
              )}
            </div>
          </div>

          <div className="hero-ballot">
            {featured ? (
              <BallotPaper title={featured.title} serial={`No. ${String(featured.id + 1).padStart(4, '0')}`}>
                <p className="ballot-instruction">
                  {featured.status === 'active' ? (
                    <>
                      Live count. Voting closes in <Countdown to={featured.endTime} />.
                    </>
                  ) : (
                    <>
                      Voting opens in <Countdown to={featured.startTime} />.
                    </>
                  )}
                </p>
                <div style={{ marginTop: '1rem' }}>
                  <Tally candidates={featured.candidates} totalVotes={featured.totalVotes} leaders={featured.leaders} />
                </div>
                <div className="ballot-foot">
                  <Link className="btn btn-primary btn-block" href={`/elections/${featured.id}`}>
                    {featured.status === 'active' ? 'Open this ballot' : 'View this ballot'}
                  </Link>
                </div>
              </BallotPaper>
            ) : (
              <BallotPaper title={loading ? 'Loading the ballot' : 'No ballot open'}>
                <div className="stack" style={{ marginTop: '1.25rem' }}>
                  {loading ? (
                    <>
                      <Skeleton height="2.2rem" />
                      <Skeleton height="2.2rem" />
                      <Skeleton height="2.2rem" />
                    </>
                  ) : (
                    <p>{error ? 'The count will appear here once the API is reachable.' : 'There is no open or upcoming election right now.'}</p>
                  )}
                </div>
              </BallotPaper>
            )}
          </div>
        </div>
      </section>

      <div className="container">
        <dl className="ledger">
          <div>
            <dt>Elections</dt>
            <dd>{info ? info.electionCount : '–'}</dd>
          </div>
          <div>
            <dt>Wallets on the voter roll</dt>
            <dd>{info ? info.voterCount : '–'}</dd>
          </div>
          <div>
            <dt>Latest block</dt>
            <dd>{info ? `#${info.blockNumber.toLocaleString()}` : '–'}</dd>
          </div>
          <div>
            <dt>Voting contract</dt>
            <dd className="hash">
              {info ? (
                <CopyButton value={info.contractAddress} label="Copy contract address">
                  {shortAddress(info.contractAddress)}
                </CopyButton>
              ) : (
                '–'
              )}
            </dd>
          </div>
        </dl>
      </div>

      <section className="section" id="elections">
        <div className="container">
          <div className="section-head">
            <h2>Elections</h2>
            <div className="tabs" role="tablist" aria-label="Filter elections">
              {FILTERS.map((f) => (
                <button key={f.key} role="tab" className="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)}>
                  {f.label}
                  <span className="tab-count">{counts[f.key]}</span>
                </button>
              ))}
            </div>
          </div>

          {error && !data ? (
            <div className="notice notice-error" role="alert">
              {error}
            </div>
          ) : loading && !data ? (
            <div className="stack">
              <Skeleton height="4.5rem" />
              <Skeleton height="4.5rem" />
            </div>
          ) : visible.length === 0 ? (
            <div className="empty">
              <h3>{elections.length === 0 ? 'No elections yet' : 'Nothing in this view'}</h3>
              <p>
                {elections.length === 0
                  ? 'An election admin creates the first one from the admin page.'
                  : 'Pick another filter to see the rest.'}
              </p>
              {elections.length === 0 && voter?.isAdmin && (
                <Link className="btn btn-primary" href="/admin">
                  Create an election
                </Link>
              )}
            </div>
          ) : (
            <ul className="election-list">
              {visible.map((e) => (
                <ElectionRow key={e.id} election={e} />
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <h2>How voting works</h2>
          </div>
          <ol className="steps">
            <li>
              <h3>Register your wallet</h3>
              <p>Send your name and ID number. Those details stay with the election office and never go on-chain.</p>
            </li>
            <li>
              <h3>Get added to the voter roll</h3>
              <p>Once an admin approves you, your wallet address is written to the contract as an eligible voter.</p>
            </li>
            <li>
              <h3>Mark your ballot</h3>
              <p>Pick a candidate and confirm in your wallet. The contract accepts one vote per wallet, per election.</p>
            </li>
          </ol>
        </div>
      </section>
    </>
  );
}
