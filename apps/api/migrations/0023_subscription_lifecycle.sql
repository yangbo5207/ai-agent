-- Plan allowances are promotional credits, never cash or a payment receipt.
ALTER TABLE subscription_plans ADD COLUMN included_credit_units INTEGER NOT NULL DEFAULT 0 CHECK(included_credit_units BETWEEN 0 AND 100000000);
ALTER TABLE subscription_plans ADD COLUMN duration_days INTEGER CHECK(duration_days BETWEEN 1 AND 36500);
ALTER TABLE subscription_plans ADD COLUMN grant_interval_days INTEGER CHECK(grant_interval_days BETWEEN 1 AND 36500);
ALTER TABLE subscription_plans ADD COLUMN allowed_models_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(allowed_models_json) AND json_type(allowed_models_json)='array');
ALTER TABLE user_subscription_bindings ADD COLUMN plan_snapshot_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE user_subscription_bindings ADD COLUMN expires_at_ms INTEGER;
ALTER TABLE user_subscription_bindings ADD COLUMN credit_start_at_ms INTEGER;
ALTER TABLE credit_grants ADD COLUMN source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','subscription'));
ALTER TABLE credit_grants ADD COLUMN subscription_binding_id TEXT REFERENCES user_subscription_bindings(id);
ALTER TABLE credit_grants ADD COLUMN period_start_at_ms INTEGER;
CREATE UNIQUE INDEX idx_subscription_grant_period ON credit_grants(subscription_binding_id,period_start_at_ms) WHERE source='subscription';
ALTER TABLE billing_operations ADD COLUMN subscription_binding_id TEXT REFERENCES user_subscription_bindings(id);
CREATE INDEX idx_billing_operation_subscription ON billing_operations(subscription_binding_id,created_at_ms);

CREATE VIEW subscription_plan_snapshots AS SELECT id AS plan_id,json_object(
 'id',id,'code',code,'name',name,'description',description,'price',price,'billingPeriod',billing_period,
 'maxAgents',max_agents,'supportsGroupChat',json(CASE supports_group_chat WHEN 1 THEN 'true' ELSE 'false' END),
 'supportsMultiAgentLinkage',json(CASE supports_multi_agent_linkage WHEN 1 THEN 'true' ELSE 'false' END),
 'supportsDiscoverSquare',json(CASE supports_discover_square WHEN 1 THEN 'true' ELSE 'false' END),
 'supportsAgentTimeEvolution',json(CASE supports_agent_time_evolution WHEN 1 THEN 'true' ELSE 'false' END),
 'includedCreditUnits',included_credit_units,'durationDays',duration_days,'grantIntervalDays',grant_interval_days,
 'allowedModels',json(allowed_models_json),'status','active') AS snapshot_json FROM subscription_plans;
-- Existing bindings preserve their current capabilities but never receive backdated credits.
UPDATE user_subscription_bindings SET plan_snapshot_json=(SELECT snapshot_json FROM subscription_plan_snapshots WHERE plan_id=subscription_plan_id);
CREATE TRIGGER subscription_snapshot_immutable BEFORE UPDATE OF user_id,subscription_plan_id,plan_snapshot_json,assigned_at_ms,assigned_by_user_id,expires_at_ms,credit_start_at_ms ON user_subscription_bindings
BEGIN SELECT RAISE(ABORT,'Subscription snapshots are immutable; renew explicitly'); END;

