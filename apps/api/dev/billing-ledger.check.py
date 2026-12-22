"""Manual check: python3 apps/api/dev/billing-ledger.check.py (repository root).

Uses only Python's standard library and an isolated in-memory SQLite database.
This file does not contact D1, providers or payment services, and was not run
during implementation. It exercises the actual migration's accounting triggers.
"""

from pathlib import Path
import sqlite3


db = sqlite3.connect(":memory:", isolation_level=None)
db.execute("PRAGMA foreign_keys=ON")
db.execute("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT NOT NULL)")
for migration in ["0022_credit_billing.sql", "0026_image_direct_billing.sql", "0027_chat_direct_billing.sql"]:
    db.executescript((Path(__file__).resolve().parents[1] / "migrations" / migration).read_text())
db.executemany("INSERT INTO users VALUES(?,'active')", [("user",), ("admin",)])
db.execute("INSERT INTO credit_accounts(user_id,max_operation_units,price_version_ids_json) VALUES('user',2000,'[\"price\"]')")
db.execute("INSERT INTO billing_price_versions VALUES('price','test','model','single_chat','published',1,0,'{}','admin',0)")
db.execute("INSERT INTO billing_cost_budgets(bucket) VALUES('test-day')")
db.execute("UPDATE billing_settings SET mode='enforce',max_operation_cost_micros=100,daily_cost_budget_micros=100,total_cost_budget_micros=100")

for grant_id, kind, cash, expiry in [("promo", "promo", 0, 150), ("paid", "paid", 10000, None)]:
    db.execute("""INSERT INTO credit_grants(id,user_id,kind,units,cash_amount_micros,expires_at_ms,
        idempotency_key,request_hash,reason,actor_user_id,created_at_ms)
        VALUES(?,'user',?,1000,?,?,?,'hash','fixture','admin',0)""", (grant_id, kind, cash, expiry, grant_id))
    db.execute("""INSERT INTO credit_ledger(id,user_id,grant_id,kind,available_delta,reserved_delta,reason,created_at_ms)
        VALUES(?,'user',?,'grant',1000,0,'fixture',0)""", (f"grant-{grant_id}", grant_id))


def wallet():
    return db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id='user'").fetchone()


def aligned():
    assert wallet() == db.execute("SELECT SUM(available_units),SUM(reserved_units) FROM credit_grants WHERE user_id='user'").fetchone()
    assert wallet() == db.execute("SELECT SUM(available_delta),SUM(reserved_delta) FROM credit_ledger WHERE user_id='user'").fetchone()
    assert all(value >= 0 for value in db.execute("SELECT MIN(available_units),MIN(reserved_units),MIN(consumed_units) FROM credit_grants").fetchone())


def reserve(operation_id, units=1500, now=100, scene="single_chat"):
    db.execute("""INSERT INTO billing_operations(id,user_id,scene,provider,model,credential_source,mode,status,
        idempotency_key,request_hash,price_version_id,reserved_units,max_cost_micros,max_input_tokens,max_output_tokens,
        max_calls,budget_day,created_at_ms,updated_at_ms,reconcile_at_ms)
        VALUES(?,'user',?,'test','model','platform','enforce','reserved',?,'hash','price',?,100,100,100,4,'test-day',?,?,999)""",
        (operation_id, scene, operation_id, units, now, now))


def must_reject(callback):
    before = wallet()
    ledger_count = db.execute("SELECT COUNT(*) FROM credit_ledger").fetchone()[0]
    operations = db.execute("SELECT COUNT(*) FROM billing_operations").fetchone()
    budgets = db.execute("SELECT * FROM billing_cost_budgets ORDER BY bucket").fetchall()
    try:
        callback()
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("A guarded accounting operation unexpectedly succeeded")
    assert wallet() == before
    assert db.execute("SELECT COUNT(*) FROM credit_ledger").fetchone()[0] == ledger_count
    assert db.execute("SELECT COUNT(*) FROM billing_operations").fetchone() == operations
    assert db.execute("SELECT * FROM billing_cost_budgets ORDER BY bucket").fetchall() == budgets
    aligned()


