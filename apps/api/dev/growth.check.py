"""Manual only: python3 apps/api/dev/growth.check.py.

Reuses the isolated subscription fixture and exercises migration 0029 plus the
actual enrollment SQL. No application database, provider, payment or network use.
This check was written but not run during implementation.
"""
from pathlib import Path
import re
import runpy
import sqlite3
import time

api = Path(__file__).resolve().parents[1]
fixture = runpy.run_path(str(api / 'dev/subscription-ledger.check.py'))
db = fixture['db']
db.execute('ALTER TABLE users ADD COLUMN created_at_ms INTEGER NOT NULL DEFAULT 0')
db.executescript((api / 'migrations/0029_growth.sql').read_text())
now = int(time.time() * 1000)
db.execute("""INSERT INTO subscription_plans(id,code,name,price,billing_period,status,created_at_ms,updated_at_ms,
 included_credit_units,duration_days,max_agents,supports_group_chat)
 VALUES('trial','trial','Trial','0','once','active',?,?,20002,3,1,1)""", (now, now))
db.execute("""UPDATE growth_config SET payload_json=json_set(payload_json,'$.trialEnabled',json('true'),
 '$.trialPlanId','trial','$.trialMessageLimit',1,'$.trialImageLimit',1),updated_at_ms=?,trial_enabled_at_ms=?""", (now, now))
for user_id, created_at in [('new-user', now), ('prior-user', now), ('older-user', now - 1), ('requester', now)]:
    db.execute("INSERT INTO users(id,status,created_at_ms) VALUES(?,'active',?)", (user_id, created_at))
    db.execute("INSERT INTO user_role_bindings VALUES(?,'web-role','active')", (user_id,))
db.execute("""INSERT INTO user_subscription_bindings(id,user_id,subscription_plan_id,status,assigned_at_ms,assigned_by_user_id,plan_snapshot_json)
 SELECT 'prior-binding','prior-user','plan','revoked',?,'admin',snapshot_json FROM subscription_plan_snapshots WHERE plan_id='plan'""", (now,))

source = (api / 'src/growth/service.ts').read_text()
queries = re.findall(r'env\.DB\.prepare\(`(.*?)`\)', source, re.S)
enroll_sql = next(query for query in queries if query.startswith('INSERT INTO growth_trial_enrollments'))


def wallet(user_id='new-user'):
    return db.execute('SELECT available_units,reserved_units FROM credit_accounts WHERE user_id=?', (user_id,)).fetchone()


def reject(callback):
    before = db.execute('SELECT * FROM credit_accounts ORDER BY user_id').fetchall()
    ledger_count = db.execute('SELECT COUNT(*) FROM credit_ledger').fetchone()
    operation_count = db.execute('SELECT COUNT(*) FROM billing_operations').fetchone()
    try:
        callback()
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError('Expected an atomic rejection')
    assert db.execute('SELECT * FROM credit_accounts ORDER BY user_id').fetchall() == before
    assert db.execute('SELECT COUNT(*) FROM credit_ledger').fetchone() == ledger_count
    assert db.execute('SELECT COUNT(*) FROM billing_operations').fetchone() == operation_count


db.execute(enroll_sql, ('trial-binding', now, 'new-user'))
db.execute(enroll_sql, ('never-created', now + 1, 'new-user'))
db.execute(enroll_sql, ('never-prior', now, 'prior-user'))
db.execute(enroll_sql, ('never-older', now, 'older-user'))
assert db.execute('SELECT user_id,binding_id,source,message_limit,image_limit FROM growth_trial_enrollments').fetchall() == [('new-user', 'trial-binding', 'system', 1, 1)]
assert wallet() == (20002, 0)
assert db.execute("SELECT COUNT(*),SUM(cash_amount_micros) FROM credit_grants WHERE user_id='new-user'").fetchone() == (1, 0)
assert db.execute("SELECT max_operation_units,price_version_ids_json FROM credit_accounts WHERE user_id='new-user'").fetchone() == (0, '[]')
reject(lambda: db.execute("UPDATE growth_trial_enrollments SET message_limit=100 WHERE user_id='new-user'"))


def reserve(operation_id, scene, units):
    db.execute("""INSERT INTO billing_operations(id,user_id,scene,provider,model,credential_source,mode,status,idempotency_key,request_hash,
 price_version_id,reserved_units,max_cost_micros,max_input_tokens,max_output_tokens,max_calls,budget_day,created_at_ms,updated_at_ms,reconcile_at_ms,subscription_binding_id)
 VALUES(?,'new-user',?,'test','model','platform','enforce','reserved',?,'hash','price',?,0,1,1,1,'day',?,?,?,'trial-binding')""",
               (operation_id, scene, operation_id, units, now, now, now + 10000))


