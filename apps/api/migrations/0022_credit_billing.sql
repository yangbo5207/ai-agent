-- Integer milli-points and CNY micro-units. Shadow mode never debits a wallet.
CREATE TABLE billing_settings (
 id TEXT PRIMARY KEY CHECK(id='global'), mode TEXT NOT NULL DEFAULT 'shadow' CHECK(mode IN ('shadow','enforce')),
 max_operation_cost_micros INTEGER NOT NULL DEFAULT 0 CHECK(max_operation_cost_micros>=0),
 daily_cost_budget_micros INTEGER NOT NULL DEFAULT 0 CHECK(daily_cost_budget_micros>=0),
 total_cost_budget_micros INTEGER NOT NULL DEFAULT 0 CHECK(total_cost_budget_micros>=0),
 minimum_margin_bps INTEGER NOT NULL DEFAULT 6000, fee_bps INTEGER NOT NULL DEFAULT 500, updated_at_ms INTEGER NOT NULL DEFAULT 0
);
INSERT INTO billing_settings(id) VALUES('global');
CREATE TABLE billing_settings_audit(id TEXT PRIMARY KEY, actor_user_id TEXT NOT NULL REFERENCES users(id), payload_json TEXT NOT NULL, reason TEXT NOT NULL, created_at_ms INTEGER NOT NULL);
CREATE TRIGGER billing_settings_audit_no_update BEFORE UPDATE ON billing_settings_audit BEGIN SELECT RAISE(ABORT,'Settings audit is immutable'); END;
CREATE TRIGGER billing_settings_audit_no_delete BEFORE DELETE ON billing_settings_audit BEGIN SELECT RAISE(ABORT,'Settings audit is immutable'); END;
CREATE TABLE credit_accounts (
 user_id TEXT PRIMARY KEY REFERENCES users(id), available_units INTEGER NOT NULL DEFAULT 0 CHECK(available_units>=0 AND available_units<=9007199254740991),
 reserved_units INTEGER NOT NULL DEFAULT 0 CHECK(reserved_units>=0 AND reserved_units<=9007199254740991), status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','frozen')),
 max_operation_units INTEGER NOT NULL DEFAULT 0 CHECK(max_operation_units>=0), price_version_ids_json TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE billing_price_versions (
 id TEXT PRIMARY KEY, provider TEXT NOT NULL, model TEXT NOT NULL, scene TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('draft','published')),
 confirmed INTEGER NOT NULL, effective_at_ms INTEGER NOT NULL, payload_json TEXT NOT NULL, created_by_user_id TEXT REFERENCES users(id), created_at_ms INTEGER NOT NULL
);
CREATE INDEX idx_billing_price_lookup ON billing_price_versions(provider,model,scene,status,effective_at_ms DESC,id DESC);
CREATE TRIGGER billing_price_no_update BEFORE UPDATE ON billing_price_versions BEGIN SELECT RAISE(ABORT,'Price versions are immutable'); END;
CREATE TRIGGER billing_price_no_delete BEFORE DELETE ON billing_price_versions BEGIN SELECT RAISE(ABORT,'Price versions are immutable'); END;
-- Reference templates only: publishing requires an administrator to confirm procurement,
-- context tiers, endpoint/model mapping, tax and FX. These rows never authorize billing.
INSERT INTO billing_price_versions(id,provider,model,scene,status,confirmed,effective_at_ms,payload_json,created_at_ms)
SELECT 'template-'||provider||'-'||model,provider,model,'single_chat','draft',0,0,
 json_object('provider',provider,'model',model,'scene','single_chat','status','draft','currency',currency,
 'inputMicrosPerMillion',input_rate,'cacheReadMicrosPerMillion',read_rate,'cacheWriteMicrosPerMillion',write_rate,'outputMicrosPerMillion',output_rate,
 'imageCostMicros',NULL,'fxPpm',fx,'purchaseMultiplierPpm',1000000,'saleMultiplierPpm',3000000,'bufferPpm',1200000,'serviceFeeUnits',0,
 'maxInputTokens',16000,'maxOutputTokens',2048,'maxCalls',8,'confirmed',json('false'),'effectiveAtMs',0,
 'reason','2026-10-04 design reference only; confirm current procurement price, context tiers and model mapping before publishing.',
 'inputUnitsPerMillion',input_rate*fx/1000000*36/100,'cacheReadUnitsPerMillion',read_rate*fx/1000000*36/100,
 'cacheWriteUnitsPerMillion',write_rate*fx/1000000*36/100,'outputUnitsPerMillion',output_rate*fx/1000000*36/100,'imageUnits',NULL),0
