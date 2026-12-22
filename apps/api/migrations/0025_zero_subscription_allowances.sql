-- Zero-allowance assignments already have a credit anchor, but have never received
-- credits. Allow their first activation too; preserve dates, other rights and audit.
DROP TRIGGER subscription_snapshot_immutable;
CREATE TRIGGER subscription_snapshot_immutable
BEFORE UPDATE OF id,user_id,subscription_plan_id,plan_snapshot_json,assigned_at_ms,assigned_by_user_id,expires_at_ms,credit_start_at_ms ON user_subscription_bindings
BEGIN
 SELECT CASE WHEN NOT (
  (OLD.credit_start_at_ms IS NULL OR json_extract(OLD.plan_snapshot_json,'$.includedCreditUnits') IS 0)
  AND OLD.status='active'
  AND EXISTS(SELECT 1 FROM users WHERE id=OLD.user_id AND status='active')
  AND (OLD.expires_at_ms IS NULL OR OLD.expires_at_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER))
  AND NEW.id IS OLD.id AND NEW.user_id IS OLD.user_id AND NEW.subscription_plan_id IS OLD.subscription_plan_id
  AND NEW.status IS OLD.status AND NEW.revoked_at_ms IS OLD.revoked_at_ms
  AND NEW.assigned_at_ms IS OLD.assigned_at_ms AND NEW.assigned_by_user_id IS OLD.assigned_by_user_id
  AND NEW.expires_at_ms IS OLD.expires_at_ms AND NEW.credit_start_at_ms IS COALESCE(OLD.credit_start_at_ms,OLD.assigned_at_ms)
  AND NOT EXISTS(SELECT 1 FROM credit_grants WHERE subscription_binding_id=OLD.id AND source='subscription')
  AND EXISTS(SELECT 1 FROM subscription_plans p WHERE p.id=OLD.subscription_plan_id AND p.included_credit_units>0
    AND NEW.plan_snapshot_json IS json_set(OLD.plan_snapshot_json,
      '$.includedCreditUnits',p.included_credit_units,'$.grantIntervalDays',p.grant_interval_days))
 ) THEN RAISE(ABORT,'Subscription snapshots are immutable except for one unfunded allowance activation') END;
END;

-- A zero-allowance activation keeps its existing anchor, so audit snapshot changes too.
DROP TRIGGER subscription_allowance_activation_audit;
CREATE TRIGGER subscription_allowance_activation_audit AFTER UPDATE OF plan_snapshot_json,credit_start_at_ms ON user_subscription_bindings
WHEN (OLD.credit_start_at_ms IS NULL OR json_extract(OLD.plan_snapshot_json,'$.includedCreditUnits') IS 0)
 AND NEW.credit_start_at_ms IS NOT NULL AND json_extract(NEW.plan_snapshot_json,'$.includedCreditUnits')>0 BEGIN
 INSERT INTO subscription_allowance_activations(binding_id,before_snapshot_json,after_snapshot_json,catalog_updated_at_ms,activated_at_ms)
 SELECT NEW.id,OLD.plan_snapshot_json,NEW.plan_snapshot_json,p.updated_at_ms,CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
 FROM subscription_plans p WHERE p.id=NEW.subscription_plan_id;
END;