CREATE TABLE subscription_mutations (
 id TEXT PRIMARY KEY,idempotency_key TEXT NOT NULL,request_hash TEXT NOT NULL,
 actor_user_id TEXT NOT NULL REFERENCES users(id),actor_session_id TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES users(id),normalized_email TEXT,
 action TEXT NOT NULL CHECK(action IN ('assign','renew','revoke')),
 plan_id TEXT NOT NULL REFERENCES subscription_plans(id),expected_binding_id TEXT REFERENCES user_subscription_bindings(id),
 expected_binding_status TEXT CHECK(expected_binding_status IN ('active','expired','revoked')),
 expected_plan_updated_at_ms INTEGER,new_binding_id TEXT NOT NULL,changed INTEGER NOT NULL CHECK(changed IN (0,1)),
 reason TEXT NOT NULL,created_at_ms INTEGER NOT NULL,UNIQUE(actor_user_id,idempotency_key)
);
CREATE INDEX idx_subscription_mutations_user ON subscription_mutations(user_id,created_at_ms);
CREATE TRIGGER subscription_mutation_validate BEFORE INSERT ON subscription_mutations BEGIN
 SELECT CASE WHEN NOT EXISTS (
  SELECT 1 FROM auth_sessions s JOIN users u ON u.id=s.user_id JOIN applications a ON a.id=s.application_id
  WHERE s.id=NEW.actor_session_id AND s.user_id=NEW.actor_user_id AND s.revoked_at_ms IS NULL AND s.expires_at_ms>NEW.created_at_ms
  AND u.status='active' AND a.code='admin' AND a.status='active'
  AND EXISTS (SELECT 1 FROM user_role_bindings b JOIN roles r ON r.id=b.role_id WHERE b.user_id=s.user_id
   AND b.status='active' AND r.status='active' AND r.application_id=a.id AND r.code='admin_owner')
 ) THEN RAISE(ABORT,'Subscription administrator is no longer authorized') END;
 SELECT CASE WHEN NEW.action!='revoke' AND NOT EXISTS (
  SELECT 1 FROM users u WHERE u.id=NEW.user_id AND u.status='active'
  AND (NEW.normalized_email IS NULL OR EXISTS(SELECT 1 FROM user_emails e WHERE e.user_id=u.id AND lower(e.normalized_email)=NEW.normalized_email))
  AND EXISTS (SELECT 1 FROM user_role_bindings b JOIN roles r ON r.id=b.role_id JOIN applications a ON a.id=r.application_id
   WHERE b.user_id=u.id AND b.status='active' AND r.status='active' AND a.code='web' AND a.status='active')
 ) THEN RAISE(ABORT,'Subscription target is no longer eligible') END;
 SELECT CASE WHEN (SELECT id FROM user_subscription_bindings WHERE user_id=NEW.user_id ORDER BY assigned_at_ms DESC,id DESC LIMIT 1) IS NOT NEW.expected_binding_id
  THEN RAISE(ABORT,'Subscription changed; review again') END;
 SELECT CASE WHEN (SELECT CASE WHEN status='revoked' THEN 'revoked' WHEN expires_at_ms IS NOT NULL AND expires_at_ms<=NEW.created_at_ms THEN 'expired' ELSE 'active' END
  FROM user_subscription_bindings WHERE id=NEW.expected_binding_id) IS NOT NEW.expected_binding_status
  THEN RAISE(ABORT,'Subscription status changed; review again') END;
 SELECT CASE WHEN NEW.action IN ('renew','revoke') AND NOT EXISTS(SELECT 1 FROM user_subscription_bindings WHERE id=NEW.expected_binding_id AND user_id=NEW.user_id AND subscription_plan_id=NEW.plan_id)
  THEN RAISE(ABORT,'Subscription action requires the current binding') END;
 SELECT CASE WHEN NEW.action!='revoke' AND NOT EXISTS(SELECT 1 FROM subscription_plans WHERE id=NEW.plan_id AND status='active'
  AND (NEW.expected_plan_updated_at_ms IS NULL OR updated_at_ms=NEW.expected_plan_updated_at_ms)) THEN RAISE(ABORT,'Plan changed; review again') END;
 SELECT CASE WHEN NEW.changed=1 AND NEW.action!='revoke' AND EXISTS(SELECT 1 FROM user_subscription_bindings WHERE id=NEW.expected_binding_id AND assigned_at_ms>=NEW.created_at_ms)
  THEN RAISE(ABORT,'Subscription assignment time must advance') END;
 SELECT CASE WHEN NEW.changed != CASE
  WHEN NEW.action='renew' THEN 1
  WHEN NEW.action='revoke' THEN EXISTS(SELECT 1 FROM user_subscription_bindings WHERE id=NEW.expected_binding_id AND status='active')
  ELSE NOT EXISTS(SELECT 1 FROM user_subscription_bindings WHERE id=NEW.expected_binding_id AND subscription_plan_id=NEW.plan_id) END
  THEN RAISE(ABORT,'Invalid subscription mutation') END;
END;
CREATE TRIGGER subscription_mutation_apply AFTER INSERT ON subscription_mutations WHEN NEW.changed=1 BEGIN
 UPDATE user_subscription_bindings SET status='revoked',revoked_at_ms=NEW.created_at_ms WHERE user_id=NEW.user_id AND status='active';
 INSERT INTO user_subscription_bindings(id,user_id,subscription_plan_id,status,assigned_at_ms,assigned_by_user_id,plan_snapshot_json,expires_at_ms,credit_start_at_ms)
 SELECT NEW.new_binding_id,NEW.user_id,p.id,'active',NEW.created_at_ms,NEW.actor_user_id,v.snapshot_json,
  CASE WHEN p.duration_days IS NULL THEN NULL ELSE NEW.created_at_ms+p.duration_days*86400000 END,NEW.created_at_ms
 FROM subscription_plans p JOIN subscription_plan_snapshots v ON v.plan_id=p.id WHERE p.id=NEW.plan_id AND NEW.action!='revoke';
