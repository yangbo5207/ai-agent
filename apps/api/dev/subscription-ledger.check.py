"""Manual only: python3 apps/api/dev/subscription-ledger.check.py.

Exercises the real migrations and synchronization SQL in an isolated in-memory
database. No provider requests, local D1 writes or payment calls. Not run by Codex.
"""
from pathlib import Path
import json
import re
import sqlite3
import time

api = Path(__file__).resolve().parents[1]
db = sqlite3.connect(':memory:', isolation_level=None)
db.execute('PRAGMA foreign_keys=ON')
db.executescript('''
CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT NOT NULL);
CREATE TABLE applications(id TEXT PRIMARY KEY,code TEXT,status TEXT);
CREATE TABLE roles(id TEXT PRIMARY KEY,application_id TEXT,code TEXT,status TEXT);
CREATE TABLE user_role_bindings(user_id TEXT,role_id TEXT,status TEXT);
CREATE TABLE user_emails(user_id TEXT,normalized_email TEXT);
CREATE TABLE auth_sessions(id TEXT PRIMARY KEY,user_id TEXT,application_id TEXT,revoked_at_ms INTEGER,expires_at_ms INTEGER);
CREATE TABLE user_agent_companions(id TEXT PRIMARY KEY,user_id TEXT,source_agent_id TEXT,visibility TEXT,status TEXT);
INSERT INTO users VALUES('user','active'),('legacy','active'),('legacy-finite','active'),('admin','active');
INSERT INTO applications VALUES('web','web','active'),('admin','admin','active');
INSERT INTO roles VALUES('web-role','web','web_user','active'),('owner','admin','admin_owner','active');
INSERT INTO user_role_bindings VALUES('user','web-role','active'),('admin','owner','active');
INSERT INTO auth_sessions VALUES('session','admin','admin',NULL,9007199254740991);
''')
for filename in ['0004_subscription_plans.sql', '0005_subscription_plan_capabilities.sql', '0006_user_subscription_bindings.sql',
                 '0016_agent_group_chats.sql', '0022_credit_billing.sql']:
    db.executescript((api / 'migrations' / filename).read_text())
db.execute("""INSERT INTO subscription_plans(id,code,name,price,billing_period,status,created_at_ms,updated_at_ms,max_agents)
 VALUES('plan','plan','Plan','9','month','active',0,0,3)""")
db.execute("INSERT INTO user_subscription_bindings(id,user_id,subscription_plan_id,status,assigned_at_ms,assigned_by_user_id) VALUES('legacy-binding','legacy','plan','active',0,NULL)")
db.executescript((api / 'migrations/0023_subscription_lifecycle.sql').read_text())
legacy_now = int(time.time() * 1000)
legacy_expiry = legacy_now + 86400000
db.execute("""INSERT INTO user_subscription_bindings(id,user_id,subscription_plan_id,status,assigned_at_ms,assigned_by_user_id,plan_snapshot_json,expires_at_ms)
 SELECT 'legacy-finite-binding','legacy-finite','plan','active',?,'admin',snapshot_json,? FROM subscription_plan_snapshots WHERE plan_id='plan'""",
 (legacy_now - 7 * 86400000, legacy_expiry))
db.executescript((api / 'migrations/0024_legacy_subscription_allowances.sql').read_text())
db.executescript((api / 'migrations/0025_zero_subscription_allowances.sql').read_text())
db.executescript((api / 'migrations/0026_image_direct_billing.sql').read_text())
db.executescript((api / 'migrations/0027_chat_direct_billing.sql').read_text())
db.executescript((api / 'migrations/0030_subscription_allowance_adjustments.sql').read_text())
assert db.execute("SELECT credit_start_at_ms FROM user_subscription_bindings WHERE id='legacy-binding'").fetchone() == (None,)
assert db.execute("SELECT COUNT(*) FROM credit_grants WHERE user_id='legacy'").fetchone() == (0,)
db.execute("UPDATE subscription_plans SET included_credit_units=20000,duration_days=10,grant_interval_days=3,updated_at_ms=1 WHERE id='plan'")


