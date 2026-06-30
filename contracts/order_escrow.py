# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
"""
OrderEscrow — buyer/seller commerce escrow with consensus dispute resolution.

A buyer funds escrow for an order against a seller and agreed terms. If all goes
well the buyer `confirm`s and funds release to the seller — no AI needed. If not,
either side opens a `dispute`; both submit evidence, and `resolve` has every
validator independently weigh the terms + evidence and decide
release / refund / split. The outcome is accepted only when validators agree
(comparative equivalence), then escrow is paid out accordingly via emit_transfer.

The verb is "two-sided commerce dispute → release / refund / split" — distinct
from one-sided deliverable proof or open-ended negotiation.
"""
import json
from genlayer import *

MIN_WEI = 10**15
OUTCOMES = ("release", "refund", "split")


def normalize_resolution(raw) -> dict:
    if not isinstance(raw, dict):
        raw = {}
    outcome = str(raw.get("outcome", "")).strip().lower()
    if outcome not in OUTCOMES:
        outcome = "refund"            # conservative default: return funds to the buyer
    bps = raw.get("split_bps_to_seller")
    if not isinstance(bps, int) or isinstance(bps, bool):
        bps = 0
    bps = max(0, min(10000, bps))
    if outcome == "release":
        bps = 10000
    elif outcome == "refund":
        bps = 0
    reason = raw.get("reason")
    reason = reason[:500] if isinstance(reason, str) and reason.strip() else "no reason"
    return {"outcome": outcome, "split_bps_to_seller": bps, "reason": reason}


def validate_resolution(data) -> bool:
    if not isinstance(data, dict):
        return False
    if data.get("outcome") not in OUTCOMES:
        return False
    b = data.get("split_bps_to_seller")
    if not isinstance(b, int) or isinstance(b, bool) or b < 0 or b > 10000:
        return False
    r = data.get("reason")
    return isinstance(r, str) and bool(r.strip())


def split_amounts(total_wei: int, bps_to_seller: int):
    total_wei = int(total_wei)
    to_seller = (total_wei * int(bps_to_seller)) // 10000
    return to_seller, total_wei - to_seller


@gl.evm.contract_interface
class _Payee:
    class View:
        pass

    class Write:
        pass


