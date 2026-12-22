CREATE TABLE growth_config (
 id TEXT PRIMARY KEY CHECK(id='global'),payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
 updated_at_ms INTEGER NOT NULL,trial_enabled_at_ms INTEGER,updated_by_user_id TEXT REFERENCES users(id)
);
INSERT INTO growth_config(id,payload_json,updated_at_ms) VALUES('global',
 '{"landingTitle":"陪伴，从一句话开始","landingDescription":"认识一位伙伴，聊聊此刻的心情，也可以一起创作一张图片。具体额度与服务范围以当前套餐为准。","curatedCompanionIds":[],"scenarios":[{"id":"relax","title":"下班放松","description":"把今天的忙碌暂时放下，聊聊此刻的感受。","prompt":"今天有点累，陪我聊聊吧。先别急着给建议，听听我今天发生了什么。","agentId":null},{"id":"bedtime","title":"睡前陪伴","description":"用一个轻松的小故事结束今天。","prompt":"陪我度过睡前这段安静的时间吧。给我三个温柔的小故事主题，让我选一个。","agentId":null},{"id":"create","title":"共同创作","description":"一起构思一个属于你们的幻想世界。","prompt":"我们一起创造一个幻想世界吧。先问我喜欢怎样的风景，再一起设定主角与故事。","agentId":null}],"campaigns":[],"imageTemplates":[{"id":"story-scene","title":"故事场景","prompt":"为一个温柔的故事绘制场景：雨后森林中的小木屋，窗内透出暖光，门前有一条通往远方的小径。"},{"id":"travel-postcard","title":"旅行明信片","prompt":"创作一张海边小镇的旅行明信片：晴朗午后，蓝色海湾，开满花的小巷，柔和清新的色彩，不需要文字。"},{"id":"fantasy-world","title":"幻想世界","prompt":"描绘一个漂浮在云海上的幻想世界：空中花园、连接岛屿的步道、远处发光的山峰，宁静而富有想象力。"}],"trialEnabled":false,"trialPlanId":null,"trialMessageLimit":20,"trialImageLimit":1}',0);
CREATE TABLE growth_config_audit(id TEXT PRIMARY KEY,actor_user_id TEXT NOT NULL REFERENCES users(id),payload_json TEXT NOT NULL,created_at_ms INTEGER NOT NULL);
CREATE TRIGGER growth_config_audit_no_update BEFORE UPDATE ON growth_config_audit BEGIN SELECT RAISE(ABORT,'Growth config audit is immutable'); END;
CREATE TRIGGER growth_config_audit_no_delete BEFORE DELETE ON growth_config_audit BEGIN SELECT RAISE(ABORT,'Growth config audit is immutable'); END;

CREATE TABLE growth_trial_enrollments (
 user_id TEXT PRIMARY KEY REFERENCES users(id),binding_id TEXT NOT NULL UNIQUE,plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
 source TEXT NOT NULL DEFAULT 'system' CHECK(source='system'),config_updated_at_ms INTEGER NOT NULL,created_at_ms INTEGER NOT NULL,
 message_limit INTEGER NOT NULL CHECK(message_limit BETWEEN 0 AND 10000),image_limit INTEGER NOT NULL CHECK(image_limit BETWEEN 0 AND 100)
);
CREATE TRIGGER growth_trial_validate BEFORE INSERT ON growth_trial_enrollments BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM users u JOIN growth_config c ON c.id='global' JOIN subscription_plans p ON p.id=NEW.plan_id
  WHERE u.id=NEW.user_id AND u.status='active' AND u.created_at_ms>=c.trial_enabled_at_ms
  AND json_extract(c.payload_json,'$.trialEnabled')=1 AND json_extract(c.payload_json,'$.trialPlanId')=p.id
  AND c.updated_at_ms=NEW.config_updated_at_ms AND p.status='active' AND CAST(p.price AS REAL)=0 AND p.duration_days IS NOT NULL
  AND NEW.message_limit=COALESCE(json_extract(c.payload_json,'$.trialMessageLimit'),20) AND NEW.image_limit=COALESCE(json_extract(c.payload_json,'$.trialImageLimit'),1)
  AND EXISTS(SELECT 1 FROM user_role_bindings rb JOIN roles r ON r.id=rb.role_id JOIN applications a ON a.id=r.application_id
    WHERE rb.user_id=u.id AND rb.status='active' AND r.status='active' AND a.code='web' AND a.status='active')
  AND NOT EXISTS(SELECT 1 FROM user_subscription_bindings WHERE user_id=u.id)) THEN RAISE(ABORT,'Trial eligibility changed') END;
