# ChainVote

A blockchain voting system in three parts:

| Folder | What it is | Stack |
| --- | --- | --- |
| `contracts/` | `VotingSystem` smart contract, tests, deploy script | Solidity 0.8.24, Hardhat |
| `backend/` | REST API: reads the chain, wallet sign-in, voter registration requests | Node.js, Express, ethers |
| `frontend/` | The website: elections, ballot, registration, admin | Next.js, React, ethers |

## How it works

- **Voter roll.** Only wallets an admin has registered on the contract can vote.
- **Registering.** A voter connects a wallet, signs a message to prove they own it, and sends their name and ID
  number to the backend. Those details stay off-chain. When an admin approves, the backend's own wallet (the
  "relayer") writes the voter's address to the contract.
- **Voting.** The voter marks a ballot and confirms in their wallet. The transaction goes straight from their
  wallet to the contract, which enforces one vote per wallet per election and the voting window.
- **Counting.** Results are read from the contract. Every vote is a public transaction anyone can recount.

## Run it locally

Needs Node.js 22 or newer and the MetaMask browser extension.

```bash
npm run setup      # once: installs all three projects
```

Then four terminals, in this order:

```bash
npm run chain      # 1. local blockchain on http://127.0.0.1:8545
npm run deploy     # 2. deploys the contract and seeds two demo elections (run once per chain start)
npm run backend    # 3. API on http://localhost:4000
npm run frontend   # 4. website on http://localhost:3000
```

### Set up MetaMask

`npm run chain` prints 20 test accounts with their private keys. Import two of them into MetaMask
(Account menu, Add account, Import account):

- **Account #0** is the contract owner and admin. Use it for the Admin page.
- **Account #2 or later** as a voter. (Account #1 is used by the backend, so leave it alone.)

The site asks MetaMask to add the "Hardhat Local" network (chain id 31337) the first time it needs it.

### Try the full flow

1. As the voter account, open **Register to vote** and send your details.
2. Switch MetaMask to account #0, open **Admin**, sign in and approve the request.
3. Switch back to the voter account, open an election, mark a box and cast the vote.

### If you restart the chain

The local chain forgets everything when it stops. After restarting it:

1. Run `npm run deploy` again.
2. Delete `backend/data/` so old registration requests don't linger.
3. In MetaMask: Settings, Advanced, **Clear activity tab data**. Otherwise MetaMask reuses old transaction
   numbers and transactions get stuck.

## Tests

```bash
npm test           # 20 contract tests
```

## Deploying to a real network (Sepolia)

```bash
cd contracts
SEPOLIA_RPC_URL=https://... DEPLOYER_PRIVATE_KEY=0x... RELAYER_ADDRESS=0x... npm run deploy:sepolia
```

`RELAYER_ADDRESS` is the address of the wallet the backend will sign with. The deploy script rewrites
`backend/src/contract/VotingSystem.json` and `frontend/src/contract/VotingSystem.json` with the new address.
Then configure `backend/.env` (see `backend/.env.example`: `RPC_URL`, `RELAYER_PRIVATE_KEY`, `JWT_SECRET`,
`CORS_ORIGIN`) and `frontend/.env.local` (see `frontend/.env.local.example`).

## Limits to know about

- **Votes are not secret.** The chain shows which wallet voted for which candidate. The contract guarantees
  the count is correct and tamper-proof, not that ballots are private. Secret ballots need a different design
  (commit-reveal or zero-knowledge proofs).
- **One wallet is not one person.** That link depends on the admin checking IDs before approving.
- **Registration requests are stored in a JSON file** (`backend/data/registrations.json`). Use a real database
  before running this for anything that matters.
- The contract has not had a security audit.

## API

| Method | Path | Access |
| --- | --- | --- |
| GET | `/api/info` | public |
| GET | `/api/elections`, `/api/elections/:id?voter=0x…`, `/api/elections/:id/receipts` | public |
| GET | `/api/voters/:address` | public |
| GET | `/api/auth/nonce?address=0x…`, POST `/api/auth/verify` | public |
| POST | `/api/registrations`, GET `/api/registrations/me` | signed-in wallet |
| GET | `/api/registrations`, POST `/api/registrations/:id/approve`, `/reject` | admin wallet |