reserve('trial-failed-chat', 'single_chat', 1)
reject(lambda: reserve('overlap-group', 'group_chat', 1))
db.execute("UPDATE billing_operations SET status='released',updated_at_ms=? WHERE id='trial-failed-chat'", (now,))
assert wallet() == (20002, 0), 'An undelivered attempt does not spend trial credit or its message allowance'
reserve('trial-group', 'group_chat', 1)
db.execute("UPDATE billing_operations SET status='settled',charged_units=1,delivered=1,updated_at_ms=? WHERE id='trial-group'", (now,))
reject(lambda: reserve('over-chat', 'single_chat', 1))
reserve('trial-image', 'image_generation', 20000)
reject(lambda: reserve('overlap-image', 'image', 1))
db.execute("UPDATE billing_operations SET status='settled',charged_units=20000,delivered=1,updated_at_ms=? WHERE id='trial-image'", (now,))
db.execute(enroll_sql, ('no-refill', now + 2, 'new-user'))
assert wallet() == (1, 0), 'Refreshing enrollment never restores consumed credits'
reject(lambda: reserve('over-image', 'image', 1))
assert db.execute("SELECT COUNT(*) FROM user_subscription_bindings WHERE user_id='new-user'").fetchone() == (1,)

# Approval uses the same SQL statements and the same transaction boundary as D1.batch.
subscription_source = (api / 'src/subscription/service.ts').read_text()
subscription_queries = re.findall(r'env\.DB\.prepare\(`(.*?)`\)', subscription_source, re.S)
review_sql = next(query for query in subscription_queries if query.startswith('INSERT INTO growth_plan_request_reviews'))
mutation_sql = next(query for query in subscription_queries if query.startswith('INSERT INTO subscription_mutations'))
db.execute("""INSERT INTO growth_plan_requests(id,user_id,plan_id,plan_name,plan_price,note,status,
 expected_binding_id,expected_binding_status,expected_plan_updated_at_ms,created_at_ms,updated_at_ms)
 VALUES('request','requester','plan','Plan','9','Please review','pending',NULL,NULL,5,?,?)""", (now, now))


def approve(expected_binding, expected_status):
    db.execute('BEGIN')
    try:
        db.execute(review_sql, ('review', 'request', now, 'Approved after review', 'admin', 'session', now + 1))
        db.execute(mutation_sql, ('assignment', 'request-key', 'request-hash', 'admin', 'session', 'requester', None,
                                 'assign', 'plan', expected_binding, expected_status, 5, 'request-binding', 'assign', 'assign',
                                 expected_binding, expected_binding, 'plan', 'Approved after review', now + 1))
        db.execute('COMMIT')
    except Exception:
        db.execute('ROLLBACK')
        raise


reject(lambda: approve('prior-binding', 'revoked'))
assert db.execute("SELECT status,updated_at_ms FROM growth_plan_requests WHERE id='request'").fetchone() == ('pending', now)
assert db.execute('SELECT COUNT(*) FROM growth_plan_request_reviews').fetchone() == (0,)
approve(None, None)
assert db.execute("SELECT status FROM growth_plan_requests WHERE id='request'").fetchone() == ('approved',)
assert wallet('requester') == (500000, 0)
reject(lambda: approve(None, None))
assert db.execute("SELECT COUNT(*) FROM credit_grants WHERE user_id='requester'").fetchone() == (1,)
reject(lambda: db.execute("UPDATE growth_plan_request_reviews SET note='changed' WHERE id='review'"))

# A historical request cannot grant the configured once-only signup trial again.
db.execute("""INSERT INTO growth_plan_requests(id,user_id,plan_id,plan_name,plan_price,note,status,expected_plan_updated_at_ms,created_at_ms,updated_at_ms)
 VALUES('trial-request','requester','trial','Trial','0','Old request','pending',?,?,?)""", (now, now, now))
reject(lambda: db.execute(review_sql, ('invalid-review', 'trial-request', now, 'Do not grant twice', 'admin', 'session', now + 1)))
assert db.execute("SELECT status FROM growth_plan_requests WHERE id='trial-request'").fetchone() == ('pending',)
db.close()
print('Growth checks passed in an isolated in-memory database.')
