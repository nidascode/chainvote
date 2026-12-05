'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useToast, useWallet } from '@/components/Providers';
import { BusyButton, ConnectButton } from '@/components/ui';
import { txErrorMessage } from '@/lib/chain';

export default function RegisterPage() {
  const { address, voter, refreshVoter, authed } = useWallet();
  const toast = useToast();
  const [fullName, setFullName] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const pending = voter?.requestStatus === 'pending' && !voter.registered;
  const registered = Boolean(voter?.registered);

  // While a request is under review, keep checking so approval shows up without a refresh.
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(refreshVoter, 4000);
    return () => clearInterval(timer);
  }, [pending, refreshVoter]);

  // 0 connect, 1 send details, 2 admin review, 3 on the roll
  const step = !address ? 0 : registered ? 4 : pending ? 2 : 1;
  const stepClass = (index: number) => (step > index ? 'is-done' : step === index ? 'is-current' : '');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await authed('/api/registrations', { method: 'POST', body: { fullName, idNumber } });
      toast('success', 'Registration sent. An admin will review it.');
      setFullName('');
      setIdNumber('');
      await refreshVoter();
    } catch (err) {
      setFormError(txErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="container">
      <div className="page-head">
        <h1>Register to vote</h1>
        <p>
          Voting is limited to approved wallets. Your name and ID number are checked by the election office and are
          never written to the blockchain. Only your wallet address is.
        </p>
      </div>

      <div className="two-col">
        <section className="panel">
          {!address ? (
            <div className="stack">
              <h2>Connect your wallet</h2>
              <p className="muted">
                Use the wallet you want to vote with. You will sign one message to prove it is yours. Signing is free
                and sends no transaction.
              </p>
              <div>
                <ConnectButton />
              </div>
            </div>
          ) : !voter ? (
            <p className="muted">Checking the voter roll for this wallet.</p>
          ) : registered ? (
            <div className="stack">
              <h2>You are on the voter roll</h2>
              <div className="notice notice-ok">
                This wallet can vote in every open election. There is nothing more to do here.
              </div>
              <div>
                <Link className="btn btn-primary" href="/#elections">
                  See the elections
                </Link>
              </div>
            </div>
          ) : pending ? (
            <div className="stack">
              <h2>Registration sent</h2>
              <div className="notice notice-warn">
                An admin is reviewing your details. This page updates on its own once a decision is made.
              </div>
            </div>
          ) : (
            <form className="stack" onSubmit={submit} noValidate>
              <h2>Send your details</h2>
              {voter.requestStatus === 'rejected' && (
                <div className="notice notice-error">
                  Your last registration was not approved. Check your details and send it again.
                </div>
              )}
              <div className="field">
                <label htmlFor="fullName">Full name</label>
                <input
                  id="fullName"
                  className="input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  autoComplete="name"
                  maxLength={80}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="idNumber">ID number</label>
                <input
                  id="idNumber"
                  className="input"
                  value={idNumber}
                  onChange={(e) => setIdNumber(e.target.value)}
                  maxLength={30}
                  aria-describedby="idHint"
                  required
                />
                <span className="hint" id="idHint">
                  Your national or student ID. Letters, digits and dashes. One ID can register one wallet.
                </span>
              </div>
              {formError && (
                <div className="notice notice-error" role="alert">
                  {formError}
                </div>
              )}
              <BusyButton
                type="submit"
                className="btn btn-primary"
                busy={submitting}
                busyLabel="Sign the message in your wallet"
                disabled={fullName.trim().length < 2 || idNumber.trim().length < 4}
              >
                Send registration
              </BusyButton>
            </form>
          )}
        </section>

        <section className="panel">
          <h3>Where you are</h3>
          <ol className="progress">
            <li className={stepClass(0)}>
              <strong>Connect your wallet</strong>
              The wallet address becomes your voter identity.
            </li>
            <li className={stepClass(1)}>
              <strong>Send your details</strong>
              Name and ID number, signed with your wallet.
            </li>
            <li className={stepClass(2)}>
              <strong>Admin review</strong>
              The election office checks that you are eligible.
            </li>
            <li className={stepClass(3)}>
              <strong>Added to the voter roll</strong>
              Your address is written to the voting contract.
            </li>
          </ol>
        </section>
      </div>
    </div>
  );
}
