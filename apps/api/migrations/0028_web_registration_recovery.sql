ALTER TABLE oauth_login_tickets ADD COLUMN is_new_user INTEGER NOT NULL DEFAULT 0;
CREATE TABLE web_auth_rate_limits (
 bucket_key TEXT PRIMARY KEY, attempts INTEGER NOT NULL CHECK(attempts>0), expires_at_ms INTEGER NOT NULL
);
CREATE INDEX idx_web_auth_rate_expiry ON web_auth_rate_limits(expires_at_ms);
CREATE TABLE web_password_recovery_requests (
 id TEXT PRIMARY KEY,normalized_email TEXT NOT NULL,contact TEXT NOT NULL,details TEXT NOT NULL,user_id TEXT REFERENCES users(id),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','issued','completed','rejected')),
 created_at_ms INTEGER NOT NULL,reviewed_at_ms INTEGER,reviewed_by_user_id TEXT REFERENCES users(id),review_reason TEXT,
 token_hash TEXT UNIQUE,expires_at_ms INTEGER,used_at_ms INTEGER
);
CREATE INDEX idx_web_recovery_created ON web_password_recovery_requests(created_at_ms DESC,id DESC);
CREATE TABLE web_password_reset_consumptions (
 id TEXT PRIMARY KEY,request_id TEXT NOT NULL UNIQUE REFERENCES web_password_recovery_requests(id),user_id TEXT NOT NULL REFERENCES users(id),token_hash TEXT NOT NULL,created_at_ms INTEGER NOT NULL
);
CREATE TRIGGER web_password_reset_consume BEFORE INSERT ON web_password_reset_consumptions BEGIN
 SELECT CASE WHEN NOT EXISTS(
 SELECT 1 FROM web_password_recovery_requests r JOIN users u ON u.id=r.user_id
 WHERE r.id=NEW.request_id AND r.user_id=NEW.user_id AND r.token_hash=NEW.token_hash AND r.status='issued' AND r.used_at_ms IS NULL AND r.expires_at_ms>NEW.created_at_ms AND u.status='active'
 AND EXISTS(SELECT 1 FROM password_credentials p JOIN user_emails e ON e.id=p.email_id WHERE p.user_id=u.id AND e.normalized_email=r.normalized_email)
 AND EXISTS(SELECT 1 FROM user_role_bindings b JOIN roles ro ON ro.id=b.role_id JOIN applications a ON a.id=ro.application_id WHERE b.user_id=u.id AND b.status='active' AND ro.status='active' AND a.code='web' AND a.status='active' AND ro.code='web_user')
 AND NOT EXISTS(SELECT 1 FROM user_role_bindings b JOIN roles ro ON ro.id=b.role_id JOIN applications a ON a.id=ro.application_id WHERE b.user_id=u.id AND b.status='active' AND a.code='admin')
 ) THEN RAISE(ABORT,'Recovery request is not usable') END;
END;
CREATE TRIGGER web_password_reset_complete AFTER INSERT ON web_password_reset_consumptions BEGIN
 UPDATE web_password_recovery_requests SET status='completed',used_at_ms=NEW.created_at_ms,token_hash=NULL WHERE id=NEW.request_id;
 UPDATE web_password_recovery_requests SET status='rejected',token_hash=NULL,review_reason='Superseded by completed password recovery' WHERE user_id=NEW.user_id AND id!=NEW.request_id AND status IN ('pending','issued');
 UPDATE auth_sessions SET revoked_at_ms=NEW.created_at_ms,revoke_reason='password_recovery' WHERE user_id=NEW.user_id AND revoked_at_ms IS NULL;
 UPDATE refresh_tokens SET revoked_at_ms=NEW.created_at_ms WHERE session_id IN(SELECT id FROM auth_sessions WHERE user_id=NEW.user_id) AND revoked_at_ms IS NULL;
 UPDATE oauth_login_tickets SET expires_at_ms=MIN(expires_at_ms,NEW.created_at_ms) WHERE user_id=NEW.user_id;
END;
CREATE TRIGGER web_password_reset_no_update BEFORE UPDATE ON web_password_reset_consumptions BEGIN SELECT RAISE(ABORT,'Recovery audit is immutable'); END;
CREATE TRIGGER web_password_reset_no_delete BEFORE DELETE ON web_password_reset_consumptions BEGIN SELECT RAISE(ABORT,'Recovery audit is immutable'); END;
CREATE TABLE web_password_recovery_audit(id TEXT PRIMARY KEY,request_id TEXT NOT NULL REFERENCES web_password_recovery_requests(id),actor_user_id TEXT REFERENCES users(id),action TEXT NOT NULL,reason TEXT,created_at_ms INTEGER NOT NULL);
CREATE TRIGGER web_recovery_review_audit AFTER UPDATE OF status,token_hash ON web_password_recovery_requests WHEN NEW.status!=OLD.status OR (NEW.status='issued' AND NEW.token_hash IS NOT OLD.token_hash) BEGIN
 INSERT INTO web_password_recovery_audit(id,request_id,actor_user_id,action,reason,created_at_ms) VALUES(lower(hex(randomblob(16))),NEW.id,NEW.reviewed_by_user_id,NEW.status,NEW.review_reason,COALESCE(NEW.used_at_ms,NEW.reviewed_at_ms,NEW.created_at_ms));
END;
CREATE TRIGGER web_recovery_audit_no_update BEFORE UPDATE ON web_password_recovery_audit BEGIN SELECT RAISE(ABORT,'Recovery review audit is immutable'); END;
CREATE TRIGGER web_recovery_audit_no_delete BEFORE DELETE ON web_password_recovery_audit BEGIN SELECT RAISE(ABORT,'Recovery review audit is immutable'); END;