FROM (
 SELECT 'deepseek' AS provider,'deepseek-flash' AS model,'CNY' AS currency,2000000 AS input_rate,40000 AS read_rate,2000000 AS write_rate,8000000 AS output_rate,1000000 AS fx
 UNION ALL SELECT 'deepseek','deepseek-v4-pro','CNY',9000000,300000,9000000,27000000,1000000
 UNION ALL SELECT 'kimi','kimi-k2.6','CNY',6500000,1100000,6500000,27000000,1000000
 UNION ALL SELECT 'openai','gpt-5.4-mini','USD',750000,75000,750000,4500000,7200000
 UNION ALL SELECT 'openai','gpt-6.1-sol','USD',2000000,100000,2500000,10000000,7200000
);
CREATE TABLE credit_grants (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES credit_accounts(user_id), kind TEXT NOT NULL CHECK(kind IN ('paid','promo')),
 units INTEGER NOT NULL CHECK(units>0 AND units<=100000000), available_units INTEGER NOT NULL DEFAULT 0 CHECK(available_units>=0),
 reserved_units INTEGER NOT NULL DEFAULT 0 CHECK(reserved_units>=0), consumed_units INTEGER NOT NULL DEFAULT 0 CHECK(consumed_units>=0),
 cash_amount_micros INTEGER NOT NULL CHECK(cash_amount_micros>=0 AND cash_amount_micros<=1000000000 AND cash_amount_micros%10000=0), expires_at_ms INTEGER,
 idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL, reason TEXT NOT NULL, actor_user_id TEXT NOT NULL REFERENCES users(id), created_at_ms INTEGER NOT NULL,
 UNIQUE(user_id,idempotency_key), CHECK(kind!='promo' OR cash_amount_micros=0), CHECK(kind!='paid' OR (cash_amount_micros>=units*10 AND expires_at_ms IS NULL)),
 CHECK(available_units+reserved_units+consumed_units<=units)
);
CREATE INDEX idx_credit_grants_user ON credit_grants(user_id,expires_at_ms,id);
CREATE TABLE billing_cost_budgets(bucket TEXT PRIMARY KEY,reserved_micros INTEGER NOT NULL DEFAULT 0 CHECK(reserved_micros>=0),spent_micros INTEGER NOT NULL DEFAULT 0 CHECK(spent_micros>=0));
INSERT INTO billing_cost_budgets(bucket) VALUES('global');
CREATE TABLE billing_operations (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES credit_accounts(user_id), scene TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL,
 credential_source TEXT NOT NULL CHECK(credential_source IN ('platform','byok')), mode TEXT NOT NULL CHECK(mode IN ('shadow','enforce')),
 status TEXT NOT NULL CHECK(status IN ('reserved','running','reconciling','settled','released')), idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL,
 price_version_id TEXT REFERENCES billing_price_versions(id), parent_operation_id TEXT REFERENCES billing_operations(id),
 reserved_units INTEGER NOT NULL CHECK(reserved_units>=0), charged_units INTEGER NOT NULL DEFAULT 0 CHECK(charged_units>=0 AND charged_units<=reserved_units),
 refunded_units INTEGER NOT NULL DEFAULT 0 CHECK(refunded_units>=0 AND refunded_units<=charged_units),
 max_cost_micros INTEGER NOT NULL CHECK(max_cost_micros>=0), known_cost_micros INTEGER NOT NULL DEFAULT 0 CHECK(known_cost_micros>=0), internal_cost_budget_micros INTEGER NOT NULL DEFAULT 0 CHECK(internal_cost_budget_micros>=0),
 max_input_tokens INTEGER NOT NULL,max_output_tokens INTEGER NOT NULL,max_calls INTEGER NOT NULL,
 result_reference TEXT, delivered INTEGER NOT NULL DEFAULT 0, cost_unknown INTEGER NOT NULL DEFAULT 0, usage_revision INTEGER NOT NULL DEFAULT 0,
 budget_day TEXT NOT NULL, created_at_ms INTEGER NOT NULL,updated_at_ms INTEGER NOT NULL,reconcile_at_ms INTEGER NOT NULL,
 UNIQUE(user_id,idempotency_key)
);
CREATE INDEX idx_billing_operation_user ON billing_operations(user_id,created_at_ms DESC,id DESC);
CREATE TABLE credit_ledger (
 id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES credit_accounts(user_id),grant_id TEXT NOT NULL REFERENCES credit_grants(id),
 operation_id TEXT REFERENCES billing_operations(id),kind TEXT NOT NULL CHECK(kind IN ('grant','reserve','settle','release','expire','refund')),
 available_delta INTEGER NOT NULL,reserved_delta INTEGER NOT NULL,revenue_micros INTEGER NOT NULL DEFAULT 0,
 reversal_of TEXT UNIQUE REFERENCES credit_ledger(id),
 reason TEXT NOT NULL,actor_user_id TEXT REFERENCES users(id),created_at_ms INTEGER NOT NULL, UNIQUE(operation_id,grant_id,kind)
);
CREATE INDEX idx_credit_ledger_user ON credit_ledger(user_id,created_at_ms DESC,id DESC);
CREATE TRIGGER credit_ledger_no_update BEFORE UPDATE ON credit_ledger BEGIN SELECT RAISE(ABORT,'Ledger is immutable'); END;
CREATE TRIGGER credit_ledger_no_delete BEFORE DELETE ON credit_ledger BEGIN SELECT RAISE(ABORT,'Ledger is immutable'); END;
CREATE TRIGGER credit_ledger_validate BEFORE INSERT ON credit_ledger BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM credit_grants WHERE id=NEW.grant_id AND user_id=NEW.user_id) THEN RAISE(ABORT,'Grant ownership mismatch') END;
 SELECT CASE WHEN NEW.operation_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM billing_operations WHERE id=NEW.operation_id AND user_id=NEW.user_id) THEN RAISE(ABORT,'Operation ownership mismatch') END;
 SELECT CASE WHEN NOT (
  (NEW.kind='grant' AND NEW.available_delta>0 AND NEW.reserved_delta=0 AND NEW.operation_id IS NULL) OR
  (NEW.kind='reserve' AND NEW.available_delta<0 AND NEW.reserved_delta=-NEW.available_delta AND NEW.operation_id IS NOT NULL) OR
  (NEW.kind='settle' AND NEW.available_delta=0 AND NEW.reserved_delta<0 AND NEW.operation_id IS NOT NULL) OR
  (NEW.kind='release' AND NEW.reserved_delta<0 AND NEW.available_delta IN (0,-NEW.reserved_delta) AND NEW.operation_id IS NOT NULL) OR
  (NEW.kind='refund' AND NEW.available_delta>=0 AND NEW.reserved_delta=0 AND NEW.operation_id IS NOT NULL AND NEW.revenue_micros<=0 AND NEW.reversal_of IS NOT NULL) OR
  (NEW.kind='expire' AND NEW.available_delta<0 AND NEW.reserved_delta=0 AND NEW.operation_id IS NULL)
 ) THEN RAISE(ABORT,'Invalid ledger movement') END;
 SELECT CASE WHEN NEW.kind!='refund' AND (NEW.reversal_of IS NOT NULL OR NEW.revenue_micros<0) THEN RAISE(ABORT,'Invalid ledger reversal') END;
 SELECT CASE WHEN NEW.kind='refund' AND NOT EXISTS(
  SELECT 1 FROM credit_ledger l JOIN credit_grants g ON g.id=l.grant_id
  WHERE l.id=NEW.reversal_of AND l.kind='settle' AND l.operation_id=NEW.operation_id AND l.user_id=NEW.user_id AND l.grant_id=NEW.grant_id
  AND NEW.available_delta=CASE WHEN g.expires_at_ms IS NULL OR g.expires_at_ms>NEW.created_at_ms THEN -l.reserved_delta ELSE 0 END
 ) THEN RAISE(ABORT,'Refund must reverse the original settlement') END;
