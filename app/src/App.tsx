import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Toaster, toast } from 'sonner'
import { PackageCheck, Wallet, Loader2, Plus, Truck, Check, AlertTriangle, Gavel, Coins, CircleDot } from 'lucide-react'
import { read, write, connectWallet, isWalletConnected, CONTRACT } from './genlayer'
import { Button } from './components/ui'

const EXPLORER = `https://explorer-bradbury.genlayer.com/contract/${CONTRACT}`
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`
const toGen = (w: string | number) => Number(BigInt(w || '0')) / 1e18
type Order = { id: string; buyer: string; seller: string; terms: string; amount_wei: string; state: string; buyer_evidence: string; seller_evidence: string; outcome: string; reason: string }
const STAGES = ['Funded', 'Shipped', 'Delivery', 'Settled']
function stageIdx(o: Order) { if (o.state === 'funded') return 1; if (o.state === 'shipped' || o.state === 'disputed') return 2; if (o.state === 'released' || o.state === 'resolved') return 4; return 0 }

export default function App() {
  const [wallet, setWallet] = useState<string | null>(null)
  const [stats, setStats] = useState({ total_orders: 0, released: 0, refunded: 0 })
  const [orders, setOrders] = useState<Order[]>([])
  const [open, setOpen] = useState(false)
  const [seller, setSeller] = useState(''); const [terms, setTerms] = useState(''); const [amt, setAmt] = useState('0.02')
  const [ev, setEv] = useState<Record<string, string>>({})
  const [creating, setCreating] = useState(false); const [busy, setBusy] = useState<string | null>(null)

  async function load() {
    try {
      const s = (await read('stats')) as any
      setStats({ total_orders: Number(s?.total_orders ?? 0), released: Number(s?.released ?? 0), refunded: Number(s?.refunded ?? 0) })
      const total = Number(s?.total_orders ?? 0); const out: Order[] = []
      for (let i = total - 1; i >= 0 && i >= total - 16; i--) { try { const o = (await read('get_order', [String(i)])) as any; if (o?.exists) out.push({ ...o, id: String(i) }) } catch {} }
      setOrders(out)
    } catch (e) { console.warn(e) }
  }
  useEffect(() => { load(); setWallet(isWalletConnected() ? 'connected' : null) /* eslint-disable-next-line */ }, [])

  async function connect() { try { const a = await connectWallet(); setWallet(a); toast.success(`Connected · ${short(a)}`) } catch (e: any) { toast.error(e?.message ?? 'Failed') } }
  function wei(g: string) { return BigInt(Math.round((Number(g) || 0) * 1e18)) }
  async function openOrder() { if (!seller.trim() || !terms.trim()) return toast.error('Seller + terms.'); if (!(Number(amt) >= 0.001)) return toast.error('≥ 0.001'); setCreating(true); const t = toast.loading('Funding escrow…'); try { await write('open_order', [seller.trim(), terms.trim()], wei(amt)); toast.success('Funded.', { id: t }); setSeller(''); setTerms(''); setOpen(false); await load() } catch (e: any) { toast.error(`Failed: ${e?.shortMessage ?? e?.message ?? e}`, { id: t }) } finally { setCreating(false) } }
  async function act(fn: string, args: any[], label: string, id: string) { setBusy(id); const t = toast.loading(`${label}…`); try { await write(fn, args); await load(); toast.success('Done.', { id: t }) } catch (e: any) { toast.error(`Failed: ${e?.shortMessage ?? e?.message ?? e}`, { id: t }) } finally { setBusy(null) } }

  return (
    <div className="min-h-screen bg-background text-foreground" style={{ fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif' }}>
      <Toaster theme="dark" position="top-center" richColors />
      {/* narrow receipt column — corner connect, no top bar */}
      <button onClick={connect} className="fixed right-4 top-4 z-30 rounded-full border border-border bg-card/70 px-3 py-1.5 text-xs backdrop-blur hover:border-primary"><Wallet className="mr-1 inline h-3.5 w-3.5" />{wallet && wallet !== 'connected' ? short(wallet) : wallet ? 'connected' : 'connect'}</button>
      <main className="mx-auto max-w-xl px-5 py-10">
        <div className="text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/15 text-primary"><PackageCheck className="h-6 w-6" /></div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight">OrderEscrow</h1>
          <p className="mt-1 text-sm text-muted">Escrowed orders, settled by consensus. {stats.released} released · {stats.refunded} refunded.</p>
          <Button size="sm" className="mt-4" variant={open ? 'ghost' : 'primary'} onClick={() => setOpen(!open)}><Plus className="h-4 w-4" />{open ? 'Cancel' : 'New order'}</Button>
        </div>
        {open && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="overflow-hidden">
            <div className="mt-4 grid gap-2 rounded-2xl border border-dashed border-border bg-card/40 p-4">
              <input value={seller} onChange={(e) => setSeller(e.target.value)} placeholder="Seller 0x…" className="rounded-lg border border-border bg-background/70 px-3 py-2 text-sm outline-none focus:border-primary/50" />
              <input value={terms} onChange={(e) => setTerms(e.target.value)} placeholder="Order terms" className="rounded-lg border border-border bg-background/70 px-3 py-2 text-sm outline-none focus:border-primary/50" />
              <div className="flex gap-2"><div className="relative flex-1"><input value={amt} onChange={(e) => setAmt(e.target.value)} className="w-full rounded-lg border border-border bg-background/70 px-3 py-2 pr-12 text-sm outline-none focus:border-primary/50" /><span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-accent">GEN</span></div><Button size="sm" onClick={openOrder} disabled={creating}>{creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Coins className="h-4 w-4" />} Fund</Button></div>
            </div>
          </motion.div>
        )}

        <div className="mt-8 space-y-4">
          {orders.length === 0 && <div className="text-center text-sm text-muted">No orders yet.</div>}
          {orders.map((o) => {
            const si = stageIdx(o); const disputed = o.state === 'disputed'; const e = ev[o.id] ?? ''
            return (
              <motion.div key={o.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="relative rounded-2xl border border-border bg-card/50 p-5" style={{ clipPath: 'polygon(0 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%)' }}>
                <div className="flex items-baseline justify-between border-b border-dashed border-border pb-3"><span className="text-lg font-extrabold tabular-nums">{toGen(o.amount_wei)} GEN</span><span className={`text-xs font-semibold uppercase ${o.state === 'released' ? 'text-true' : disputed ? 'text-false' : o.state === 'resolved' ? 'text-accent' : 'text-muted'}`}>{o.state}{o.state === 'resolved' ? `·${o.outcome}` : ''}</span></div>
                <div className="mt-2 flex justify-between text-[11px] text-muted"><span>{short(o.buyer)} → {short(o.seller)}</span><span>#{o.id}</span></div>
                <p className="mt-1 text-sm text-muted">{o.terms}</p>
                <div className="relative mt-5 flex items-center justify-between"><div className="absolute left-2 right-2 top-2.5 h-0.5 bg-border" /><div className="absolute left-2 top-2.5 h-0.5 bg-primary" style={{ width: `calc((100% - 1rem) * ${Math.max(0, si - 1) / 3})` }} />{STAGES.map((st, i) => { const done = i < si; const dn = disputed && i === 2; return <div key={i} className="relative z-10 flex flex-col items-center gap-1"><div className={`grid h-5 w-5 place-items-center rounded-full ring-4 ring-card ${dn ? 'bg-false text-background' : done ? 'bg-primary text-background' : 'border border-border bg-background text-muted'}`}>{dn ? <AlertTriangle className="h-3 w-3" /> : done ? <Check className="h-3 w-3" /> : <CircleDot className="h-2.5 w-2.5" />}</div><span className={`text-[10px] ${dn ? 'text-false' : done ? 'text-foreground' : 'text-muted'}`}>{dn ? 'Disputed' : st}</span></div> })}</div>
                {(o.state === 'funded' || o.state === 'shipped') && (
                  <div className="mt-4 flex flex-wrap items-center gap-2">{o.state === 'funded' && <Button size="sm" variant="outline" disabled={busy === o.id} onClick={() => act('mark_shipped', [o.id], 'Shipping', o.id)}><Truck className="h-4 w-4" /> Ship</Button>}<Button size="sm" disabled={busy === o.id} onClick={() => act('confirm', [o.id], 'Confirming', o.id)}><Check className="h-4 w-4" /> Confirm</Button><div className="flex min-w-0 flex-1 gap-2"><input value={e} onChange={(x) => setEv({ ...ev, [o.id]: x.target.value })} placeholder="dispute evidence…" className="min-w-0 flex-1 rounded-md border border-border bg-background/70 px-2 py-1.5 text-xs outline-none focus:border-primary/50" /><Button size="sm" variant="ghost" disabled={busy === o.id} onClick={() => act('dispute', [o.id, e], 'Disputing', o.id)}><AlertTriangle className="h-4 w-4 text-false" /></Button></div></div>
                )}
                {disputed && <div className="mt-4 flex flex-wrap items-center gap-2"><div className="flex min-w-0 flex-1 gap-2"><input value={e} onChange={(x) => setEv({ ...ev, [o.id]: x.target.value })} placeholder="seller response…" className="min-w-0 flex-1 rounded-md border border-border bg-background/70 px-2 py-1.5 text-xs outline-none focus:border-primary/50" /><Button size="sm" variant="outline" disabled={busy === o.id} onClick={() => act('respond', [o.id, e], 'Responding', o.id)}>Respond</Button></div><Button size="sm" disabled={busy === o.id} onClick={() => act('resolve', [o.id], 'Resolving', o.id)}>{busy === o.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gavel className="h-4 w-4" />} Resolve</Button></div>}
                {o.state === 'resolved' && o.reason && <p className="mt-3 border-t border-dashed border-border pt-2 text-xs text-muted">{o.reason}</p>}
              </motion.div>
            )
          })}
        </div>
        <div className="mt-8 text-center text-[11px] text-muted"><a href={EXPLORER} target="_blank" rel="noreferrer" className="hover:text-primary">{short(CONTRACT)} ↗</a></div>
      </main>
    </div>
  )
}
