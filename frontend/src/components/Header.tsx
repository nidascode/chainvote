'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CHAIN_NAME, txErrorMessage } from '@/lib/chain';
import { shortAddress } from '@/lib/format';
import { useToast, useWallet } from './Providers';
import { ConnectButton, CopyButton } from './ui';

function BrandMark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden>
      <rect x="2" y="2" width="22" height="22" rx="4" stroke="currentColor" strokeWidth="2.6" />
      <path d="M8 8.5 18 17.5M18 8 8.5 18" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    localStorage.setItem('chainvote:theme', next);
  };
  return (
    <button type="button" className="icon-btn" onClick={toggle} aria-label="Switch between light and dark theme">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 3.5v17a8.5 8.5 0 0 0 0-17Z" fill="currentColor" />
      </svg>
    </button>
  );
}

function WalletMenu() {
  const { address, voter, disconnect } = useWallet();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!address) return <ConnectButton className="btn btn-primary btn-sm" />;

  const role = !voter
    ? { dot: '', text: 'Checking the voter roll' }
    : voter.registered
      ? { dot: 'dot-green', text: 'On the voter roll' }
      : voter.requestStatus === 'pending'
        ? { dot: 'dot-amber', text: 'Registration waiting for review' }
        : { dot: '', text: 'Not registered to vote' };

  return (
    <div className="wallet" ref={ref}>
      <button type="button" className="wallet-chip" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="true">
        <span className={`dot ${role.dot}`} aria-hidden />
        <span className="hash wallet-label">{shortAddress(address)}</span>
        <span className="sr-only">Wallet menu</span>
      </button>
      {open && (
        <div className="wallet-menu">
          <div>
            <div className="small muted">Connected wallet</div>
            <div className="row" style={{ ['--gap' as string]: '0.25rem' }}>
              <span className="hash">{address}</span>
              <CopyButton value={address} label="Copy wallet address" />
            </div>
          </div>
          <div className="row" style={{ ['--gap' as string]: '0.5rem' }}>
            <span className={`dot ${role.dot}`} aria-hidden />
            <span>{role.text}</span>
            {voter?.isAdmin && <span className="pill">Admin</span>}
          </div>
          {voter && !voter.registered && voter.requestStatus !== 'pending' && (
            <Link className="btn btn-primary btn-sm" href="/register" onClick={() => setOpen(false)}>
              Register to vote
            </Link>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              disconnect();
              setOpen(false);
            }}
          >
            Disconnect
          </button>
        </div>
      )}
    </div>
  );
}

export function Header() {
  const pathname = usePathname();
  const { voter, wrongNetwork, switchNetwork } = useWallet();
  const toast = useToast();

  const links = [
    { href: '/', label: 'Elections', active: pathname === '/' || pathname.startsWith('/elections') },
    { href: '/register', label: 'Register to vote', active: pathname.startsWith('/register') },
    ...(voter?.isAdmin ? [{ href: '/admin', label: 'Admin', active: pathname.startsWith('/admin') }] : []),
  ];

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link href="/" className="brand">
          <BrandMark />
          ChainVote
        </Link>
        <nav className="nav" aria-label="Main">
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={l.active ? 'page' : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="header-actions">
          <ThemeToggle />
          <WalletMenu />
        </div>
      </div>
      {wrongNetwork && (
        <div className="network-bar" role="alert">
          <div className="container">
            <span>Your wallet is on a different network. Voting happens on {CHAIN_NAME}.</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => switchNetwork().catch((e) => toast('error', txErrorMessage(e)))}
            >
              Switch to {CHAIN_NAME}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
