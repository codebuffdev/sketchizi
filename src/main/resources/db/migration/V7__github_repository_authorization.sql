CREATE TABLE IF NOT EXISTS sketchizi_ai.github_repository_connections (
  account_subject VARCHAR(255) PRIMARY KEY,
  github_user_id VARCHAR(64) NOT NULL,
  github_login VARCHAR(255) NOT NULL,
  access_token_encrypted TEXT NOT NULL,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

COMMENT ON TABLE sketchizi_ai.github_repository_connections IS
  'Encrypted GitHub repository authorization tokens, scoped to an existing Sketchizi account subject.';
