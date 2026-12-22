ALTER TABLE user_agent_companions
ADD COLUMN source_agent_id TEXT REFERENCES user_agent_companions(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX idx_user_agent_companions_user_source
ON user_agent_companions(user_id, source_agent_id);

CREATE INDEX idx_user_agent_companions_source
ON user_agent_companions(source_agent_id);

CREATE INDEX idx_user_agent_companions_public_published
ON user_agent_companions(visibility, status, published_at_ms, id);

CREATE TABLE discover_agent_favorites (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES user_agent_companions(id) ON DELETE CASCADE,
  created_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, agent_id)
);

CREATE INDEX idx_discover_agent_favorites_agent
ON discover_agent_favorites(agent_id);
