CREATE TABLE IF NOT EXISTS assistant_proposals (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  tenant_id VARCHAR(64) NOT NULL,
  ruc VARCHAR(13) NOT NULL,
  action_name VARCHAR(80) NOT NULL,
  payload TEXT NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'pending',
  expires_at TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assistant_proposals_expiry ON assistant_proposals (expires_at);