END;
CREATE TRIGGER credit_ledger_apply AFTER INSERT ON credit_ledger BEGIN
 UPDATE credit_grants SET available_units=available_units+NEW.available_delta,reserved_units=reserved_units+NEW.reserved_delta,
 consumed_units=consumed_units+CASE WHEN NEW.kind='settle' THEN -NEW.reserved_delta WHEN NEW.kind='refund' THEN (SELECT reserved_delta FROM credit_ledger WHERE id=NEW.reversal_of) ELSE 0 END WHERE id=NEW.grant_id;
 UPDATE credit_accounts SET available_units=available_units+NEW.available_delta,reserved_units=reserved_units+NEW.reserved_delta WHERE user_id=NEW.user_id;
END;
CREATE TRIGGER billing_operation_reserve_check BEFORE INSERT ON billing_operations BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id AND status='active') THEN RAISE(ABORT,'Account is not active') END;
 SELECT CASE WHEN NEW.parent_operation_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM billing_operations WHERE id=NEW.parent_operation_id AND user_id=NEW.user_id) THEN RAISE(ABORT,'Parent ownership mismatch') END;
 SELECT CASE WHEN NEW.mode='enforce' AND NEW.credential_source='platform' AND NEW.scene='internal' AND NOT EXISTS(
 SELECT 1 FROM billing_operations p WHERE p.id=NEW.parent_operation_id AND p.user_id=NEW.user_id AND p.mode='enforce' AND p.status='settled' AND p.delivered=1 AND p.charged_units>0 AND p.refunded_units=0
 AND NEW.max_cost_micros+COALESCE((SELECT SUM(COALESCE(u.cost_micros,u.reserved_cost_micros)) FROM model_usage_events u WHERE u.operation_id=p.id AND u.billable=0),0)
 +COALESCE((SELECT SUM(child.max_cost_micros) FROM billing_operations child WHERE child.parent_operation_id=p.id),0)<=p.internal_cost_budget_micros
 ) THEN RAISE(ABORT,'Parent internal cost allowance exhausted') END;
 SELECT CASE WHEN NEW.reserved_units>0 AND NOT EXISTS(SELECT 1 FROM credit_accounts WHERE user_id=NEW.user_id AND status='active' AND max_operation_units>=NEW.reserved_units AND EXISTS(SELECT 1 FROM json_each(price_version_ids_json) WHERE value=NEW.price_version_id)) THEN RAISE(ABORT,'Spending authorization required') END;
 SELECT CASE WHEN NEW.reserved_units>COALESCE((SELECT SUM(available_units) FROM credit_grants WHERE user_id=NEW.user_id AND (expires_at_ms IS NULL OR expires_at_ms>NEW.created_at_ms)),0) THEN RAISE(ABORT,'Insufficient credits') END;
 SELECT CASE WHEN NEW.mode='enforce' AND NEW.credential_source='platform' AND (
 NEW.max_cost_micros>(SELECT max_operation_cost_micros FROM billing_settings WHERE id='global') OR
 NEW.max_cost_micros+(SELECT reserved_micros+spent_micros FROM billing_cost_budgets WHERE bucket='global')>(SELECT total_cost_budget_micros FROM billing_settings WHERE id='global') OR
 NEW.max_cost_micros+(SELECT reserved_micros+spent_micros FROM billing_cost_budgets WHERE bucket=NEW.budget_day)>(SELECT daily_cost_budget_micros FROM billing_settings WHERE id='global')
 ) THEN RAISE(ABORT,'Platform cost budget exceeded') END;
