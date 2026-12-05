'use client';

import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useNow } from '@/lib/api';
import { txErrorMessage } from '@/lib/chain';
import { formatDuration, STATUS_LABEL } from '@/lib/format';
import type { ElectionStatus } from '@/lib/types';
import { useToast, useWallet } from './Providers';

export function StatusPill({ status }: { status: ElectionStatus }) {
  return (
    <span className={`pill pill-${status}`}>
      {status === 'active' && <span className="dot" aria-hidden />}
      {STATUS_LABEL[status]}
    </span>
  );
}

/** Live "2d 4h" style countdown to a unix timestamp. */
export function Countdown({ to }: { to: number }) {
  const now = useNow();
  return <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatDuration(to - now)}</span>;
}

export function CopyButton({ value, label, children }: { value: string; label: string; children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked: nothing useful to do */
    }
  };
  return (
    <button type="button" className="copy-btn" onClick={copy} aria-label={copied ? 'Copied' : label} title={label}>
      {children}
      {copied ? (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M3 8.5l3.2 3.2L13 5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
          <path d="M10.5 3.5v-.5a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v6.5a1 1 0 0 0 1 1h.5" />
        </svg>
      )}
    </button>
  );
}

type BusyButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; busyLabel?: string };

export function BusyButton({ busy, busyLabel, children, disabled, ...rest }: BusyButtonProps) {
  return (
    <button {...rest} disabled={disabled || busy} aria-busy={busy || undefined}>
      {busy && <span className="spinner" aria-hidden />}
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}

/** The right call to action for whatever is stopping this visitor from using their wallet. */
export function ConnectButton({ className = 'btn btn-primary' }: { className?: string }) {
  const { ready, hasWallet, connect, connecting } = useWallet();
  const toast = useToast();
  if (ready && !hasWallet) {
    return (
      <a className={className} href="https://metamask.io/download/" target="_blank" rel="noreferrer">
        Install MetaMask
      </a>
    );
  }
  return (
    <BusyButton
      className={className}
      busy={connecting}
      busyLabel="Check your wallet"
      disabled={!ready}
      onClick={() => connect().catch((e) => toast('error', txErrorMessage(e)))}
    >
      Connect wallet
    </BusyButton>
  );
}

export function Skeleton({ height = '1rem', width = '100%' }: { height?: string; width?: string }) {
  return <span className="skeleton" style={{ height, width }} aria-hidden />;
}
