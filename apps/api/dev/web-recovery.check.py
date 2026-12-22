"""Manual only: python3 apps/api/dev/web-recovery.check.py (no external services)."""
from pathlib import Path
import sqlite3


def main():
    db = sqlite3.connect(":memory:", isolation_level=None)
    db.executescript("""
      PRAGMA foreign_keys=ON;
      CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT);
      CREATE TABLE applications(id TEXT PRIMARY KEY,code TEXT,status TEXT);
      CREATE TABLE roles(id TEXT PRIMARY KEY,application_id TEXT,code TEXT,status TEXT);
      CREATE TABLE user_role_bindings(user_id TEXT,role_id TEXT,status TEXT);
      CREATE TABLE user_emails(id TEXT PRIMARY KEY,user_id TEXT,normalized_email TEXT);
      CREATE TABLE password_credentials(user_id TEXT,email_id TEXT,password_hash TEXT);
      CREATE TABLE auth_sessions(id TEXT PRIMARY KEY,user_id TEXT,revoked_at_ms INTEGER,revoke_reason TEXT);
      CREATE TABLE refresh_tokens(session_id TEXT,revoked_at_ms INTEGER);
      CREATE TABLE oauth_login_tickets(user_id TEXT,expires_at_ms INTEGER);
      INSERT INTO users VALUES('user','active'),('reviewer','active');
      INSERT INTO applications VALUES('web','web','active'),('admin','admin','active');
      INSERT INTO roles VALUES('member','web','web_user','active'),('owner','admin','admin_owner','active');
      INSERT INTO user_role_bindings VALUES('user','member','active');
      INSERT INTO user_emails VALUES('email','user','person@example.test');
      INSERT INTO password_credentials VALUES('user','email','old-password-hash');
      INSERT INTO auth_sessions VALUES('session','user',NULL,NULL);
      INSERT INTO refresh_tokens VALUES('session',NULL);
      INSERT INTO oauth_login_tickets VALUES('user',1000);
    """)
    migration = Path(__file__).resolve().parents[1] / "migrations/0028_web_registration_recovery.sql"
    db.executescript(migration.read_text())
    db.execute("""INSERT INTO web_password_recovery_requests
      (id,normalized_email,contact,details,user_id,status,created_at_ms,reviewed_at_ms,
       reviewed_by_user_id,review_reason,token_hash,expires_at_ms)
      VALUES('request','person@example.test','manual contact','verified offline','user',
      'issued',1,2,'reviewer','Identity verified manually','rotated-hash',500)""")

    def reset(token_hash, stamp):
        db.execute("BEGIN")
        try:
            db.execute("""INSERT INTO web_password_reset_consumptions
              (id,request_id,user_id,token_hash,created_at_ms) VALUES(?,?,?,?,?)""",
              (f"use-{stamp}", "request", "user", token_hash, stamp))
            db.execute("UPDATE password_credentials SET password_hash='new-password-hash' WHERE user_id='user'")
            db.execute("COMMIT")
        except sqlite3.IntegrityError:
            db.execute("ROLLBACK")
            return False
        return True

    assert not reset("old-hash", 10), "Rotated credentials must fail atomically"
    assert db.execute("SELECT revoked_at_ms FROM auth_sessions").fetchone()[0] is None
    assert db.execute("SELECT password_hash FROM password_credentials").fetchone()[0] == "old-password-hash"
    assert not reset("rotated-hash", 500), "Expired credentials must not be consumed"
    db.execute("INSERT INTO user_role_bindings VALUES('user','owner','active')")
    assert not reset("rotated-hash", 11), "This recovery flow must never reset an administrator"
    db.execute("DELETE FROM user_role_bindings WHERE role_id='owner'")
    assert reset("rotated-hash", 12)
    assert db.execute("SELECT status,token_hash,used_at_ms FROM web_password_recovery_requests").fetchone() == ("completed", None, 12)
    assert db.execute("SELECT password_hash FROM password_credentials").fetchone()[0] == "new-password-hash"
    assert db.execute("SELECT revoked_at_ms FROM auth_sessions").fetchone()[0] == 12
    assert db.execute("SELECT revoked_at_ms FROM refresh_tokens").fetchone()[0] == 12
    assert db.execute("SELECT expires_at_ms FROM oauth_login_tickets").fetchone()[0] == 12
    assert not reset("rotated-hash", 13), "A consumed credential must not be reusable"
    assert db.execute("SELECT COUNT(*) FROM web_password_reset_consumptions").fetchone()[0] == 1
    assert db.execute("SELECT action FROM web_password_recovery_audit").fetchall() == [("completed",)]
    print("Password recovery trigger checks passed.")


if __name__ == "__main__":
    main()