def settle(operation_id, now):
    db.execute("""INSERT INTO model_usage_events(call_id,operation_id,user_id,phase,provider,model,credential_source,
        status,usage_source,reserved_cost_micros,billable,created_at_ms)
        VALUES(?,?,'user','reply','test','model','platform','pending','unknown',100,1,?)""", (f"call-{operation_id}", operation_id, now))
    db.execute("UPDATE model_usage_events SET status='completed',usage_source='provider',input_tokens=1,output_tokens=1,cost_micros=80,charge_units=1200,success=1,delivered=1 WHERE operation_id=?", (operation_id,))
    db.execute("UPDATE billing_operations SET status='settled',charged_units=1200,known_cost_micros=80,delivered=1,updated_at_ms=? WHERE id=?", (now, operation_id))
    assert wallet() == (800, 0)
    aligned()


def refund(operation_id, refund_id, now):
    db.execute("INSERT INTO billing_credit_refunds(id,operation_id,idempotency_key,actor_user_id,reason,created_at_ms) VALUES(?,?,?,'admin','Correct mistaken charge',?)", (refund_id, operation_id, refund_id, now))


assert wallet() == (2000, 0)
reserve("first")
assert wallet() == (500, 1500)
must_reject(lambda: reserve("insufficient", 600))
must_reject(lambda: reserve("budget-exceeded", 100))
must_reject(lambda: reserve("first"))
settle("first", 110)
assert db.execute("SELECT SUM(revenue_micros) FROM credit_ledger").fetchone()[0] == 2000
refund("first", "refund-first", 120)
assert wallet() == (2000, 0)
assert db.execute("SELECT SUM(revenue_micros) FROM credit_ledger").fetchone()[0] == 0
must_reject(lambda: refund("first", "refund-first-again", 121))
aligned()

# Allow a second operation after the first one's supplier cost has been consumed.
db.execute("UPDATE billing_settings SET daily_cost_budget_micros=1000,total_cost_budget_micros=1000")
reserve("second", now=130)
settle("second", 140)
refund("second", "refund-expired-promo", 200)
assert wallet() == (1000, 0), "Expired promotional credits must not become spendable on refund"
assert db.execute("SELECT SUM(revenue_micros) FROM credit_ledger").fetchone()[0] == 0
assert db.execute("SELECT SUM(refunded_units) FROM billing_operations").fetchone()[0] == 2400
assert db.execute("SELECT spent_micros FROM billing_cost_budgets WHERE bucket='global'").fetchone()[0] == 160
aligned()

# Fixed chat charges retain a single integer unit through reservation, settlement
# and refund, independently of the much larger supplier cost.
reserve("fixed-message", units=1, now=210)
assert wallet() == (999, 1)
must_reject(lambda: reserve("fixed-message", units=1, now=210))
db.execute("""INSERT INTO model_usage_events(call_id,operation_id,user_id,phase,provider,model,credential_source,
    status,usage_source,reserved_cost_micros,billable,created_at_ms)
    VALUES('fixed-call','fixed-message','user','reply','test','model','platform','pending','unknown',100,1,210)""")
db.execute("UPDATE model_usage_events SET status='completed',usage_source='provider',input_tokens=10,output_tokens=5,cost_micros=80,charge_units=NULL,success=1,delivered=1 WHERE call_id='fixed-call'")
db.execute("UPDATE billing_operations SET status='settled',charged_units=1,known_cost_micros=80,delivered=1,updated_at_ms=220 WHERE id='fixed-message'")
assert wallet() == (999, 0)
assert db.execute("SELECT SUM(revenue_micros) FROM credit_ledger").fetchone()[0] == 10
refund("fixed-message", "refund-fixed-message", 230)
assert wallet() == (1000, 0)
assert db.execute("SELECT SUM(revenue_micros) FROM credit_ledger").fetchone()[0] == 0
reserve("fixed-undelivered", units=1, now=240)
db.execute("UPDATE billing_operations SET status='released',charged_units=0,known_cost_micros=0,delivered=0,updated_at_ms=250 WHERE id='fixed-undelivered'")
assert wallet() == (1000, 0)
aligned()

