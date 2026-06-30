import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Toaster, toast } from 'sonner'
import {
  PackageCheck, Wallet, Loader2, Plus, Truck, Check, AlertTriangle, Gavel, ChevronDown, Coins,
} from 'lucide-react'
import { read, write, connectWallet, isWalletConnected, CONTRACT } from './genlayer'
import { Button } from './components/ui'
import { NumberTicker } from './components/magic'

const EXPLORER = `https://explorer-bradbury.genlayer.com/contract/${CONTRACT}`
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`
const toGen = (wei: string | number) => Number(BigInt(wei || '0')) / 1e18

type Order = { id: string; buyer: string; seller: string; terms: string; amount_wei: string; state: string; buyer_evidence: string; seller_evidence: string; outcome: string; reason: string }

const stateColor = (s: string) => s === 'released' ? 'text-true' : s === 'resolved' ? 'text-accent' : s === 'disputed' ? 'text-false' : 'text-muted'

export default function App() {
  const [wallet, setWallet] = useState<string | null>(null)
  const [stats, setStats] = useState({ total_orders: 0, released: 0, refunded: 0 })
  const [orders, setOrders] = useState<Order[]>([])
  const [open, setOpen] = useState(false); const [exp, setExp] = useState<string | null>(null)
  const [seller, setSeller] = useState(''); const [terms, setTerms] = useState(''); const [amt, setAmt] = useState('0.02')
  const [ev, setEv] = useState<Record<string, string>>({})
  const [creating, setCreating] = useState(false); const [busy, setBusy] = useState<string | null>(null)

  async function load() {
    try {
      const s = (await read('stats')) as any
      setStats({ total_orders: Number(s?.total_orders ?? 0), released: Number(s?.released ?? 0), refunded: Number(s?.refunded ?? 0) })
      const total = Number(s?.total_orders ?? 0); const out: Order[] = []
      for (let i = total - 1; i >= 0 && i >= total - 12; i--) { try { const o = (await read('get_order', [String(i)])) as any; if (o?.exists) out.push({ ...o, id: String(i) }) } catch {} }
      setOrders(out)
    } catch (e) { console.warn(e) }
  }
  useEffect(() => { load(); setWallet(isWalletConnected() ? 'connected' : null) /* eslint-disable-next-line */ }, [])

  async function connect() { try { const a = await connectWallet(); setWallet(a); toast.success(`Connected · ${short(a)}`) } catch (e: any) { toast.error(e?.message ?? 'Failed') } }
  function wei(g: string) { return BigInt(Math.round((Number(g) || 0) * 1e18)) }
  async function call(fn: string, args: any[], label: string, id: string, value = 0n) { setBusy(id); const t = toast.loading(`${label}…`); try { await write(fn, args, value); await load(); toast.success('Done.', { id: t }) } catch (e: any) { toast.error(`Failed: ${e?.shortMessage ?? e?.message ?? e}`, { id: t }) } finally { setBusy(null) } }
  async function open_order() { if (!seller.trim() || !terms.trim()) return toast.error('Seller + terms.'); const g = Number(amt); if (!(g >= 0.001)) return toast.error('Escrow ≥ 0.001 GEN'); setCreating(true); const t = toast.loading('Funding escrow…'); try { await write('open_order', [seller.trim(), terms.trim()], wei(amt)); toast.success('Escrow funded.', { id: t }); setSeller(''); setTerms(''); setOpen(false); await load() } catch (e: any) { toast.error(`Failed: ${e?.shortMessage ?? e?.message ?? e}`, { id: t }) } finally { setCreating(false) } }
  async function resolve(o: Order) { setBusy(o.id); const t = toast.loading('Arbiter weighing evidence… (30–60s)'); try { const out = (await write('resolve', [o.id])) as any; toast.success('Resolved.', { id: t }); await load() } catch (e: any) { toast.error(`Failed: ${e?.shortMessage ?? e?.message ?? e}`, { id: t }) } finally { setBusy(null) } }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Toaster theme="dark" position="top-right" richColors />
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(720px_circle_at_50%_-5%,#34d3991c,transparent_60%)]" />

      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-4xl items-center gap-2.5 px-5">
          <PackageCheck className="h-5 w-5 text-primary" /><span className="text-[15px] font-bold tracking-tight">OrderEscrow</span>
          <div className="ml-4 hidden font-mono text-xs text-muted md:block"><b className="text-foreground"><NumberTicker value={stats.total_orders} /></b> orders · <b className="text-true"><NumberTicker value={stats.released} /></b> released · <b className="text-false"><NumberTicker value={stats.refunded} /></b> refunded</div>
          <Button size="sm" className="ml-auto" variant={wallet ? 'outline' : 'primary'} onClick={connect}><Wallet className="h-4 w-4" />{wallet && wallet !== 'connected' ? short(wallet) : wallet ? 'Connected' : 'Connect'}</Button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-5 py-8">
        <h1 className="text-2xl font-black tracking-tight md:text-3xl">Escrow that settles disputes by consensus</h1>
        <p className="mt-1 text-sm text-muted">Buyer funds, seller ships, buyer confirms. If it goes sideways, validators weigh both sides and split the funds fairly.</p>

        <div className="mt-5"><Button onClick={() => setOpen(!open)} variant={open ? 'ghost' : 'primary'}><Plus className="h-4 w-4" />{open ? 'Cancel' : 'Open an order'}</Button></div>
        {open && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="overflow-hidden">
            <div className="mt-3 grid gap-2 rounded-xl border border-border bg-card/60 p-3">
              <input value={seller} onChange={(e) => setSeller(e.target.value)} placeholder="Seller address 0x…" className="rounded-md border border-border bg-background/70 px-3 py-2.5 text-sm outline-none focus:border-primary/50" />
              <textarea value={terms} onChange={(e) => setTerms(e.target.value)} rows={2} placeholder="Order terms (item, delivery, conditions)" className="resize-none rounded-md border border-border bg-background/70 px-3 py-2.5 text-sm outline-none focus:border-primary/50" />
              <div className="flex gap-2"><div className="relative flex-1"><input value={amt} onChange={(e) => setAmt(e.target.value)} className="w-full rounded-md border border-border bg-background/70 px-3 py-2.5 pr-12 text-sm outline-none focus:border-primary/50" /><span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-accent">GEN</span></div><Button size="sm" onClick={open_order} disabled={creating}>{creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Coins className="h-4 w-4" />} Fund escrow</Button></div>
            </div>
          </motion.div>
        )}

        <div className="mt-6 space-y-2">
          {orders.length === 0 && <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">No orders yet.</div>}
          {orders.map((o) => {
            const e = ev[o.id] ?? ''
            return (
              <div key={o.id} className="rounded-xl border border-border bg-card/50">
                <button onClick={() => setExp(exp === o.id ? null : o.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                  <Coins className="h-4 w-4 shrink-0 text-accent" />
                  <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="font-bold tabular-nums">{toGen(o.amount_wei)} GEN</span><span className="text-xs text-muted">→ {short(o.seller)}</span></div><div className="truncate text-[11px] text-muted">{o.terms}</div></div>
                  <span className={`text-xs font-semibold uppercase ${stateColor(o.state)}`}>{o.state}</span>
                  <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${exp === o.id ? 'rotate-180' : ''}`} />
                </button>
                <AnimatePresence>
                  {exp === o.id && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden border-t border-border/60">
                      <div className="space-y-3 p-4">
                        <div className="grid gap-2 sm:grid-cols-2 text-xs">
                          <div className="rounded-lg border border-border bg-background/40 p-2"><span className="text-[10px] uppercase text-muted">buyer</span><div className="font-mono">{short(o.buyer)}</div>{o.buyer_evidence && <p className="mt-1 text-muted">{o.buyer_evidence}</p>}</div>
                          <div className="rounded-lg border border-border bg-background/40 p-2"><span className="text-[10px] uppercase text-muted">seller</span><div className="font-mono">{short(o.seller)}</div>{o.seller_evidence && <p className="mt-1 text-muted">{o.seller_evidence}</p>}</div>
                        </div>
                        {o.state === 'resolved' && <div className="rounded-lg border border-accent/30 bg-accent/10 p-2 text-xs"><b className="uppercase text-accent">{o.outcome}</b>{o.reason ? ` · ${o.reason}` : ''}</div>}
                        {(o.state === 'funded' || o.state === 'shipped') && (
                          <div className="flex flex-wrap gap-2">
                            {o.state === 'funded' && <Button size="sm" variant="outline" disabled={busy === o.id} onClick={() => call('mark_shipped', [o.id], 'Marking shipped', o.id)}><Truck className="h-4 w-4" /> Mark shipped</Button>}
                            <Button size="sm" disabled={busy === o.id} onClick={() => call('confirm', [o.id], 'Confirming receipt', o.id)}><Check className="h-4 w-4" /> Confirm &amp; release</Button>
                            <div className="flex flex-1 gap-2"><input value={e} onChange={(ev2) => setEv({ ...ev, [o.id]: ev2.target.value })} placeholder="Dispute evidence…" className="min-w-0 flex-1 rounded-md border border-border bg-background/70 px-2 py-1.5 text-xs outline-none focus:border-primary/50" /><Button size="sm" variant="ghost" disabled={busy === o.id} onClick={() => call('dispute', [o.id, e], 'Opening dispute', o.id)}><AlertTriangle className="h-4 w-4 text-false" /> Dispute</Button></div>
                          </div>
                        )}
                        {o.state === 'disputed' && (
                          <div className="flex flex-wrap gap-2">
                            <div className="flex flex-1 gap-2"><input value={e} onChange={(ev2) => setEv({ ...ev, [o.id]: ev2.target.value })} placeholder="Seller response evidence…" className="min-w-0 flex-1 rounded-md border border-border bg-background/70 px-2 py-1.5 text-xs outline-none focus:border-primary/50" /><Button size="sm" variant="outline" disabled={busy === o.id} onClick={() => call('respond', [o.id, e], 'Responding', o.id)}>Respond</Button></div>
                            <Button size="sm" disabled={busy === o.id} onClick={() => resolve(o)}>{busy === o.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gavel className="h-4 w-4" />} Resolve</Button>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )
          })}
        </div>
      </main>

      <footer className="border-t border-border"><div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-6 text-xs text-muted"><span>OrderEscrow · consensus-arbitrated commerce escrow on GenLayer</span><a href={EXPLORER} target="_blank" rel="noreferrer" className="hover:text-primary">{short(CONTRACT)} ↗</a></div></footer>
    </div>
  )
}