def mutation(key, action, expected, status, new_binding, changed, now, plan_version=1, user_id='user'):
    db.execute('''INSERT INTO subscription_mutations(id,idempotency_key,request_hash,actor_user_id,actor_session_id,
      user_id,action,plan_id,expected_binding_id,expected_binding_status,expected_plan_updated_at_ms,new_binding_id,changed,reason,created_at_ms)
      VALUES(?,?,?,'admin','session',?,?,'plan',?,?,?,?,?,'Manual check',?)''',
      (key, key, key, user_id, action, expected, status, plan_version, new_binding, changed, now))


def wallet():
    return db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id='user'").fetchone()


def reject(callback):
    before = wallet()
    audit = db.execute('SELECT COUNT(*) FROM subscription_mutations').fetchone()
    try:
        callback()
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError('Expected atomic rejection')
    assert wallet() == before
    assert db.execute('SELECT COUNT(*) FROM subscription_mutations').fetchone() == audit


mutation('first', 'assign', None, None, 'binding-1', 1, 1000)
assert wallet() == (20000, 0)
assert db.execute('SELECT SUM(cash_amount_micros) FROM credit_grants').fetchone() == (0,)
reject(lambda: mutation('first', 'assign', None, None, 'duplicate', 1, 1000))
mutation('same-plan', 'assign', 'binding-1', 'active', 'no-new-binding', 0, 1001)
assert wallet() == (20000, 0)
assert db.execute("SELECT COUNT(*) FROM user_subscription_bindings WHERE user_id='user'").fetchone() == (1,)
reject(lambda: mutation('stale-catalog', 'renew', 'binding-1', 'active', 'bad', 1, 1002, plan_version=0))

# Synchronize the actual service SQL with a skipped period: only today's period is granted.
source = (api / 'src/subscription/service.ts').read_text()
queries = re.findall(r'env\.DB\.prepare\(`(.*?)`\)', source, re.S)
period_sql = next(query for query in queries if query.startswith('WITH eligible'))
expire_sql = next(query for query in queries if query.startswith('INSERT INTO credit_ledger'))
day = 86400000
current_time = 1000 + 7 * day
db.execute(period_sql, (current_time, current_time, 'user', 'user', None, None, current_time, current_time))
db.execute(expire_sql, (current_time, 'user', 'user', current_time))
assert wallet() == (20000, 0), 'Expired previous periods must not roll over'
assert db.execute('SELECT period_start_at_ms FROM credit_grants ORDER BY period_start_at_ms').fetchall() == [(1000,), (1000 + 6 * day,)]
db.execute(period_sql, (float(current_time + 20), float(current_time + 20), 'user', 'user', None, None, float(current_time + 20), float(current_time + 20)))
assert wallet() == (20000, 0), 'REAL-bound timestamps must not produce another period'

# Reserve old plan credit, renew immediately, then release the old operation.
db.execute("INSERT INTO billing_price_versions VALUES('price','test','model','single_chat','published',1,0,'{}','admin',0)")
db.execute("UPDATE credit_accounts SET max_operation_units=20000,price_version_ids_json='[\"price\"]' WHERE user_id='user'")
db.execute("INSERT INTO billing_cost_budgets(bucket) VALUES('day')")
db.execute('''INSERT INTO billing_operations(id,user_id,scene,provider,model,credential_source,mode,status,idempotency_key,request_hash,
 price_version_id,reserved_units,max_cost_micros,max_input_tokens,max_output_tokens,max_calls,budget_day,created_at_ms,updated_at_ms,reconcile_at_ms,subscription_binding_id)
 VALUES('op','user','single_chat','test','model','platform','enforce','reserved','op','hash','price',2000,0,1,1,1,'day',?,?,?,'binding-1')''',
 (current_time, current_time, current_time + 10000))