END;
CREATE TRIGGER subscription_mutation_no_update BEFORE UPDATE ON subscription_mutations BEGIN SELECT RAISE(ABORT,'Subscription audit is immutable'); END;
CREATE TRIGGER subscription_mutation_no_delete BEFORE DELETE ON subscription_mutations BEGIN SELECT RAISE(ABORT,'Subscription audit is immutable'); END;

CREATE TRIGGER subscription_credit_grant AFTER INSERT ON credit_grants WHEN NEW.source='subscription' BEGIN
 SELECT CASE WHEN NEW.kind!='promo' OR NEW.cash_amount_micros!=0 OR NEW.subscription_binding_id IS NULL OR NEW.period_start_at_ms IS NULL
  OR NOT EXISTS(SELECT 1 FROM user_subscription_bindings b WHERE b.id=NEW.subscription_binding_id AND b.user_id=NEW.user_id AND b.status='active'
    AND b.credit_start_at_ms IS NOT NULL AND (b.expires_at_ms IS NULL OR b.expires_at_ms>NEW.created_at_ms)
    AND json_extract(b.plan_snapshot_json,'$.includedCreditUnits')=NEW.units)
  THEN RAISE(ABORT,'Invalid subscription credit grant') END;
 INSERT INTO credit_ledger(id,user_id,grant_id,kind,available_delta,reserved_delta,revenue_micros,reason,actor_user_id,created_at_ms)
 VALUES('grant:'||NEW.id,NEW.user_id,NEW.id,'grant',NEW.units,0,0,NEW.reason,NEW.actor_user_id,NEW.created_at_ms);
END;
CREATE TRIGGER subscription_first_credit AFTER INSERT ON user_subscription_bindings WHEN NEW.credit_start_at_ms IS NOT NULL BEGIN
 INSERT OR IGNORE INTO credit_accounts(user_id) VALUES(NEW.user_id);
 INSERT INTO credit_grants(id,user_id,kind,units,cash_amount_micros,expires_at_ms,idempotency_key,request_hash,reason,actor_user_id,created_at_ms,source,subscription_binding_id,period_start_at_ms)
 SELECT 'subscription:'||NEW.id||':'||NEW.credit_start_at_ms,NEW.user_id,'promo',json_extract(NEW.plan_snapshot_json,'$.includedCreditUnits'),0,
  CASE WHEN json_extract(NEW.plan_snapshot_json,'$.grantIntervalDays') IS NULL THEN NEW.expires_at_ms
   ELSE MIN(COALESCE(NEW.expires_at_ms,9223372036854775807),NEW.credit_start_at_ms+json_extract(NEW.plan_snapshot_json,'$.grantIntervalDays')*86400000) END,
  'subscription:'||NEW.id||':'||NEW.credit_start_at_ms,NEW.plan_snapshot_json,'Subscription period allowance',NEW.assigned_by_user_id,NEW.assigned_at_ms,'subscription',NEW.id,NEW.credit_start_at_ms
 WHERE json_extract(NEW.plan_snapshot_json,'$.includedCreditUnits')>0;
END;
CREATE TRIGGER subscription_revoke_credits AFTER UPDATE OF status ON user_subscription_bindings WHEN OLD.status='active' AND NEW.status='revoked' BEGIN
 UPDATE credit_grants SET expires_at_ms=MIN(COALESCE(expires_at_ms,9223372036854775807),NEW.revoked_at_ms)
 WHERE subscription_binding_id=NEW.id AND source='subscription';
 INSERT INTO credit_ledger(id,user_id,grant_id,kind,available_delta,reserved_delta,revenue_micros,reason,actor_user_id,created_at_ms)
 SELECT lower(hex(randomblob(16))),user_id,id,'expire',-available_units,0,0,'Subscription replaced or revoked',
  (SELECT actor_user_id FROM subscription_mutations WHERE expected_binding_id=NEW.id AND changed=1 AND created_at_ms=NEW.revoked_at_ms ORDER BY id DESC LIMIT 1),NEW.revoked_at_ms
 FROM credit_grants WHERE subscription_binding_id=NEW.id AND source='subscription' AND available_units>0;
END;

