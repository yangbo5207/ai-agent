-- Increase the existing current-period grant, never renew a subscription or reset
-- its wallet. The immutable adjustment and its ledger movement commit together.
CREATE TABLE subscription_allowance_adjustments (
 id TEXT PRIMARY KEY,
 grant_id TEXT NOT NULL REFERENCES credit_grants(id),
 from_units INTEGER NOT NULL CHECK(from_units>0),
 to_units INTEGER NOT NULL CHECK(to_units>from_units AND to_units<=100000000),
 catalog_updated_at_ms INTEGER NOT NULL,
 actor_user_id TEXT REFERENCES users(id),
 created_at_ms INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_subscription_allowance_adjustment ON subscription_allowance_adjustments(grant_id,to_units);
CREATE TRIGGER subscription_allowance_adjustment_validate BEFORE INSERT ON subscription_allowance_adjustments BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM credit_grants g
  JOIN user_subscription_bindings b ON b.id=g.subscription_binding_id AND b.user_id=g.user_id
  JOIN subscription_plans p ON p.id=b.subscription_plan_id
  JOIN users u ON u.id=b.user_id
  WHERE g.id=NEW.grant_id AND g.source='subscription' AND g.kind='promo' AND g.cash_amount_micros=0
   AND g.units=NEW.from_units AND p.included_credit_units=NEW.to_units AND p.updated_at_ms=NEW.catalog_updated_at_ms
   AND b.status='active' AND u.status='active' AND b.credit_start_at_ms<=NEW.created_at_ms
   AND (b.expires_at_ms IS NULL OR b.expires_at_ms>NEW.created_at_ms)
   AND (g.expires_at_ms IS NULL OR g.expires_at_ms>NEW.created_at_ms)
   AND b.id=(SELECT id FROM user_subscription_bindings WHERE user_id=b.user_id ORDER BY assigned_at_ms DESC,id DESC LIMIT 1)
   AND g.period_start_at_ms=b.credit_start_at_ms+CASE WHEN json_extract(b.plan_snapshot_json,'$.grantIntervalDays') IS NULL THEN 0
    ELSE CAST((NEW.created_at_ms-b.credit_start_at_ms)/(json_extract(b.plan_snapshot_json,'$.grantIntervalDays')*86400000) AS INTEGER)
      *json_extract(b.plan_snapshot_json,'$.grantIntervalDays')*86400000 END
 ) THEN RAISE(ABORT,'Invalid current subscription allowance adjustment') END;
END;
CREATE TRIGGER subscription_allowance_adjustment_apply AFTER INSERT ON subscription_allowance_adjustments BEGIN
 UPDATE credit_grants SET units=NEW.to_units WHERE id=NEW.grant_id;
 INSERT INTO credit_ledger(id,user_id,grant_id,kind,available_delta,reserved_delta,revenue_micros,reason,actor_user_id,created_at_ms)
 SELECT 'subscription-adjustment:'||NEW.id,user_id,id,'grant',NEW.to_units-NEW.from_units,0,0,
  '套餐额度提升自动补差',NEW.actor_user_id,NEW.created_at_ms FROM credit_grants WHERE id=NEW.grant_id;
END;
CREATE TRIGGER subscription_allowance_adjustment_no_update BEFORE UPDATE ON subscription_allowance_adjustments
BEGIN SELECT RAISE(ABORT,'Subscription allowance adjustment audit is immutable'); END;
CREATE TRIGGER subscription_allowance_adjustment_no_delete BEFORE DELETE ON subscription_allowance_adjustments
BEGIN SELECT RAISE(ABORT,'Subscription allowance adjustment audit is immutable'); END;

-- Newly reached periods use the current catalog allowance while keeping the
-- original cycle, anchor, expiry and all other rights from the authorization.
DROP TRIGGER subscription_credit_grant;
CREATE TRIGGER subscription_credit_grant AFTER INSERT ON credit_grants WHEN NEW.source='subscription' BEGIN
 SELECT CASE WHEN NEW.kind!='promo' OR NEW.cash_amount_micros!=0 OR NOT EXISTS(
  SELECT 1 FROM user_subscription_bindings b JOIN subscription_plans p ON p.id=b.subscription_plan_id
  JOIN users u ON u.id=b.user_id
  WHERE b.id=NEW.subscription_binding_id AND b.user_id=NEW.user_id AND b.status='active' AND u.status='active'
   AND b.credit_start_at_ms<=NEW.created_at_ms AND (b.expires_at_ms IS NULL OR b.expires_at_ms>NEW.created_at_ms)
   AND json_type(b.plan_snapshot_json,'$.includedCreditUnits')='integer' AND p.included_credit_units=NEW.units
   AND b.id=(SELECT id FROM user_subscription_bindings WHERE user_id=b.user_id ORDER BY assigned_at_ms DESC,id DESC LIMIT 1)
   AND NEW.period_start_at_ms=b.credit_start_at_ms+CASE WHEN json_extract(b.plan_snapshot_json,'$.grantIntervalDays') IS NULL THEN 0
    ELSE CAST((NEW.created_at_ms-b.credit_start_at_ms)/(json_extract(b.plan_snapshot_json,'$.grantIntervalDays')*86400000) AS INTEGER)
      *json_extract(b.plan_snapshot_json,'$.grantIntervalDays')*86400000 END
   AND NEW.expires_at_ms IS CASE WHEN json_extract(b.plan_snapshot_json,'$.grantIntervalDays') IS NULL THEN b.expires_at_ms
    ELSE MIN(COALESCE(b.expires_at_ms,9223372036854775807),NEW.period_start_at_ms+json_extract(b.plan_snapshot_json,'$.grantIntervalDays')*86400000) END
 ) THEN RAISE(ABORT,'Invalid subscription credit grant') END;
 INSERT INTO credit_ledger(id,user_id,grant_id,kind,available_delta,reserved_delta,revenue_micros,reason,actor_user_id,created_at_ms)
 VALUES('grant:'||NEW.id,NEW.user_id,NEW.id,'grant',NEW.units,0,0,NEW.reason,NEW.actor_user_id,NEW.created_at_ms);
END;

-- First activation of an unfunded legacy/zero allowance must also preserve its
-- original cadence. Ordinary funded authorization snapshots remain immutable.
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
    AND NEW.plan_snapshot_json IS json_set(OLD.plan_snapshot_json,'$.includedCreditUnits',p.included_credit_units))
 ) THEN RAISE(ABORT,'Subscription snapshots are immutable except for one unfunded allowance activation') END;
END;