assert wallet() == (18000, 2000)
mutation('renew', 'renew', 'binding-1', 'active', 'binding-2', 1, current_time + 1)
assert wallet() == (20000, 2000), 'Renewal expires only old spendable credit and preserves its reservation'
db.execute("UPDATE billing_operations SET status='released',updated_at_ms=? WHERE id='op'", (current_time + 2,))
assert wallet() == (20000, 0), 'Release after renewal must not resurrect old plan credits'
mutation('revoke', 'revoke', 'binding-2', 'active', 'unused', 1, current_time + 3)
assert wallet() == (0, 0)
reject(lambda: mutation('stale-review', 'renew', 'binding-2', 'active', 'bad', 1, current_time + 4))
mutation('same-revoked', 'assign', 'binding-2', 'revoked', 'unused-2', 0, current_time + 5)
assert wallet() == (0, 0), 'Restoring the same plan requires explicit renewal'
assert wallet() == db.execute("SELECT SUM(available_units),SUM(reserved_units) FROM credit_grants WHERE user_id='user'").fetchone()
assert wallet() == db.execute("SELECT SUM(available_delta),SUM(reserved_delta) FROM credit_ledger WHERE user_id='user'").fetchone()

# Legacy zero-allowance plans become usable automatically once the catalog has an allowance.
# Use the service's complete D1 batch SQL, including the one-time conversion and ledger.
ensure_sql = next(query for query in queries if query.startswith('INSERT OR IGNORE INTO credit_accounts'))
activate_sql = next(query for query in queries if query.startswith('UPDATE user_subscription_bindings AS b'))
adjust_sql = next(query for query in queries if query.startswith('WITH allowance_adjustment'))


def sync_allowance(user_id, now, plan_id=None, actor_id=None, catalog_version=None):
    db.execute('BEGIN')
    try:
        db.execute(ensure_sql, (now, user_id, user_id, plan_id, plan_id))
        db.execute(activate_sql, (now, user_id, user_id, plan_id, plan_id))
        db.execute(period_sql, (now, now, user_id, user_id, plan_id, plan_id, now, now))
        db.execute(adjust_sql, (now, actor_id, catalog_version, user_id, user_id, plan_id, plan_id))
        db.execute(expire_sql, (now, user_id, user_id, now))
        db.execute('COMMIT')
    except Exception:
        db.execute('ROLLBACK')
        raise


db.execute("UPDATE subscription_plans SET included_credit_units=0 WHERE id='plan'")
sync_allowance('legacy', legacy_now)
assert db.execute("SELECT credit_start_at_ms FROM user_subscription_bindings WHERE id='legacy-binding'").fetchone() == (None,)
assert db.execute("SELECT COUNT(*) FROM subscription_allowance_activations").fetchone() == (0,)
db.execute("UPDATE subscription_plans SET included_credit_units=20000,grant_interval_days=3,max_agents=99,duration_days=1,updated_at_ms=2 WHERE id='plan'")
sync_allowance('legacy', legacy_now)
sync_allowance('legacy-finite', legacy_now)
assert db.execute("SELECT credit_start_at_ms,assigned_at_ms,assigned_by_user_id,expires_at_ms FROM user_subscription_bindings WHERE id='legacy-binding'").fetchone() == (0, 0, None, None)
assert db.execute("SELECT json_extract(plan_snapshot_json,'$.maxAgents'),json_extract(plan_snapshot_json,'$.durationDays'),expires_at_ms FROM user_subscription_bindings WHERE id='legacy-finite-binding'").fetchone() == (3, None, legacy_expiry)
assert db.execute("SELECT expires_at_ms FROM credit_grants WHERE user_id='legacy-finite'").fetchone() == (legacy_expiry,)
assert db.execute("SELECT COUNT(*) FROM credit_grants WHERE user_id='legacy'").fetchone() == (1,), 'No backfill of missed periods'
assert db.execute("SELECT actor_user_id,reason LIKE 'Automatic legacy%' FROM credit_grants WHERE user_id='legacy'").fetchone() == ('legacy', 1)
assert db.execute("SELECT max_operation_units,price_version_ids_json FROM credit_accounts WHERE user_id='legacy'").fetchone() == (0, '[]'), 'Automatic allowance activation must not accept spending consent'
assert db.execute("SELECT COUNT(*),MIN(source),MIN(catalog_updated_at_ms) FROM subscription_allowance_activations").fetchone() == (2, 'system', 2)
reject(lambda: db.execute("UPDATE user_subscription_bindings SET credit_start_at_ms=1 WHERE id='legacy-binding'"))
reject(lambda: db.execute("UPDATE subscription_allowance_activations SET source='system' WHERE binding_id='legacy-binding'"))