# Direct image/chat requests bypass only saved consent/caps; other scenes keep them.
db.execute("UPDATE credit_accounts SET max_operation_units=0,price_version_ids_json='[]' WHERE user_id='user'")
must_reject(lambda: reserve("draft-no-consent", units=1, now=260, scene="companion_draft"))
db.execute("UPDATE credit_accounts SET max_operation_units=2000 WHERE user_id='user'")
must_reject(lambda: reserve("test-unaccepted-price", units=1, now=260, scene="connection_test"))
db.execute("UPDATE credit_accounts SET max_operation_units=1,price_version_ids_json='[\"price\"]' WHERE user_id='user'")
must_reject(lambda: reserve("draft-over-cap", units=2, now=260, scene="companion_draft"))
for index, (scene, cap) in enumerate([("image", 0), ("image_generation", 1)]):
    db.execute("UPDATE credit_accounts SET max_operation_units=?,price_version_ids_json='[]' WHERE user_id='user'", (cap,))
    reserve(scene, units=300, now=260, scene=scene)
    assert wallet() == (700 - index * 300, 300)
    must_reject(lambda: reserve(scene, units=300, now=260, scene=scene))
    db.execute("""INSERT INTO model_usage_events(call_id,operation_id,user_id,phase,provider,model,credential_source,
        status,usage_source,reserved_cost_micros,cost_micros,charge_units,image_count,success,delivered,billable,created_at_ms)
        VALUES(?,?,'user','image_generation','test','model','platform','completed','provider',100,80,300,1,1,1,1,260)""", (scene, scene))
    db.execute("UPDATE billing_operations SET status='settled',charged_units=300,known_cost_micros=80,delivered=1,updated_at_ms=270 WHERE id=?", (scene,))
    assert wallet() == (700 - index * 300, 0)
    assert db.execute("SELECT max_operation_units,price_version_ids_json FROM credit_accounts WHERE user_id='user'").fetchone() == (cap, '[]')
    must_reject(lambda: reserve(scene, units=300, now=260, scene=scene))
    aligned()
must_reject(lambda: reserve("image-insufficient", units=401, now=280, scene="image_generation"))
db.execute("UPDATE credit_accounts SET status='frozen' WHERE user_id='user'")
must_reject(lambda: reserve("image-frozen", units=1, now=280, scene="image_generation"))
db.execute("UPDATE credit_accounts SET status='active' WHERE user_id='user'")
must_reject(lambda: reserve("test-still-unaccepted", units=1, now=280, scene="connection_test"))

# Undelivered images release their reservation once, without charging or restoring extra credit.
reserve("image-undelivered", units=100, now=280, scene="image_generation")
assert wallet() == (300, 100)
for _ in range(2):
    db.execute("UPDATE billing_operations SET status='released',charged_units=0,known_cost_micros=0,delivered=0,updated_at_ms=290 WHERE id='image-undelivered'")
assert wallet() == (400, 0)
assert db.execute("SELECT COUNT(*) FROM credit_ledger WHERE operation_id='image-undelivered' AND kind='release'").fetchone() == (1,)
must_reject(lambda: reserve("image-undelivered", units=100, now=280, scene="image_generation"))
aligned()

