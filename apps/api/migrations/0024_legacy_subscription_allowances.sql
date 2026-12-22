-- Legacy assignments predate allowance snapshots. Enable their allowance exactly once,
-- using the existing assignment anchor and expiry, without renewing their other rights.
DROP TRIGGER subscription_snapshot_immutable;
CREATE TRIGGER subscription_snapshot_immutable
BEFORE UPDATE OF id,user_id,subscription_plan_id,plan_snapshot_json,assigned_at_ms,assigned_by_user_id,expires_at_ms,credit_start_at_ms ON user_subscription_bindings
BEGIN
 SELECT CASE WHEN NOT (
  OLD.credit_start_at_ms IS NULL AND OLD.status='active'
  AND EXISTS(SELECT 1 FROM users WHERE id=OLD.user_id AND status='active')
  AND (OLD.expires_at_ms IS NULL OR OLD.expires_at_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER))
  AND NEW.id IS OLD.id AND NEW.user_id IS OLD.user_id AND NEW.subscription_plan_id IS OLD.subscription_plan_id
  AND NEW.status IS OLD.status AND NEW.revoked_at_ms IS OLD.revoked_at_ms
  AND NEW.assigned_at_ms IS OLD.assigned_at_ms AND NEW.assigned_by_user_id IS OLD.assigned_by_user_id
  AND NEW.expires_at_ms IS OLD.expires_at_ms AND NEW.credit_start_at_ms IS OLD.assigned_at_ms
  AND NOT EXISTS(SELECT 1 FROM credit_grants WHERE subscription_binding_id=OLD.id AND source='subscription')
  AND EXISTS(SELECT 1 FROM subscription_plans p WHERE p.id=OLD.subscription_plan_id AND p.included_credit_units>0
    AND NEW.plan_snapshot_json IS json_set(OLD.plan_snapshot_json,
      '$.includedCreditUnits',p.included_credit_units,'$.grantIntervalDays',p.grant_interval_days))
 ) THEN RAISE(ABORT,'Subscription snapshots are immutable except for one legacy allowance activation') END;
END;

CREATE TABLE subscription_allowance_activations (
 binding_id TEXT PRIMARY KEY REFERENCES user_subscription_bindings(id),
 source TEXT NOT NULL DEFAULT 'system' CHECK(source='system'),
 before_snapshot_json TEXT NOT NULL,after_snapshot_json TEXT NOT NULL,
 catalog_updated_at_ms INTEGER NOT NULL,activated_at_ms INTEGER NOT NULL
);
CREATE TRIGGER subscription_allowance_activation_audit AFTER UPDATE OF credit_start_at_ms ON user_subscription_bindings
WHEN OLD.credit_start_at_ms IS NULL AND NEW.credit_start_at_ms IS NOT NULL BEGIN
 INSERT INTO subscription_allowance_activations(binding_id,before_snapshot_json,after_snapshot_json,catalog_updated_at_ms,activated_at_ms)
 SELECT NEW.id,OLD.plan_snapshot_json,NEW.plan_snapshot_json,p.updated_at_ms,CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
 FROM subscription_plans p WHERE p.id=NEW.subscription_plan_id;
END;
CREATE TRIGGER subscription_allowance_activation_no_update BEFORE UPDATE ON subscription_allowance_activations
BEGIN SELECT RAISE(ABORT,'Automatic subscription allowance audit is immutable'); END;
CREATE TRIGGER subscription_allowance_activation_no_delete BEFORE DELETE ON subscription_allowance_activations
BEGIN SELECT RAISE(ABORT,'Automatic subscription allowance audit is immutable'); END;
