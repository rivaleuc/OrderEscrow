# OrderEscrow

**Buyer/seller commerce escrow with GenLayer consensus dispute resolution.**

[![GenLayer](https://img.shields.io/badge/GenLayer-Bradbury-ff4d6d)](https://genlayer.com) [![chainId](https://img.shields.io/badge/chainId-4221-4dd0e1)](https://docs.genlayer.com) [![contract](https://img.shields.io/badge/contract-Python%20GenVM-8a63d2)](https://docs.genlayer.com) [![tests](https://img.shields.io/badge/tests-6%2F6%20passing-3fb950)](tests) [![frontend](https://img.shields.io/badge/frontend-React%20%2B%20Vite%20%2B%20genlayer--js-22a6f2)](app) [![live](https://img.shields.io/badge/live-orderescrow.pages.dev-f59e0b)](https://orderescrow.pages.dev) [![License](https://img.shields.io/badge/license-MIT-2dd4bf)](LICENSE)

A buyer funds escrow for an order against a seller and agreed terms. If all goes well the buyer
`confirm`s and funds release to the seller — no AI needed. If not, the buyer opens a `dispute`; both
sides submit evidence, and `resolve` has every validator independently weigh the terms + evidence and
decide **release / refund / split**. The outcome is accepted only when validators agree (comparative
equivalence), then escrow pays out via `emit_transfer`.

The verb is **"two-sided commerce dispute → release / refund / split"** — distinct from one-sided
deliverable proof or open-ended negotiation.

- **Live demo:** https://orderescrow.pages.dev
- **Contract (Bradbury, chain 4221):** `0xD48c8F3825C8e87b389b716D9A860d7ABAA8d8B8`
- **Deployed from:** `rivale` (`0xc388…51A44`)
- **Explorer:** https://explorer-bradbury.genlayer.com/contract/0xD48c8F3825C8e87b389b716D9A860d7ABAA8d8B8

---

## Why GenLayer is essential

A fair escrow needs a neutral judge of messy, real-world evidence — exactly what a deterministic EVM
lacks. GenLayer has many validators weigh both sides and agree on the outcome before money moves, with
a `split` option for partial fault. The happy path (`confirm`) stays trustless and AI-free.

## Workflow

| Step | Method | What happens |
| --- | --- | --- |
| Open | `open_order(seller, terms)` *(payable)* | Buyer funds escrow. |
| Ship / Confirm | `mark_shipped(id)` / `confirm(id)` | Seller ships; buyer confirms → release (no AI). |
| Dispute | `dispute(id, evidence)` / `respond(id, evidence)` | Both sides put evidence on record. |
| Resolve | `resolve(id)` | Consensus → release / refund / split, paid via `emit_transfer`. |
| Read | `get_order(id)` / `stats()` | State, evidence, outcome. |

### Correctness check & payout math

`_resolve` wraps the ruling in **`gl.eq_principle.prompt_comparative`** — principle: *"the outcome
(release / refund / split) must match; for split, `split_bps_to_seller` within 1000 bps."*
`validate_resolution` enforces the outcome enum + 0–10000 bps; `normalize_resolution` defaults to
**refund** (return to buyer) on an unclear call and pins bps for release/refund. `split_amounts` does the
integer division. Role guards (only buyer confirms/disputes, only seller ships/responds) are enforced
on-chain. Unit-tested incl. happy-path confirm + dispute→resolve.

## Architecture

```
OrderEscrow/
├── contracts/order_escrow.py  ← GenLayer Intelligent Contract (escrow + consensus dispute split via emit_transfer)
├── tests/                     ← pytest: resolution guards, split math, confirm + dispute flows, role guards
└── app/                       ← React + Vite + Tailwind v4 + Framer Motion (21st.dev style)
                                 emerald commerce theme, order tracker + two-sided dispute panel
```

## Tests

```bash
cd OrderEscrow
python3 -m venv .venv && .venv/bin/pip install pytest -q
.venv/bin/python -m pytest tests/ -q
```
Covers `normalize_resolution` / `validate_resolution`, `split_amounts`, a happy-path **confirm→release**,
a **dispute→respond→resolve(refund)**, and a role guard (shim auto-inits `TreeMap`, stubs `emit_transfer`,
varies `sender_address`/`value`). On-chain: deployment verified live (`stats`); payable paths in-app.

## Deploy

```bash
genlayer deploy --contract contracts/order_escrow.py
```