END;
CREATE TRIGGER billing_operation_reserve AFTER INSERT ON billing_operations BEGIN
 UPDATE billing_cost_budgets SET reserved_micros=reserved_micros+NEW.max_cost_micros WHERE bucket IN ('global',NEW.budget_day) AND NEW.mode='enforce' AND NEW.credential_source='platform';
 INSERT INTO credit_ledger(id,user_id,grant_id,operation_id,kind,available_delta,reserved_delta,revenue_micros,reason,created_at_ms)
 SELECT lower(hex(randomblob(16))),NEW.user_id,id,NEW.id,'reserve',-allocation,allocation,0,'Operation authorized',NEW.created_at_ms FROM (
 SELECT id,MIN(available_units,MAX(0,NEW.reserved_units-COALESCE(SUM(available_units) OVER (ORDER BY COALESCE(expires_at_ms,9223372036854775807),CASE kind WHEN 'promo' THEN 0 ELSE 1 END,id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0))) AS allocation
 FROM credit_grants WHERE user_id=NEW.user_id AND available_units>0 AND (expires_at_ms IS NULL OR expires_at_ms>NEW.created_at_ms)
 ) WHERE allocation>0;
END;
CREATE TABLE model_usage_events (
 call_id TEXT PRIMARY KEY,operation_id TEXT NOT NULL REFERENCES billing_operations(id),user_id TEXT NOT NULL REFERENCES users(id),
 phase TEXT NOT NULL,provider TEXT NOT NULL,model TEXT NOT NULL,reported_model TEXT,credential_source TEXT NOT NULL,attempt_no INTEGER NOT NULL DEFAULT 1,
 status TEXT NOT NULL CHECK(status IN ('pending','completed','unknown')),usage_source TEXT NOT NULL CHECK(usage_source IN ('provider','estimated','unknown')),
 input_tokens INTEGER,cache_read_tokens INTEGER,cache_write_tokens INTEGER,output_tokens INTEGER,reasoning_tokens INTEGER,image_count INTEGER,
 cost_micros INTEGER,charge_units INTEGER,reserved_cost_micros INTEGER NOT NULL,duration_ms INTEGER NOT NULL DEFAULT 0,
 success INTEGER NOT NULL DEFAULT 0,delivered INTEGER NOT NULL DEFAULT 0,billable INTEGER NOT NULL,provider_request_id TEXT,created_at_ms INTEGER NOT NULL
);
CREATE INDEX idx_usage_user ON model_usage_events(user_id,created_at_ms DESC,call_id DESC);
CREATE INDEX idx_usage_operation ON model_usage_events(operation_id);
CREATE TRIGGER billing_usage_insert_revision AFTER INSERT ON model_usage_events BEGIN UPDATE billing_operations SET usage_revision=usage_revision+1 WHERE id=NEW.operation_id; END;
CREATE TRIGGER billing_usage_update_revision AFTER UPDATE ON model_usage_events BEGIN UPDATE billing_operations SET usage_revision=usage_revision+1 WHERE id=NEW.operation_id; END;
CREATE TABLE billing_credit_refunds (
 id TEXT PRIMARY KEY, operation_id TEXT NOT NULL UNIQUE REFERENCES billing_operations(id),
 idempotency_key TEXT NOT NULL UNIQUE, actor_user_id TEXT NOT NULL REFERENCES users(id),
 reason TEXT NOT NULL, created_at_ms INTEGER NOT NULL
);
CREATE TRIGGER billing_credit_refund_validate BEFORE INSERT ON billing_credit_refunds BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM billing_operations WHERE id=NEW.operation_id AND status='settled' AND charged_units>0 AND refunded_units=0)
 THEN RAISE(ABORT,'Only an unrefunded settled charge can be reversed') END;