-- Guards run in the INSERT transaction, closing concurrent create/count and expiry races.
CREATE TRIGGER subscription_companion_limit BEFORE INSERT ON user_agent_companions
WHEN NOT EXISTS(SELECT 1 FROM user_agent_companions WHERE id=NEW.id OR (user_id=NEW.user_id AND source_agent_id=NEW.source_agent_id AND NEW.source_agent_id IS NOT NULL)) BEGIN
 SELECT CASE WHEN (SELECT COUNT(*) FROM user_agent_companions WHERE user_id=NEW.user_id)>=COALESCE((
  SELECT json_extract(plan_snapshot_json,'$.maxAgents') FROM user_subscription_bindings WHERE user_id=NEW.user_id AND status='active'
  AND (expires_at_ms IS NULL OR expires_at_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) LIMIT 1),1)
  THEN RAISE(ABORT,'subscription_agent_limit') END;
 SELECT CASE WHEN NEW.source_agent_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM user_subscription_bindings WHERE user_id=NEW.user_id AND status='active'
  AND (expires_at_ms IS NULL OR expires_at_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) AND json_extract(plan_snapshot_json,'$.supportsDiscoverSquare')=1)
  THEN RAISE(ABORT,'subscription_discover_required') END;
END;
CREATE TRIGGER subscription_group_create BEFORE INSERT ON agent_group_chats BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM user_subscription_bindings WHERE user_id=NEW.user_id AND status='active'
  AND (expires_at_ms IS NULL OR expires_at_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) AND json_extract(plan_snapshot_json,'$.supportsGroupChat')=1)
  THEN RAISE(ABORT,'subscription_group_required') END;
END;
CREATE TRIGGER subscription_group_member_create BEFORE INSERT ON agent_group_chat_members BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM user_subscription_bindings WHERE user_id=NEW.user_id AND status='active'
  AND (expires_at_ms IS NULL OR expires_at_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) AND json_extract(plan_snapshot_json,'$.supportsGroupChat')=1)
  THEN RAISE(ABORT,'subscription_group_required') END;
END;

CREATE TRIGGER subscription_operation_entitlements BEFORE INSERT ON billing_operations WHEN NEW.scene!='internal' BEGIN
 SELECT CASE WHEN NEW.subscription_binding_id IS NOT (
  SELECT id FROM user_subscription_bindings WHERE user_id=NEW.user_id AND status='active'
   AND (expires_at_ms IS NULL OR expires_at_ms>NEW.created_at_ms) LIMIT 1
 ) THEN RAISE(ABORT,'subscription_changed_before_reservation') END;
 SELECT CASE WHEN NEW.scene='group_chat' AND NOT EXISTS(SELECT 1 FROM user_subscription_bindings
  WHERE id=NEW.subscription_binding_id AND json_extract(plan_snapshot_json,'$.supportsGroupChat')=1)
  THEN RAISE(ABORT,'subscription_group_required') END;
 SELECT CASE WHEN NEW.credential_source='platform' AND EXISTS(SELECT 1 FROM user_subscription_bindings b
  WHERE b.id=NEW.subscription_binding_id AND json_array_length(json_extract(b.plan_snapshot_json,'$.allowedModels'))>0
  AND NOT EXISTS(SELECT 1 FROM json_each(b.plan_snapshot_json,'$.allowedModels') m
   WHERE json_extract(m.value,'$.provider')=NEW.provider AND json_extract(m.value,'$.model')=NEW.model))
  THEN RAISE(ABORT,'subscription_model_required') END;
END;

CREATE TRIGGER subscription_public_companion_create BEFORE INSERT ON user_agent_companions WHEN NEW.visibility='public' AND NEW.status='published' BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM user_subscription_bindings WHERE user_id=NEW.user_id AND status='active'
  AND (expires_at_ms IS NULL OR expires_at_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) AND json_extract(plan_snapshot_json,'$.supportsDiscoverSquare')=1)
  THEN RAISE(ABORT,'subscription_discover_required') END;
END;
CREATE TRIGGER subscription_public_companion_update BEFORE UPDATE OF visibility,status ON user_agent_companions
WHEN NEW.visibility='public' AND NEW.status='published' AND (OLD.visibility IS NOT NEW.visibility OR OLD.status IS NOT NEW.status) BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM user_subscription_bindings WHERE user_id=NEW.user_id AND status='active'
  AND (expires_at_ms IS NULL OR expires_at_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) AND json_extract(plan_snapshot_json,'$.supportsDiscoverSquare')=1)
  THEN RAISE(ABORT,'subscription_discover_required') END;
END;
