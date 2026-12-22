-- Chat, like image generation, charges the current server-selected price when
-- a request delivers a reply. Other services retain saved price/cap consent.
DROP TRIGGER billing_operation_reserve_check;
CREATE TRIGGER billing_operation_reserve_check BEFORE INSERT ON billing_operations BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id AND status='active') THEN RAISE(ABORT,'Account is not active') END;
 SELECT CASE WHEN NEW.parent_operation_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM billing_operations WHERE id=NEW.parent_operation_id AND user_id=NEW.user_id) THEN RAISE(ABORT,'Parent ownership mismatch') END;
 SELECT CASE WHEN NEW.mode='enforce' AND NEW.credential_source='platform' AND NEW.scene='internal' AND NOT EXISTS(
 SELECT 1 FROM billing_operations p WHERE p.id=NEW.parent_operation_id AND p.user_id=NEW.user_id AND p.mode='enforce' AND p.status='settled' AND p.delivered=1 AND p.charged_units>0 AND p.refunded_units=0
 AND NEW.max_cost_micros+COALESCE((SELECT SUM(COALESCE(u.cost_micros,u.reserved_cost_micros)) FROM model_usage_events u WHERE u.operation_id=p.id AND u.billable=0),0)
 +COALESCE((SELECT SUM(child.max_cost_micros) FROM billing_operations child WHERE child.parent_operation_id=p.id),0)<=p.internal_cost_budget_micros
 ) THEN RAISE(ABORT,'Parent internal cost allowance exhausted') END;
 SELECT CASE WHEN NEW.reserved_units>0 AND NOT EXISTS(SELECT 1 FROM credit_accounts WHERE user_id=NEW.user_id AND status='active') THEN RAISE(ABORT,'Credit account is frozen or unavailable') END;
 SELECT CASE WHEN NEW.reserved_units>0 AND NEW.scene NOT IN ('image','image_generation','single_chat','group_chat')
 AND NOT EXISTS(SELECT 1 FROM credit_accounts WHERE user_id=NEW.user_id AND max_operation_units>=NEW.reserved_units AND EXISTS(SELECT 1 FROM json_each(price_version_ids_json) WHERE value=NEW.price_version_id)) THEN RAISE(ABORT,'Spending authorization required') END;
 SELECT CASE WHEN NEW.reserved_units>COALESCE((SELECT SUM(available_units) FROM credit_grants WHERE user_id=NEW.user_id AND (expires_at_ms IS NULL OR expires_at_ms>NEW.created_at_ms)),0) THEN RAISE(ABORT,'Insufficient credits') END;
 SELECT CASE WHEN NEW.mode='enforce' AND NEW.credential_source='platform' AND (
 NEW.max_cost_micros>(SELECT max_operation_cost_micros FROM billing_settings WHERE id='global') OR
 NEW.max_cost_micros+(SELECT reserved_micros+spent_micros FROM billing_cost_budgets WHERE bucket='global')>(SELECT total_cost_budget_micros FROM billing_settings WHERE id='global') OR
 NEW.max_cost_micros+(SELECT reserved_micros+spent_micros FROM billing_cost_budgets WHERE bucket=NEW.budget_day)>(SELECT daily_cost_budget_micros FROM billing_settings WHERE id='global')
 ) THEN RAISE(ABORT,'Platform cost budget exceeded') END;
END;