END;
CREATE TRIGGER billing_credit_refund_apply AFTER INSERT ON billing_credit_refunds BEGIN
 INSERT INTO credit_ledger(id,user_id,grant_id,operation_id,kind,available_delta,reserved_delta,revenue_micros,reversal_of,reason,actor_user_id,created_at_ms)
 SELECT lower(hex(randomblob(16))),l.user_id,l.grant_id,NEW.operation_id,'refund',
 CASE WHEN g.expires_at_ms IS NULL OR g.expires_at_ms>NEW.created_at_ms THEN -l.reserved_delta ELSE 0 END,0,
 -((g.consumed_units*g.cash_amount_micros/g.units)-((g.consumed_units+l.reserved_delta)*g.cash_amount_micros/g.units)),
 l.id,NEW.reason,NEW.actor_user_id,NEW.created_at_ms
 FROM credit_ledger l JOIN credit_grants g ON g.id=l.grant_id WHERE l.operation_id=NEW.operation_id AND l.kind='settle';
 UPDATE billing_operations SET refunded_units=charged_units,updated_at_ms=NEW.created_at_ms WHERE id=NEW.operation_id;
END;
CREATE TRIGGER billing_credit_refund_no_update BEFORE UPDATE ON billing_credit_refunds BEGIN SELECT RAISE(ABORT,'Refund audit is immutable'); END;
CREATE TRIGGER billing_credit_refund_no_delete BEFORE DELETE ON billing_credit_refunds BEGIN SELECT RAISE(ABORT,'Refund audit is immutable'); END;
CREATE TRIGGER billing_call_check BEFORE INSERT ON model_usage_events BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id AND status='active') THEN RAISE(ABORT,'Account is not active') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM billing_operations WHERE id=NEW.operation_id AND user_id=NEW.user_id AND status IN ('reserved','running')) THEN RAISE(ABORT,'Operation no longer accepts calls') END;
 SELECT CASE WHEN (SELECT COUNT(*) FROM model_usage_events WHERE operation_id=NEW.operation_id)>=(SELECT max_calls FROM billing_operations WHERE id=NEW.operation_id) THEN RAISE(ABORT,'Call limit exceeded') END;
 SELECT CASE WHEN (SELECT mode FROM billing_operations WHERE id=NEW.operation_id)='enforce' AND NEW.reserved_cost_micros+COALESCE((SELECT SUM(CASE WHEN cost_micros IS NULL THEN reserved_cost_micros ELSE cost_micros END) FROM model_usage_events WHERE operation_id=NEW.operation_id),0)>(SELECT max_cost_micros FROM billing_operations WHERE id=NEW.operation_id) THEN RAISE(ABORT,'Operation cost budget exceeded') END;
 SELECT CASE WHEN NEW.billable=0 AND (SELECT mode FROM billing_operations WHERE id=NEW.operation_id)='enforce' AND NEW.reserved_cost_micros+COALESCE((SELECT SUM(COALESCE(cost_micros,reserved_cost_micros)) FROM model_usage_events WHERE operation_id=NEW.operation_id AND billable=0),0)>(SELECT internal_cost_budget_micros FROM billing_operations WHERE id=NEW.operation_id) THEN RAISE(ABORT,'Internal processing cost allowance exhausted') END;