END;
CREATE TRIGGER growth_trial_apply AFTER INSERT ON growth_trial_enrollments BEGIN
 INSERT INTO user_subscription_bindings(id,user_id,subscription_plan_id,status,assigned_at_ms,assigned_by_user_id,plan_snapshot_json,expires_at_ms,credit_start_at_ms)
 SELECT NEW.binding_id,NEW.user_id,p.id,'active',NEW.created_at_ms,NEW.user_id,v.snapshot_json,
  NEW.created_at_ms+p.duration_days*86400000,NEW.created_at_ms
 FROM subscription_plans p JOIN subscription_plan_snapshots v ON v.plan_id=p.id WHERE p.id=NEW.plan_id;
END;
CREATE TRIGGER growth_trial_no_update BEFORE UPDATE ON growth_trial_enrollments BEGIN SELECT RAISE(ABORT,'Trial enrollment is immutable'); END;
CREATE TRIGGER growth_trial_no_delete BEFORE DELETE ON growth_trial_enrollments BEGIN SELECT RAISE(ABORT,'Trial enrollment is immutable'); END;
CREATE TRIGGER growth_trial_operation_limit BEFORE INSERT ON billing_operations WHEN NEW.credential_source='platform' BEGIN
 SELECT CASE WHEN NEW.scene IN ('single_chat','group_chat') AND EXISTS(SELECT 1 FROM growth_trial_enrollments t WHERE t.binding_id=NEW.subscription_binding_id
  AND (SELECT COUNT(*) FROM billing_operations o WHERE o.subscription_binding_id=t.binding_id AND o.credential_source='platform' AND o.scene IN ('single_chat','group_chat')
   AND (o.status IN ('reserved','running','reconciling') OR o.delivered=1))>=t.message_limit)
  THEN RAISE(ABORT,'growth_trial_message_limit') END;
 SELECT CASE WHEN NEW.scene IN ('image','image_generation') AND EXISTS(SELECT 1 FROM growth_trial_enrollments t WHERE t.binding_id=NEW.subscription_binding_id
  AND (SELECT COUNT(*) FROM billing_operations o WHERE o.subscription_binding_id=t.binding_id AND o.credential_source='platform' AND o.scene IN ('image','image_generation')
   AND (o.status IN ('reserved','running','reconciling') OR o.delivered=1))>=t.image_limit)
  THEN RAISE(ABORT,'growth_trial_image_limit') END;
END;

CREATE TABLE growth_plan_requests (
 id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
 plan_name TEXT NOT NULL,plan_price TEXT NOT NULL,note TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','approved','needs_info','rejected')),
 expected_binding_id TEXT,expected_binding_status TEXT,expected_plan_updated_at_ms INTEGER NOT NULL,
 review_note TEXT,reviewed_at_ms INTEGER,reviewed_by_user_id TEXT REFERENCES users(id),created_at_ms INTEGER NOT NULL,updated_at_ms INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_growth_request_pending ON growth_plan_requests(user_id,plan_id) WHERE status IN ('pending','needs_info');
CREATE INDEX idx_growth_requests_status ON growth_plan_requests(status,updated_at_ms);
CREATE TABLE growth_plan_request_reviews (
 id TEXT PRIMARY KEY,request_id TEXT NOT NULL REFERENCES growth_plan_requests(id),expected_updated_at_ms INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('approved','needs_info','rejected')),note TEXT NOT NULL,
 actor_user_id TEXT NOT NULL REFERENCES users(id),actor_session_id TEXT NOT NULL,created_at_ms INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_growth_request_review_once ON growth_plan_request_reviews(request_id,expected_updated_at_ms);
CREATE TRIGGER growth_request_review_validate BEFORE INSERT ON growth_plan_request_reviews BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM growth_plan_requests WHERE id=NEW.request_id AND updated_at_ms=NEW.expected_updated_at_ms
  AND status IN ('pending','needs_info') AND NEW.created_at_ms>updated_at_ms) THEN RAISE(ABORT,'Plan request changed') END;
 SELECT CASE WHEN NEW.status='approved' AND EXISTS(SELECT 1 FROM growth_plan_requests r JOIN growth_config c ON c.id='global'
  WHERE r.id=NEW.request_id AND r.plan_id=json_extract(c.payload_json,'$.trialPlanId')) THEN RAISE(ABORT,'Trial plan cannot be assigned through a request') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM auth_sessions s JOIN users u ON u.id=s.user_id JOIN applications a ON a.id=s.application_id
  WHERE s.id=NEW.actor_session_id AND s.user_id=NEW.actor_user_id AND s.revoked_at_ms IS NULL AND s.expires_at_ms>NEW.created_at_ms
  AND u.status='active' AND a.code='admin' AND a.status='active' AND EXISTS(SELECT 1 FROM user_role_bindings b JOIN roles r ON r.id=b.role_id
   WHERE b.user_id=u.id AND b.status='active' AND r.status='active' AND r.application_id=a.id AND r.code='admin_owner'))
  THEN RAISE(ABORT,'Plan reviewer is not authorized') END;
