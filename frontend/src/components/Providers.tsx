'use client';

import { BrowserProvider, Contract, getAddress } from 'ethers';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { ABI, CHAIN_ID, CHAIN_NAME, CONTRACT_ADDRESS, RPC_URL } from '@/lib/chain';
import type { VoterInfo } from '@/lib/types';

/* ───────── Toasts ───────── */

type ToastKind = 'success' | 'error' | 'info';
type Toast = { id: number; kind: ToastKind; message: string };

const ToastContext = createContext<(kind: ToastKind, message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (kind: ToastKind, message: string) => {
      const id = nextId.current++;
      setToasts((list) => [...list.slice(-3), { id, kind, message }]);
      setTimeout(() => dismiss(id), kind === 'error' ? 9000 : 5500);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            <p>{t.message}</p>
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss">
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* ───────── Wallet ───────── */

type RequestOptions = { method?: 'GET' | 'POST'; body?: unknown };

type WalletState = {
  /** False until the first check for an injected wallet has finished. */
  ready: boolean;
  hasWallet: boolean;
  address: string | null;
  wrongNetwork: boolean;
  connecting: boolean;
  /** On-chain role of the connected wallet; null while loading or disconnected. */
  voter: VoterInfo | null;
  /** True when a signed-in API session exists for this wallet. */
  hasSession: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  switchNetwork: () => Promise<void>;
  refreshVoter: () => Promise<void>;
  /** Contract bound to the connected wallet, on the right network. */
  getContract: () => Promise<Contract>;
  /** Calls an API route that needs a wallet signature, signing in first if needed. */
  authed: <T>(path: string, options?: RequestOptions) => Promise<T>;
};

const WalletContext = createContext<WalletState | null>(null);

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error('useWallet must be used inside <Providers>');
  return ctx;
}

const injected = () => (typeof window === 'undefined' ? undefined : (window as any).ethereum);
const DISCONNECTED_KEY = 'chainvote:disconnected';
const tokenKey = (address: string) => `chainvote:token:${address.toLowerCase()}`;

function WalletProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [hasWallet, setHasWallet] = useState(false);
  const [address, setAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [voter, setVoter] = useState<VoterInfo | null>(null);
  const [hasSession, setHasSession] = useState(false);

  useEffect(() => {
    const eth = injected();
    setHasWallet(Boolean(eth));
    if (!eth) {
      setReady(true);
      return;
    }

    const onAccounts = (accounts: string[]) => {
      if (localStorage.getItem(DISCONNECTED_KEY) === '1') return;
      setAddress(accounts[0] ? getAddress(accounts[0]) : null);
    };
    const onChain = (hex: string) => setChainId(Number(hex));

    (async () => {
      try {
        onChain(await eth.request({ method: 'eth_chainId' }));
        onAccounts(await eth.request({ method: 'eth_accounts' }));
      } catch {
        /* wallet locked or unavailable: stay disconnected */
      }
      setReady(true);
    })();

    eth.on?.('accountsChanged', onAccounts);
    eth.on?.('chainChanged', onChain);
    return () => {
      eth.removeListener?.('accountsChanged', onAccounts);
      eth.removeListener?.('chainChanged', onChain);
    };
  }, []);

  const refreshVoter = useCallback(async () => {
    if (!address) return;
    try {
      const info = await api<VoterInfo>(`/api/voters/${address}`);
      setVoter((current) => (info.address === address ? info : current));
    } catch {
      /* keep the last known state; pages show their own API errors */
    }
  }, [address]);

  useEffect(() => {
    setVoter(null);
    setHasSession(address ? Boolean(sessionStorage.getItem(tokenKey(address))) : false);
    refreshVoter();
  }, [address, refreshVoter]);

  const connect = useCallback(async () => {
    const eth = injected();
    if (!eth) return;
    setConnecting(true);
    try {
      localStorage.removeItem(DISCONNECTED_KEY);
      const accounts: string[] = await eth.request({ method: 'eth_requestAccounts' });
      setAddress(accounts[0] ? getAddress(accounts[0]) : null);
      setChainId(Number(await eth.request({ method: 'eth_chainId' })));
    } finally {
      setConnecting(false);
    }
  }, []);

  // Wallets have no real "disconnect"; this forgets the account in the app until Connect is pressed again.
  const disconnect = useCallback(() => {
    if (address) sessionStorage.removeItem(tokenKey(address));
    localStorage.setItem(DISCONNECTED_KEY, '1');
    setAddress(null);
  }, [address]);

  const switchNetwork = useCallback(async () => {
    const eth = injected();
    if (!eth) throw new Error('No wallet found in this browser.');
    const hex = `0x${CHAIN_ID.toString(16)}`;
    try {
      await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
    } catch (err: any) {
      const unknownChain = err?.code === 4902 || err?.data?.originalError?.code === 4902;
      if (!unknownChain) throw err;
      await eth.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: hex,
            chainName: CHAIN_NAME,
            rpcUrls: [RPC_URL],
            nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
          },
        ],
      });
    }
    setChainId(Number(await eth.request({ method: 'eth_chainId' })));
  }, []);

  const getContract = useCallback(async () => {
    const eth = injected();
    if (!eth || !address) throw new Error('Connect your wallet first.');
    if (Number(await eth.request({ method: 'eth_chainId' })) !== CHAIN_ID) await switchNetwork();
    const signer = await new BrowserProvider(eth).getSigner(address);
    return new Contract(CONTRACT_ADDRESS, ABI, signer);
  }, [address, switchNetwork]);

  const signIn = useCallback(async () => {
    const eth = injected();
    if (!eth || !address) throw new Error('Connect your wallet first.');
    const { message } = await api<{ message: string }>(`/api/auth/nonce?address=${address}`);
    const signer = await new BrowserProvider(eth).getSigner(address);
    const signature = await signer.signMessage(message);
    const { token } = await api<{ token: string }>('/api/auth/verify', {
      method: 'POST',
      body: { address, signature },
    });
    sessionStorage.setItem(tokenKey(address), token);
    setHasSession(true);
    return token;
  }, [address]);

  const authed = useCallback(
    async <T,>(path: string, options: RequestOptions = {}): Promise<T> => {
      if (!address) throw new Error('Connect your wallet first.');
      const stored = sessionStorage.getItem(tokenKey(address));
      try {
        return await api<T>(path, { ...options, token: stored ?? (await signIn()) });
      } catch (err) {
        // A stored session may have expired: sign in once more and retry.
        if (!(err instanceof ApiError) || err.status !== 401 || !stored) throw err;
        sessionStorage.removeItem(tokenKey(address));
        setHasSession(false);
        return api<T>(path, { ...options, token: await signIn() });
      }
    },
    [address, signIn]
  );

  const value = useMemo<WalletState>(
    () => ({
      ready,
      hasWallet,
      address,
      wrongNetwork: Boolean(address) && chainId !== null && chainId !== CHAIN_ID,
      connecting,
      voter,
      hasSession,
      connect,
      disconnect,
      switchNetwork,
      refreshVoter,
      getContract,
      authed,
    }),
    [ready, hasWallet, address, chainId, connecting, voter, hasSession, connect, disconnect, switchNetwork, refreshVoter, getContract, authed]
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <WalletProvider>{children}</WalletProvider>
    </ToastProvider>
  );
}
