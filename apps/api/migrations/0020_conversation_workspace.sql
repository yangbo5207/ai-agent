ALTER TABLE agent_group_chats ADD COLUMN image_key TEXT;

CREATE TABLE conversation_preferences (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('agent', 'group')),
  target_id TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  read_created_at_ms INTEGER,
  read_message_id TEXT,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, target_id)
);

CREATE INDEX idx_agent_messages_unread_cursor
ON agent_conversation_messages(user_id, agent_id, role, status, created_at_ms, id);

CREATE INDEX idx_group_messages_unread_cursor
ON agent_group_chat_messages(user_id, group_chat_id, sender_type, status, created_at_ms, id);