# Consume from the automatically activated allowance; repeat reads cannot restore spent units.
db.execute("UPDATE credit_accounts SET max_operation_units=20000,price_version_ids_json='[\"price\"]' WHERE user_id='legacy'")
db.execute('''INSERT INTO billing_operations(id,user_id,scene,provider,model,credential_source,mode,status,idempotency_key,request_hash,
 price_version_id,reserved_units,max_cost_micros,max_input_tokens,max_output_tokens,max_calls,budget_day,created_at_ms,updated_at_ms,reconcile_at_ms,subscription_binding_id)
 VALUES('legacy-op','legacy','single_chat','test','model','platform','enforce','reserved','legacy-op','hash','price',2000,0,1,1,1,'day',?,?,?,'legacy-binding')''',
 (legacy_now, legacy_now, legacy_now + 10000))
db.execute("UPDATE billing_operations SET status='settled',charged_units=2000,delivered=1,updated_at_ms=? WHERE id='legacy-op'", (legacy_now,))
sync_allowance('legacy', legacy_now)
sync_allowance('legacy', legacy_now)
assert db.execute("SELECT available_units,reserved_units,max_operation_units,price_version_ids_json FROM credit_accounts WHERE user_id='legacy'").fetchone() == (18000, 0, 20000, '["price"]')
assert db.execute("SELECT COUNT(*) FROM subscription_allowance_activations WHERE binding_id='legacy-binding'").fetchone() == (1,)
db.execute("UPDATE subscription_plans SET included_credit_units=50000 WHERE id='plan'")
sync_allowance('legacy', legacy_now)
assert db.execute("SELECT available_units FROM credit_accounts WHERE user_id='legacy'").fetchone() == (48000,), 'Top up the difference without restoring consumed units'
assert db.execute("SELECT from_units,to_units,actor_user_id FROM subscription_allowance_adjustments WHERE grant_id IN (SELECT id FROM credit_grants WHERE user_id='legacy')").fetchall() == [(20000, 50000, None)]

# New zero-allowance assignments already have a credit start, but have never received a grant.
# Create them through the real mutation trigger so the original regression stays covered.
db.execute("UPDATE subscription_plans SET included_credit_units=0,grant_interval_days=1,max_agents=3,duration_days=10,updated_at_ms=3 WHERE id='plan'")
zero_now = int(time.time() * 1000)
zero_start = zero_now - 7 * day
for user_id, assigned_at in [('zero-new', zero_start), ('zero-expired', zero_now - 11 * day),
                             ('zero-revoked', zero_start), ('zero-disabled', zero_start)]:
    db.execute("INSERT INTO users VALUES(?,'active')", (user_id,))
    db.execute("INSERT INTO user_role_bindings VALUES(?,'web-role','active')", (user_id,))
    mutation(user_id, 'assign', None, None, user_id + '-binding', 1, assigned_at, plan_version=3, user_id=user_id)
mutation('zero-revoke', 'revoke', 'zero-revoked-binding', 'active', 'unused-zero', 1, zero_start + 1,
         plan_version=3, user_id='zero-revoked')
db.execute("UPDATE users SET status='disabled' WHERE id='zero-disabled'")
before_zero = db.execute("SELECT credit_start_at_ms,assigned_at_ms,expires_at_ms,plan_snapshot_json FROM user_subscription_bindings WHERE id='zero-new-binding'").fetchone()
assert before_zero[:3] == (zero_start, zero_start, zero_start + 10 * day)
assert json.loads(before_zero[3])['includedCreditUnits'] == 0
sync_allowance('zero-new', zero_now)
assert db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id='zero-new'").fetchone() == (0, 0)
assert db.execute("SELECT COUNT(*) FROM credit_grants WHERE subscription_binding_id='zero-new-binding'").fetchone() == (0,)
assert db.execute("SELECT COUNT(*) FROM subscription_allowance_activations WHERE binding_id='zero-new-binding'").fetchone() == (0,)