END;
CREATE TABLE billing_reconciliations (
 id TEXT PRIMARY KEY,operation_id TEXT NOT NULL UNIQUE REFERENCES billing_operations(id),idempotency_key TEXT NOT NULL UNIQUE,
 actor_user_id TEXT NOT NULL REFERENCES users(id),reason TEXT NOT NULL,created_at_ms INTEGER NOT NULL
);
CREATE TRIGGER billing_reconciliation_no_update BEFORE UPDATE ON billing_reconciliations BEGIN SELECT RAISE(ABORT,'Reconciliation audit is immutable'); END;
CREATE TRIGGER billing_reconciliation_no_delete BEFORE DELETE ON billing_reconciliations BEGIN SELECT RAISE(ABORT,'Reconciliation audit is immutable'); END;
CREATE TRIGGER billing_operation_finalize_check BEFORE UPDATE OF status ON billing_operations WHEN NEW.status IN ('settled','released') AND OLD.status NOT IN ('settled','released') BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM model_usage_events WHERE operation_id=NEW.id AND (status='pending' OR cost_micros IS NULL)) AND NOT(NEW.status='released' AND NEW.charged_units=0 AND EXISTS(SELECT 1 FROM billing_reconciliations WHERE operation_id=NEW.id)) THEN RAISE(ABORT,'Uncertain usage must be reconciled first') END;
 SELECT CASE WHEN NEW.known_cost_micros!=COALESCE((SELECT SUM(cost_micros) FROM model_usage_events WHERE operation_id=NEW.id),0) THEN RAISE(ABORT,'Usage changed during settlement') END;
