"""OrderEscrow tests: resolution guards, split math, happy-path confirm + dispute→resolve flow."""

BUYER = "0xBuyer00000000000000000000000000000000001"
SELLER = "0x5e11e7000000000000000000000000000000002"
P = 10**18


def test_normalize_resolution(contract):
    n = contract.normalize_resolution
    assert n({"outcome": "release", "split_bps_to_seller": 0, "reason": "ok"})["split_bps_to_seller"] == 10000
    assert n({"outcome": "refund", "split_bps_to_seller": 9999, "reason": "x"})["split_bps_to_seller"] == 0
    assert n({"outcome": "split", "split_bps_to_seller": 6000, "reason": "x"})["split_bps_to_seller"] == 6000
    assert n({})["outcome"] == "refund"      # conservative default

def test_validate_resolution(contract):
    v = contract.validate_resolution
    assert v({"outcome": "split", "split_bps_to_seller": 5000, "reason": "half"})
    assert not v({"outcome": "void", "split_bps_to_seller": 0, "reason": "x"})
    assert not v({"outcome": "split", "split_bps_to_seller": 20000, "reason": "x"})
    assert not v({"outcome": "release", "split_bps_to_seller": 0, "reason": "  "})

def test_split_amounts(contract):
    s = contract.split_amounts
    assert s(1000, 3000) == (300, 700)
    assert s(1000, 10000) == (1000, 0)
    assert s(1000, 0) == (0, 1000)


def _new(contract):
    return contract, contract.OrderEscrow()

def test_happy_path_confirm(contract):
    mod, c = _new(contract)
    mod.gl.message.sender_address = BUYER; mod.gl.message.value = P
    oid = c.open_order(SELLER, "1x widget, ship in 5 days")
    mod.gl.message.value = 0
    # seller marks shipped
    mod.gl.message.sender_address = SELLER; c.mark_shipped(oid)
    # buyer confirms -> released
    mod.gl.message.sender_address = BUYER
    out = c.confirm(oid)
    assert out["outcome"] == "release"
    assert c.get_order(oid)["state"] == "released"
    assert c.stats()["released"] == 1
    mod.gl.message.sender_address = "0xa000000000000000000000000000000000000001"

def test_dispute_resolve_flow(contract):
    mod, c = _new(contract)
    mod.gl.message.sender_address = BUYER; mod.gl.message.value = P
    oid = c.open_order(SELLER, "Genuine item")
    mod.gl.message.value = 0
    c.dispute(oid, "Item never arrived")
    # only seller can respond
    mod.gl.message.sender_address = SELLER; c.respond(oid, "Tracking shows delivered")
    out = c.resolve(oid)   # offline default -> refund
    assert out["outcome"] == "refund" and out["to_buyer_wei"] == str(P)
    assert c.get_order(oid)["state"] == "resolved" and c.stats()["refunded"] == 1
    mod.gl.message.sender_address = "0xa000000000000000000000000000000000000001"

def test_only_buyer_confirms(contract):
    mod, c = _new(contract)
    mod.gl.message.sender_address = BUYER; mod.gl.message.value = P
    oid = c.open_order(SELLER, "terms"); mod.gl.message.value = 0
    mod.gl.message.sender_address = SELLER
    try:
        c.confirm(oid); assert False, "seller cannot confirm"
    except Exception:
        pass
    mod.gl.message.sender_address = "0xa000000000000000000000000000000000000001"