# Catalog changes supply only the missing allowance, preserving cadence and other rights.
db.execute("""UPDATE subscription_plans SET included_credit_units=200000,grant_interval_days=3,max_agents=99,duration_days=1,
 supports_group_chat=1,supports_multi_agent_linkage=1,supports_discover_square=1,supports_agent_time_evolution=1,
 allowed_models_json='[{"provider":"other","model":"other"}]',updated_at_ms=4 WHERE id='plan'""")
reject(lambda: db.execute("""UPDATE user_subscription_bindings SET
 plan_snapshot_json=json_set(plan_snapshot_json,'$.includedCreditUnits',200000,'$.grantIntervalDays',3,'$.maxAgents',99)
 WHERE id='zero-new-binding'"""))
reject(lambda: db.execute("""UPDATE user_subscription_bindings SET
 plan_snapshot_json=json_set(plan_snapshot_json,'$.includedCreditUnits',200000,'$.grantIntervalDays',3),credit_start_at_ms=credit_start_at_ms+1
 WHERE id='zero-new-binding'"""))
assert db.execute("SELECT COUNT(*) FROM subscription_allowance_activations WHERE binding_id='zero-new-binding'").fetchone() == (0,)
sync_allowance('zero-new', zero_now)
after_zero = db.execute("SELECT credit_start_at_ms,assigned_at_ms,expires_at_ms,plan_snapshot_json FROM user_subscription_bindings WHERE id='zero-new-binding'").fetchone()
expected_snapshot = json.loads(before_zero[3]) | {'includedCreditUnits': 200000}
assert after_zero[:3] == before_zero[:3], 'Activation must preserve the original anchor, assignment and expiry'
assert json.loads(after_zero[3]) == expected_snapshot, 'Only the previously unfunded allowance may change'
assert db.execute("SELECT units,period_start_at_ms,expires_at_ms FROM credit_grants WHERE subscription_binding_id='zero-new-binding'").fetchall() == [(200000, zero_start + 7 * day, zero_start + 8 * day)], 'Keep the original daily cadence and grant only the current period'
assert db.execute("SELECT source,before_snapshot_json,after_snapshot_json,catalog_updated_at_ms FROM subscription_allowance_activations WHERE binding_id='zero-new-binding'").fetchall() == [('system', before_zero[3], after_zero[3], 4)]
sync_allowance('zero-new', zero_now)
sync_allowance('zero-new', zero_now)
assert db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id='zero-new'").fetchone() == (200000, 0)
assert db.execute("SELECT COUNT(*) FROM credit_ledger WHERE user_id='zero-new' AND kind='grant'").fetchone() == (1,)

# Invalid assignments must not gain an allowance even when their catalog now has one.
for user_id in ['zero-expired', 'zero-revoked', 'zero-disabled']:
    binding_id = user_id + '-binding'
    before_invalid = db.execute("SELECT * FROM user_subscription_bindings WHERE id=?", (binding_id,)).fetchone()
    sync_allowance(user_id, zero_now)
    assert db.execute("SELECT * FROM user_subscription_bindings WHERE id=?", (binding_id,)).fetchone() == before_invalid
    assert db.execute("SELECT COUNT(*) FROM credit_grants WHERE subscription_binding_id=?", (binding_id,)).fetchone() == (0,)
    assert db.execute("SELECT COUNT(*) FROM subscription_allowance_activations WHERE binding_id=?", (binding_id,)).fetchone() == (0,)
    assert db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id=?", (user_id,)).fetchone() == (0, 0)

# Spending and subsequent catalog edits must not cause a second activation or restore spent credit.
db.execute("UPDATE credit_accounts SET max_operation_units=200000,price_version_ids_json='[\"price\"]' WHERE user_id='zero-new'")
db.execute('''INSERT INTO billing_operations(id,user_id,scene,provider,model,credential_source,mode,status,idempotency_key,request_hash,
 price_version_id,reserved_units,max_cost_micros,max_input_tokens,max_output_tokens,max_calls,budget_day,created_at_ms,updated_at_ms,reconcile_at_ms,subscription_binding_id)
 VALUES('zero-op','zero-new','single_chat','test','model','platform','enforce','reserved','zero-op','hash','price',200000,0,1,1,1,'day',?,?,?,'zero-new-binding')''',
 (zero_now, zero_now, zero_now + 10000))