# One user send costs one integer unit without saved consent, including group replies.
db.execute("UPDATE credit_accounts SET max_operation_units=0,price_version_ids_json='[]' WHERE user_id='user'")
for scene, reply_count in [("single_chat", 1), ("group_chat", 3)]:
    operation_id = f"direct-{scene}"
    before = wallet()[0]
    reserve(operation_id, units=1, now=300, scene=scene)
    assert wallet() == (before - 1, 1)
    must_reject(lambda: reserve(operation_id, units=1, now=300, scene=scene))
    for reply in range(reply_count):
        db.execute("""INSERT INTO model_usage_events(call_id,operation_id,user_id,phase,provider,model,credential_source,
            status,usage_source,reserved_cost_micros,cost_micros,charge_units,input_tokens,output_tokens,success,delivered,billable,created_at_ms)
            VALUES(?,?,'user','reply','test','model','platform','completed','provider',20,20,NULL,10,5,1,1,1,300)""",
            (f"{operation_id}-reply-{reply}", operation_id))
    for _ in range(2):
        db.execute("UPDATE billing_operations SET status='settled',charged_units=1,known_cost_micros=?,delivered=1,updated_at_ms=310 WHERE id=?",
                   (reply_count * 20, operation_id))
    assert wallet() == (before - 1, 0)
    assert db.execute("SELECT charged_units FROM billing_operations WHERE id=?", (operation_id,)).fetchone() == (1,)
    assert db.execute("SELECT COUNT(*),SUM(-reserved_delta) FROM credit_ledger WHERE operation_id=? AND kind='settle'", (operation_id,)).fetchone() == (1, 1)
    assert db.execute("SELECT max_operation_units,price_version_ids_json FROM credit_accounts WHERE user_id='user'").fetchone() == (0, '[]')
    must_reject(lambda: reserve(operation_id, units=1, now=300, scene=scene))

    # An undelivered send restores its one-unit reservation exactly once.
    failed_id = f"{operation_id}-undelivered"
    reserve(failed_id, units=1, now=320, scene=scene)
    assert wallet() == (before - 2, 1)
    for _ in range(2):
        db.execute("UPDATE billing_operations SET status='released',charged_units=0,known_cost_micros=0,delivered=0,updated_at_ms=330 WHERE id=?", (failed_id,))
    assert wallet() == (before - 1, 0)
    assert db.execute("SELECT COUNT(*) FROM credit_ledger WHERE operation_id=? AND kind='release'", (failed_id,)).fetchone() == (1,)
    must_reject(lambda: reserve(failed_id, units=1, now=320, scene=scene))

    # A pending image can occupy the balance, but must not authorize another chat on credit.
    hold_id = f"{operation_id}-hold"
    reserve(hold_id, units=before - 1, now=340, scene="image_generation")
    assert wallet() == (0, before - 1)
    must_reject(lambda: reserve(f"{operation_id}-insufficient", units=1, now=340, scene=scene))
    db.execute("UPDATE billing_operations SET status='released',updated_at_ms=350 WHERE id=?", (hold_id,))
    assert wallet() == (before - 1, 0)
    db.execute("UPDATE credit_accounts SET status='frozen' WHERE user_id='user'")
    must_reject(lambda: reserve(f"{operation_id}-frozen", units=1, now=360, scene=scene))
    db.execute("UPDATE credit_accounts SET status='active' WHERE user_id='user'")
    db.execute("UPDATE billing_settings SET total_cost_budget_micros=0")
    must_reject(lambda: reserve(f"{operation_id}-budget", units=1, now=360, scene=scene))
    db.execute("UPDATE billing_settings SET total_cost_budget_micros=1000")
    aligned()
assert wallet() == (398, 0), "Two delivered user sends cost two units, regardless of reply count"

# A delivered reply with unresolved supplier usage stays reserved for reconciliation.
reserve("chat-unknown-usage", units=1, now=400, scene="single_chat")
db.execute("""INSERT INTO model_usage_events(call_id,operation_id,user_id,phase,provider,model,credential_source,
    status,usage_source,reserved_cost_micros,billable,created_at_ms)
    VALUES('unknown-call','chat-unknown-usage','user','reply','test','model','platform','unknown','unknown',100,1,400)""")
db.execute("UPDATE billing_operations SET status='reconciling',delivered=1,cost_unknown=1,updated_at_ms=410 WHERE id='chat-unknown-usage'")
assert wallet() == (397, 1)
must_reject(lambda: db.execute("UPDATE billing_operations SET status='released',updated_at_ms=420 WHERE id='chat-unknown-usage'"))
must_reject(lambda: db.execute("UPDATE billing_operations SET status='settled',charged_units=1,updated_at_ms=420 WHERE id='chat-unknown-usage'"))
assert db.execute("SELECT status,charged_units FROM billing_operations WHERE id='chat-unknown-usage'").fetchone() == ('reconciling', 0)
assert db.execute("SELECT COUNT(*) FROM credit_ledger WHERE operation_id='chat-unknown-usage' AND kind IN ('settle','release')").fetchone() == (0,)
aligned()
print("Billing ledger checks passed in an isolated in-memory database.")