END;
CREATE TRIGGER growth_request_review_apply AFTER INSERT ON growth_plan_request_reviews BEGIN
 UPDATE growth_plan_requests SET status=NEW.status,review_note=NEW.note,reviewed_at_ms=NEW.created_at_ms,reviewed_by_user_id=NEW.actor_user_id,updated_at_ms=NEW.created_at_ms
 WHERE id=NEW.request_id;
END;
CREATE TRIGGER growth_request_review_no_update BEFORE UPDATE ON growth_plan_request_reviews BEGIN SELECT RAISE(ABORT,'Plan request review is immutable'); END;
CREATE TRIGGER growth_request_review_no_delete BEFORE DELETE ON growth_plan_request_reviews BEGIN SELECT RAISE(ABORT,'Plan request review is immutable'); END;

CREATE TABLE growth_attributions (
 user_id TEXT PRIMARY KEY REFERENCES users(id),anonymous_id TEXT NOT NULL,source TEXT NOT NULL,medium TEXT NOT NULL,campaign TEXT NOT NULL,referral TEXT NOT NULL,created_at_ms INTEGER NOT NULL
);
CREATE INDEX idx_growth_attribution_channel ON growth_attributions(source,medium,campaign);
CREATE TABLE growth_events (
 id TEXT PRIMARY KEY,name TEXT NOT NULL,anonymous_id TEXT NOT NULL,user_id TEXT REFERENCES users(id),
 source TEXT NOT NULL,medium TEXT NOT NULL,campaign TEXT NOT NULL,referral TEXT NOT NULL,target_id TEXT,
 rate_key TEXT NOT NULL,created_at_ms INTEGER NOT NULL
);
CREATE INDEX idx_growth_events_rate ON growth_events(rate_key,created_at_ms);
CREATE INDEX idx_growth_events_funnel ON growth_events(name,created_at_ms,anonymous_id);
CREATE TABLE growth_shares (
 id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL CHECK(kind IN ('companion','image')),
 companion_id TEXT REFERENCES user_agent_companions(id),operation_id TEXT REFERENCES billing_operations(id),
 title TEXT NOT NULL,introduction TEXT NOT NULL,image_key TEXT,created_at_ms INTEGER NOT NULL,revoked_at_ms INTEGER,
 CHECK((kind='companion' AND companion_id IS NOT NULL AND operation_id IS NULL) OR (kind='image' AND operation_id IS NOT NULL AND companion_id IS NULL))
);
CREATE INDEX idx_growth_shares_owner ON growth_shares(user_id,created_at_ms);

-- Public discovery/adoption is available to basic accounts; creation still obeys their quota.
DROP TRIGGER subscription_companion_limit;
CREATE TRIGGER subscription_companion_limit BEFORE INSERT ON user_agent_companions
WHEN NOT EXISTS(SELECT 1 FROM user_agent_companions WHERE id=NEW.id OR (user_id=NEW.user_id AND source_agent_id=NEW.source_agent_id AND NEW.source_agent_id IS NOT NULL)) BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id AND status='active') THEN RAISE(ABORT,'Account is not active') END;
 SELECT CASE WHEN (SELECT COUNT(*) FROM user_agent_companions WHERE user_id=NEW.user_id)>=COALESCE((
  SELECT json_extract(plan_snapshot_json,'$.maxAgents') FROM user_subscription_bindings WHERE user_id=NEW.user_id AND status='active'
  AND (expires_at_ms IS NULL OR expires_at_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) LIMIT 1),1)
  THEN RAISE(ABORT,'subscription_agent_limit') END;
 SELECT CASE WHEN NEW.source_agent_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM user_agent_companions a JOIN users u ON u.id=a.user_id
  WHERE a.id=NEW.source_agent_id AND a.visibility='public' AND a.status='published' AND u.status='active') THEN RAISE(ABORT,'Public source is no longer available') END;
END;
