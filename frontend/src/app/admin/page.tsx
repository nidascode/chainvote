'use client';

import { isAddress } from 'ethers';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BallotChoices, BallotPaper } from '@/components/Ballot';
import { useToast, useWallet } from '@/components/Providers';
import { BusyButton, ConnectButton, CopyButton, Skeleton } from '@/components/ui';
import { useApi } from '@/lib/api';
import { txErrorMessage } from '@/lib/chain';
import { formatDateTime, shortAddress, toLocalInput } from '@/lib/format';
import type { ChainInfo, Registration, VoterInfo } from '@/lib/types';

type Tab = 'requests' | 'create' | 'roll';

/* ───────── Registration requests ───────── */

function Requests() {
  const { authed, hasSession } = useWallet();
  const toast = useToast();
  const [rows, setRows] = useState<Registration[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<{ id: string; reason: string } | null>(null);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        setRows(await authed<Registration[]>('/api/registrations'));
      } catch (e) {
        if (!quiet) toast('error', txErrorMessage(e));
      } finally {
        setLoading(false);
      }
    },
    [authed, toast]
  );

  // Only load on its own when already signed in; otherwise wait for the button so
  // the wallet never pops up a signature request unprompted.
  useEffect(() => {
    if (!hasSession) return;
    load(rows !== null);
    const timer = setInterval(() => load(true), 8000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSession, load]);

  async function decide(row: Registration, action: 'approve' | 'reject', reason?: string) {
    setBusyId(row.id);
    try {
      await authed(`/api/registrations/${row.id}/${action}`, { method: 'POST', body: { reason } });
      toast('success', action === 'approve' ? `${row.fullName} approved and added to the voter roll.` : `${row.fullName} rejected.`);
      setRejecting(null);
      await load(true);
    } catch (e) {
      toast('error', txErrorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  if (rows === null) {
    return (
      <div className="empty">
        <h3>Sign in to review registrations</h3>
        <p>Voter details are private. Sign a message with your admin wallet to see them. It costs no gas.</p>
        <BusyButton className="btn btn-primary" busy={loading} busyLabel="Check your wallet" onClick={() => load()}>
          Sign in
        </BusyButton>
      </div>
    );
  }

  const pending = rows.filter((r) => r.status === 'pending');
  const visible = showAll ? rows : pending;

  return (
    <div className="stack">
      <div className="row spread">
        <p className="muted">
          {pending.length === 0
            ? 'No registrations are waiting.'
            : `${pending.length} ${pending.length === 1 ? 'registration is' : 'registrations are'} waiting for review.`}
        </p>
        <label className="row" style={{ ['--gap' as string]: '0.4rem' }}>
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          Show decided requests
        </label>
      </div>

      {visible.length === 0 ? (
        <div className="empty">
          <h3>Nothing to review</h3>
          <p>New registrations appear here as soon as voters send them.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>ID number</th>
                <th>Wallet</th>
                <th>Sent</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.fullName}</strong>
                  </td>
                  <td className="hash">{r.idNumber}</td>
                  <td>
                    <CopyButton value={r.address} label="Copy wallet address">
                      <span className="hash">{shortAddress(r.address)}</span>
                    </CopyButton>
                  </td>
                  <td className="muted">{new Date(r.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td>
                    {r.status !== 'pending' ? (
                      <span className={`pill pill-${r.status}`} title={r.reason ?? undefined}>
                        {r.status === 'approved' ? 'Approved' : 'Rejected'}
                      </span>
                    ) : rejecting?.id === r.id ? (
                      <div className="row" style={{ ['--gap' as string]: '0.4rem' }}>
                        <input
                          className="input"
                          style={{ minHeight: '2.25rem', width: '11rem' }}
                          placeholder="Reason (optional)"
                          aria-label="Reason for rejecting"
                          value={rejecting.reason}
                          onChange={(e) => setRejecting({ id: r.id, reason: e.target.value })}
                          maxLength={200}
                        />
                        <BusyButton className="btn btn-danger btn-sm" busy={busyId === r.id} onClick={() => decide(r, 'reject', rejecting.reason)}>
                          Reject
                        </BusyButton>
                        <button className="btn btn-ghost btn-sm" onClick={() => setRejecting(null)}>
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="row" style={{ ['--gap' as string]: '0.4rem' }}>
                        <BusyButton
                          className="btn btn-primary btn-sm"
                          busy={busyId === r.id}
                          busyLabel="Writing to chain"
                          disabled={busyId !== null}
                          onClick={() => decide(r, 'approve')}
                        >
                          Approve
                        </BusyButton>
                        <button className="btn btn-danger btn-sm" disabled={busyId !== null} onClick={() => setRejecting({ id: r.id, reason: '' })}>
                          Reject
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ───────── Create election ───────── */

function CreateElection() {
  const { getContract } = useWallet();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [start, setStart] = useState(() => toLocalInput(new Date()));
  const [end, setEnd] = useState(() => toLocalInput(new Date(Date.now() + 7 * 24 * 3600 * 1000)));
  const [candidates, setCandidates] = useState(['', '']);
  const [phase, setPhase] = useState<'idle' | 'wallet' | 'mining'>('idle');
  const [error, setError] = useState<string | null>(null);

  const setCandidate = (index: number, value: string) =>
    setCandidates((list) => list.map((c, i) => (i === index ? value : c)));

  function validate() {
    const names = candidates.map((c) => c.trim());
    const startTime = Math.floor(new Date(start).getTime() / 1000);
    const endTime = Math.floor(new Date(end).getTime() / 1000);
    if (!title.trim()) return { error: 'Give the election a title.' };
    if (names.some((n) => !n)) return { error: 'Fill in every candidate name, or remove the empty rows.' };
    if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) return { error: 'Two candidates have the same name.' };
    if (!Number.isFinite(startTime) || !Number.isFinite(endTime)) return { error: 'Set both the opening and closing time.' };
    if (endTime <= startTime) return { error: 'Voting must close after it opens.' };
    if (endTime <= Date.now() / 1000) return { error: 'The closing time is already in the past.' };
    return { names, startTime, endTime };
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const result = validate();
    if ('error' in result) {
      setError(result.error ?? null);
      return;
    }
    setError(null);
    setPhase('wallet');
    try {
      const contract = await getContract();
      const tx = await contract.createElection(title.trim(), description.trim(), result.startTime, result.endTime, result.names);
      setPhase('mining');
      await tx.wait();
      toast('success', `Election "${title.trim()}" created.`);
      setTitle('');
      setDescription('');
      setCandidates(['', '']);
    } catch (err) {
      setError(txErrorMessage(err));
    } finally {
      setPhase('idle');
    }
  }

  return (
    <div className="two-col">
      <form className="panel stack" onSubmit={submit} noValidate>
        <h2>New election</h2>
        <div className="field">
          <label htmlFor="title">Title</label>
          <input id="title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} />
        </div>
        <div className="field">
          <label htmlFor="description">Description</label>
          <textarea
            id="description"
            className="input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={400}
            aria-describedby="descHint"
          />
          <span className="hint" id="descHint">
            Optional. Tell voters what they are deciding.
          </span>
        </div>
        <div className="field-grid">
          <div className="field">
            <label htmlFor="start">Voting opens</label>
            <input id="start" type="datetime-local" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="end">Voting closes</label>
            <input id="end" type="datetime-local" className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
        </div>

        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="label" style={{ fontWeight: 700, padding: 0, marginBottom: '0.35rem' }}>
            Candidates
          </legend>
          <div className="stack" style={{ ['--gap' as string]: '0.5rem' }}>
            {candidates.map((c, i) => (
              <div className="candidate-input" key={i}>
                <span className="muted">{i + 1}</span>
                <input
                  className="input"
                  value={c}
                  onChange={(e) => setCandidate(i, e.target.value)}
                  aria-label={`Candidate ${i + 1}`}
                  maxLength={80}
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={candidates.length <= 2}
                  onClick={() => setCandidates((list) => list.filter((_, idx) => idx !== i))}
                  aria-label={`Remove candidate ${i + 1}`}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
          <div style={{ marginTop: '0.6rem' }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={candidates.length >= 50}
              onClick={() => setCandidates((list) => [...list, ''])}
            >
              Add a candidate
            </button>
          </div>
        </fieldset>

        <div className="notice">
          Elections are permanent. The title, candidates and times cannot be edited or deleted after you create them.
        </div>
        {error && (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        )}
        <BusyButton
          type="submit"
          className="btn btn-primary"
          busy={phase !== 'idle'}
          busyLabel={phase === 'wallet' ? 'Confirm in your wallet' : 'Creating the election on-chain'}
        >
          Create election
        </BusyButton>
      </form>

      <div className="stack">
        <p className="muted">This is how voters will see the ballot.</p>
        <BallotPaper title={title.trim() || 'Election title'} serial="Preview">
          <p className="ballot-instruction">Mark one box. You can vote once in this election.</p>
          <BallotChoices name="preview" candidates={candidates.map((name, id) => ({ id, name: name.trim() }))} selected={null} />
        </BallotPaper>
      </div>
    </div>
  );
}

/* ───────── Voter roll ───────── */

function VoterRoll() {
  const { getContract } = useWallet();
  const toast = useToast();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = isAddress(value.trim());
  const { data: target, reload } = useApi<VoterInfo>(valid ? `/api/voters/${value.trim()}` : null);

  async function change(action: 'registerVoter' | 'revokeVoter') {
    setBusy(true);
    try {
      const contract = await getContract();
      const tx = await contract[action](value.trim());
      await tx.wait();
      toast('success', action === 'registerVoter' ? 'Wallet added to the voter roll.' : 'Wallet removed from the voter roll.');
      await reload();
    } catch (e) {
      toast('error', txErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel stack" style={{ maxWidth: '44rem' }}>
      <h2>Change the voter roll directly</h2>
      <p className="muted">
        Add or remove a wallet without a registration request. This sends a transaction from your admin wallet.
        Removing a voter does not undo votes they already cast.
      </p>
      <div className="field">
        <label htmlFor="voterAddress">Wallet address</label>
        <input
          id="voterAddress"
          className="input hash"
          placeholder="0x…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          spellCheck={false}
          autoComplete="off"
        />
        {value.trim() && !valid && <span className="hint">That is not a valid wallet address yet.</span>}
      </div>
      {valid && (
        <div className="row">
          {!target ? (
            <Skeleton height="2.75rem" width="14rem" />
          ) : target.registered ? (
            <>
              <span className="pill pill-approved">On the voter roll</span>
              <BusyButton className="btn btn-danger" busy={busy} busyLabel="Confirm in your wallet" onClick={() => change('revokeVoter')}>
                Remove from voter roll
              </BusyButton>
            </>
          ) : (
            <>
              <span className="pill">Not on the voter roll</span>
              <BusyButton className="btn btn-primary" busy={busy} busyLabel="Confirm in your wallet" onClick={() => change('registerVoter')}>
                Add to voter roll
              </BusyButton>
            </>
          )}
        </div>
      )}
    </section>
  );
}

/* ───────── Page ───────── */

export default function AdminPage() {
  const { address, voter } = useWallet();
  const { data: info } = useApi<ChainInfo>('/api/info', 10000);
  const [tab, setTab] = useState<Tab>('requests');

  let body;
  if (!address) {
    body = (
      <div className="empty">
        <h3>Connect an admin wallet</h3>
        <p>Only wallets the contract lists as admins can manage elections.</p>
        <ConnectButton />
      </div>
    );
  } else if (!voter) {
    body = <Skeleton height="10rem" />;
  } else if (!voter.isAdmin) {
    body = (
      <div className="empty">
        <h3>This wallet is not an admin</h3>
        <p>
          Switch to an admin wallet in MetaMask.
          {info && (
            <>
              {' '}
              The contract owner is <span className="hash">{shortAddress(info.owner)}</span>.
            </>
          )}
        </p>
        <Link className="btn btn-ghost" href="/">
          Back to elections
        </Link>
      </div>
    );
  } else {
    body = (
      <div className="stack" style={{ ['--gap' as string]: '1.5rem' }}>
        {info && !info.relayerIsAdmin && (
          <div className="notice notice-warn" role="alert">
            The server wallet {info.relayer ? shortAddress(info.relayer) : ''} is not an admin on the contract, so
            approving registrations will fail. The owner needs to call setAdmin for it.
          </div>
        )}
        <div>
          <div className="tabs" role="tablist" aria-label="Admin sections">
            <button role="tab" className="tab" aria-selected={tab === 'requests'} onClick={() => setTab('requests')}>
              Registrations
            </button>
            <button role="tab" className="tab" aria-selected={tab === 'create'} onClick={() => setTab('create')}>
              New election
            </button>
            <button role="tab" className="tab" aria-selected={tab === 'roll'} onClick={() => setTab('roll')}>
              Voter roll
            </button>
          </div>
        </div>
        {tab === 'requests' && <Requests />}
        {tab === 'create' && <CreateElection />}
        {tab === 'roll' && <VoterRoll />}
      </div>
    );
  }

  return (
    <div className="container">
      <div className="page-head">
        <h1>Election admin</h1>
        <p>
          Review voter registrations, create elections and manage the voter roll.
          {info && ` ${info.voterCount} ${info.voterCount === 1 ? 'wallet is' : 'wallets are'} on the roll.`}
        </p>
      </div>
      {body}
    </div>
  );
}