db.execute("UPDATE billing_operations SET status='settled',charged_units=200000,delivered=1,updated_at_ms=? WHERE id='zero-op'", (zero_now,))
sync_allowance('zero-new', zero_now)
assert db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id='zero-new'").fetchone() == (0, 0), 'Fully consumed grants must not be issued again'
db.execute("UPDATE subscription_plans SET included_credit_units=500000,grant_interval_days=1,updated_at_ms=5 WHERE id='plan'")
sync_allowance('zero-new', zero_now, plan_id='unrelated-plan', actor_id='admin')
assert db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id='zero-new'").fetchone() == (0, 0)
sync_allowance('zero-new', zero_now, plan_id='plan', actor_id='admin', catalog_version=5)
sync_allowance('zero-new', zero_now)
assert db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id='zero-new'").fetchone() == (300000, 0), 'A fully consumed allowance receives only the increase'
assert db.execute("SELECT plan_snapshot_json FROM user_subscription_bindings WHERE id='zero-new-binding'").fetchone() == (after_zero[3],)
assert db.execute("SELECT COUNT(*) FROM credit_grants WHERE subscription_binding_id='zero-new-binding'").fetchone() == (1,)
assert db.execute("SELECT COUNT(*) FROM subscription_allowance_activations WHERE binding_id='zero-new-binding'").fetchone() == (1,)
reject(lambda: db.execute("UPDATE user_subscription_bindings SET credit_start_at_ms=NULL WHERE id='zero-new-binding'"))

# A pending response keeps its reservation while the available balance gains the difference.
db.execute('''INSERT INTO billing_operations(id,user_id,scene,provider,model,credential_source,mode,status,idempotency_key,request_hash,
 price_version_id,reserved_units,max_cost_micros,max_input_tokens,max_output_tokens,max_calls,budget_day,created_at_ms,updated_at_ms,reconcile_at_ms,subscription_binding_id)
 VALUES('zero-pending','zero-new','single_chat','test','model','platform','enforce','reserved','zero-pending','hash','price',50000,0,1,1,1,'day',?,?,?,'zero-new-binding')''',
 (zero_now, zero_now, zero_now + 10000))
db.execute("UPDATE subscription_plans SET included_credit_units=600000,grant_interval_days=3,updated_at_ms=6 WHERE id='plan'")
sync_allowance('zero-new', float(zero_now + 1), actor_id='admin', catalog_version=6)
grant_id = db.execute("SELECT id FROM credit_grants WHERE subscription_binding_id='zero-new-binding'").fetchone()[0]
assert db.execute("SELECT units,available_units,reserved_units,consumed_units,expires_at_ms FROM credit_grants WHERE id=?", (grant_id,)).fetchone() == (600000, 350000, 50000, 200000, zero_start + 8 * day)
assert db.execute("SELECT from_units,to_units,actor_user_id FROM subscription_allowance_adjustments WHERE grant_id=? ORDER BY to_units", (grant_id,)).fetchall() == [(200000, 500000, 'admin'), (500000, 600000, 'admin')]
assert db.execute("SELECT SUM(available_delta) FROM credit_ledger WHERE grant_id=? AND reason='套餐额度提升自动补差'", (grant_id,)).fetchone() == (400000,)
audit_id = db.execute("SELECT id FROM subscription_allowance_adjustments WHERE grant_id=? LIMIT 1", (grant_id,)).fetchone()[0]
reject(lambda: db.execute("UPDATE subscription_allowance_adjustments SET to_units=700000 WHERE id=?", (audit_id,)))
reject(lambda: db.execute("DELETE FROM subscription_allowance_adjustments WHERE id=?", (audit_id,)))
reject(lambda: db.execute("INSERT INTO subscription_allowance_adjustments VALUES('duplicate',?,500000,600000,6,'admin',?)", (grant_id, zero_now)))
db.execute("UPDATE subscription_plans SET included_credit_units=800000,updated_at_ms=7 WHERE id='plan'")
reject(lambda: db.execute("INSERT INTO subscription_allowance_adjustments VALUES('stale',?,500000,800000,7,'admin',?)", (grant_id, zero_now)))