class OrderEscrow(gl.Contract):
    orders: TreeMap[str, str]
    order_count: u256
    released_count: u256
    refunded_count: u256

    def __init__(self):
        self.order_count = u256(0)
        self.released_count = u256(0)
        self.refunded_count = u256(0)

    @gl.public.write.payable
    def open_order(self, seller: str, terms: str) -> str:
        amt = int(gl.message.value)
        if amt < MIN_WEI:
            raise Exception("escrow below minimum")
        seller = str(seller).strip()
        terms = str(terms).strip()
        if not seller or not terms:
            raise Exception("seller and terms required")
        key = str(int(self.order_count))
        rec = {
            "buyer": str(gl.message.sender_address),
            "seller": seller[:60],
            "terms": terms[:800],
            "amount_wei": str(amt),
            "state": "funded",          # funded -> shipped -> released | disputed -> resolved
            "buyer_evidence": "",
            "seller_evidence": "",
            "outcome": "",
            "reason": "",
        }
        self.orders[key] = json.dumps(rec)
        self.order_count += u256(1)
        return key

    @gl.public.write
    def mark_shipped(self, order_id: str) -> None:
        o = self._load(order_id)
        if str(gl.message.sender_address) != o["seller"]:
            raise Exception("only the seller can mark shipped")
        if o["state"] != "funded":
            raise Exception("order not in funded state")
        o["state"] = "shipped"
        self.orders[order_id] = json.dumps(o)

    @gl.public.write
    def confirm(self, order_id: str) -> dict:
        """Happy path: buyer confirms receipt, funds release to the seller."""
        o = self._load(order_id)
        if str(gl.message.sender_address) != o["buyer"]:
            raise Exception("only the buyer can confirm")
        if o["state"] not in ("funded", "shipped"):
            raise Exception("order not confirmable")
        o["state"] = "released"
        o["outcome"] = "release"
        self.orders[order_id] = json.dumps(o)
        self.released_count += u256(1)
        _Payee(Address(o["seller"])).emit_transfer(value=u256(int(o["amount_wei"])))
        return {"order": order_id, "outcome": "release"}

    @gl.public.write
    def dispute(self, order_id: str, evidence: str) -> None:
        o = self._load(order_id)
        if str(gl.message.sender_address) != o["buyer"]:
            raise Exception("only the buyer can open a dispute")
        if o["state"] not in ("funded", "shipped"):
            raise Exception("order not disputable")
        o["state"] = "disputed"
        o["buyer_evidence"] = str(evidence).strip()[:800]
        self.orders[order_id] = json.dumps(o)

    @gl.public.write
    def respond(self, order_id: str, evidence: str) -> None:
        o = self._load(order_id)
        if str(gl.message.sender_address) != o["seller"]:
            raise Exception("only the seller can respond")
        if o["state"] != "disputed":
            raise Exception("no open dispute")
        o["seller_evidence"] = str(evidence).strip()[:800]
        self.orders[order_id] = json.dumps(o)

    @gl.public.write
    def resolve(self, order_id: str) -> dict:
        """Consensus weighs terms + evidence → release / refund / split, then pays out."""
        o = self._load(order_id)
        if o["state"] != "disputed":
            raise Exception("only disputed orders are resolved")
        res = self._resolve(o["terms"], o["buyer_evidence"], o["seller_evidence"])
        o["outcome"] = res["outcome"]
        o["reason"] = res["reason"]
        o["state"] = "resolved"
        self.orders[order_id] = json.dumps(o)

        to_seller, to_buyer = split_amounts(int(o["amount_wei"]), res["split_bps_to_seller"])
        if res["outcome"] == "refund" or (res["outcome"] == "split" and to_buyer == int(o["amount_wei"])):
            self.refunded_count += u256(1)
        elif res["outcome"] == "release":
            self.released_count += u256(1)
        if to_seller > 0:
            _Payee(Address(o["seller"])).emit_transfer(value=u256(to_seller))
        if to_buyer > 0:
            _Payee(Address(o["buyer"])).emit_transfer(value=u256(to_buyer))
        return {"order": order_id, "outcome": res["outcome"], "to_seller_wei": str(to_seller), "to_buyer_wei": str(to_buyer)}

    def _resolve(self, terms: str, buyer_ev: str, seller_ev: str) -> dict:
        def judge() -> str:
            prompt = f"""You are an e-commerce dispute arbiter. Decide a fair outcome from the terms and both sides' evidence.

AGREED TERMS:
{terms}

BUYER'S EVIDENCE:
{buyer_ev or "(none)"}

SELLER'S EVIDENCE:
{seller_ev or "(none)"}

Decide: "release" (pay seller in full), "refund" (return to buyer), or "split" (set split_bps_to_seller 0-10000).
Reply ONLY JSON: {{"outcome":"release|refund|split","split_bps_to_seller":<int 0-10000>,"reason":"<short>"}}"""
            raw = gl.nondet.exec_prompt(prompt, response_format="json")
            if not isinstance(raw, dict):
                try:
                    raw = json.loads(str(raw))
                except Exception:
                    raw = {}
            return json.dumps(normalize_resolution(raw))

        result = gl.eq_principle.prompt_comparative(
            judge,
            principle="The 'outcome' (release / refund / split) must match across validators; for 'split' the split_bps_to_seller must be within 1000 bps. Reasoning may differ.",
        )
        data = json.loads(result) if isinstance(result, str) else result
        if not validate_resolution(data):
            data = normalize_resolution(data if isinstance(data, dict) else {})
        return data

    def _load(self, order_id: str) -> dict:
        order_id = str(order_id)
        if order_id not in self.orders:
            raise Exception("unknown order")
        return json.loads(self.orders[order_id])

    @gl.public.view
    def get_order(self, order_id: str) -> dict:
        order_id = str(order_id)
        if order_id not in self.orders:
            return {"exists": False}
        o = json.loads(self.orders[order_id])
        o["exists"] = True
        return o

    @gl.public.view
    def stats(self) -> dict:
        return {"total_orders": int(self.order_count), "released": int(self.released_count), "refunded": int(self.refunded_count)}