END;
CREATE TRIGGER billing_operation_finalize AFTER UPDATE OF status ON billing_operations WHEN NEW.status IN ('settled','released') AND OLD.status NOT IN ('settled','released') BEGIN
 INSERT INTO credit_ledger(id,user_id,grant_id,operation_id,kind,available_delta,reserved_delta,revenue_micros,reason,created_at_ms)
 SELECT lower(hex(randomblob(16))),NEW.user_id,id,NEW.id,'settle',0,-allocation,
 ((consumed_units+allocation)*cash_amount_micros/units)-(consumed_units*cash_amount_micros/units),'Delivered usage',NEW.updated_at_ms FROM (
 SELECT g.*,MIN(l.reserved_delta,MAX(0,NEW.charged_units-COALESCE(SUM(l.reserved_delta) OVER(ORDER BY COALESCE(g.expires_at_ms,9223372036854775807),CASE g.kind WHEN 'promo' THEN 0 ELSE 1 END,g.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0))) AS allocation
 FROM credit_ledger l JOIN credit_grants g ON g.id=l.grant_id WHERE l.operation_id=NEW.id AND l.kind='reserve'
 ) WHERE allocation>0;
 INSERT INTO credit_ledger(id,user_id,grant_id,operation_id,kind,available_delta,reserved_delta,revenue_micros,reason,created_at_ms)
 SELECT lower(hex(randomblob(16))),NEW.user_id,g.id,NEW.id,'release',CASE WHEN g.expires_at_ms IS NULL OR g.expires_at_ms>NEW.updated_at_ms THEN l.reserved_delta+COALESCE(s.reserved_delta,0) ELSE 0 END,
 -(l.reserved_delta+COALESCE(s.reserved_delta,0)),0,'Unused authorization released',NEW.updated_at_ms
 FROM credit_ledger l JOIN credit_grants g ON g.id=l.grant_id LEFT JOIN credit_ledger s ON s.operation_id=l.operation_id AND s.grant_id=l.grant_id AND s.kind='settle'
 WHERE l.operation_id=NEW.id AND l.kind='reserve' AND l.reserved_delta+COALESCE(s.reserved_delta,0)>0;
 -- Unknown supplier exposure stays charged against the safety budget; it is never
 -- presented as known purchase cost in the usage/financial reports.
 UPDATE billing_cost_budgets SET reserved_micros=reserved_micros-NEW.max_cost_micros,spent_micros=spent_micros+CASE WHEN NEW.cost_unknown=1 THEN MAX(NEW.max_cost_micros,NEW.known_cost_micros) ELSE NEW.known_cost_micros END
 WHERE bucket IN ('global',NEW.budget_day) AND NEW.mode='enforce' AND NEW.credential_source='platform';
END;