# Lowering then raising below the already applied total must not produce more credit.
for units in [100000, 500000, 0]:
    db.execute("UPDATE subscription_plans SET included_credit_units=?,updated_at_ms=updated_at_ms+1 WHERE id='plan'", (units,))
    sync_allowance('zero-new', zero_now + 2)
    assert db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id='zero-new'").fetchone() == (350000, 50000)
assert db.execute("SELECT COUNT(*) FROM subscription_allowance_adjustments WHERE grant_id=?", (grant_id,)).fetchone() == (2,)

# The next period uses the new catalog amount, on the original daily cadence.
next_period = zero_start + 8 * day
sync_allowance('zero-new', next_period)
assert db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id='zero-new'").fetchone() == (0, 50000), 'A zero catalog grants no new period'
db.execute("UPDATE subscription_plans SET included_credit_units=100000,updated_at_ms=11 WHERE id='plan'")
sync_allowance('zero-new', next_period)
assert db.execute("SELECT units,period_start_at_ms,expires_at_ms FROM credit_grants WHERE subscription_binding_id='zero-new-binding' ORDER BY period_start_at_ms").fetchall() == [(600000, zero_start + 7 * day, next_period), (100000, next_period, next_period + day)]
db.execute("UPDATE billing_operations SET status='released',updated_at_ms=? WHERE id='zero-pending'", (next_period,))
assert db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id='zero-new'").fetchone() == (100000, 0), 'Old reservations must not be restored after their expiry'
db.execute("UPDATE subscription_plans SET included_credit_units=700000,updated_at_ms=12 WHERE id='plan'")
sync_allowance('zero-new', next_period + 1, actor_id='admin', catalog_version=11)
assert db.execute("SELECT units FROM credit_grants WHERE id=?", (grant_id,)).fetchone() == (600000,), 'Past periods must not be adjusted'
assert db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id='zero-new'").fetchone() == (700000, 0)
assert db.execute("SELECT actor_user_id,catalog_updated_at_ms FROM subscription_allowance_adjustments WHERE to_units=700000").fetchone() == (None, 12), 'A later catalog edit must not be attributed to an earlier administrator request'
assert db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id='zero-new'").fetchone() == db.execute("SELECT SUM(available_delta),SUM(reserved_delta) FROM credit_ledger WHERE user_id='zero-new'").fetchone()

# An expired funded subscription is history, even if its catalog is increased again.
sync_allowance('zero-new', zero_start + 10 * day)
db.execute("UPDATE subscription_plans SET included_credit_units=900000,updated_at_ms=13 WHERE id='plan'")
sync_allowance('zero-new', zero_start + 10 * day + 1)
assert db.execute("SELECT available_units,reserved_units FROM credit_accounts WHERE user_id='zero-new'").fetchone() == (0, 0)
assert db.execute("SELECT COUNT(*) FROM credit_grants WHERE subscription_binding_id='zero-new-binding'").fetchone() == (2,)

# Unknown allowance values are not zero; SQL NULL must not bypass the immutable guard.
for user_id, snapshot in [('zero-missing', '{}'), ('zero-null', '{"includedCreditUnits":null}')]:
    db.execute("INSERT INTO users VALUES(?,'active')", (user_id,))
    db.execute("""INSERT INTO user_subscription_bindings(id,user_id,subscription_plan_id,status,assigned_at_ms,
      assigned_by_user_id,plan_snapshot_json,credit_start_at_ms) VALUES(?,?,'plan','active',?,'admin',?,?)""",
      (user_id, user_id, zero_now, snapshot, zero_now))
    sync_allowance(user_id, zero_now)
    assert db.execute("SELECT plan_snapshot_json FROM user_subscription_bindings WHERE id=?", (user_id,)).fetchone() == (snapshot,)
    reject(lambda: db.execute("""UPDATE user_subscription_bindings SET
      plan_snapshot_json=json_set(plan_snapshot_json,'$.includedCreditUnits',500000,'$.grantIntervalDays',1) WHERE id=?""", (user_id,)))
print('Subscription ledger checks passed in an isolated in-memory database.')
