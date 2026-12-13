CREATE TABLE IF NOT EXISTS sketchizi_ai.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_subject VARCHAR(255) NOT NULL,
  display_name VARCHAR(255) NOT NULL,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title VARCHAR(120),
  body VARCHAR(1000),
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PUBLISHED','REJECTED','DELETED')),
  rejection_reason VARCHAR(1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_reviews_one_active_per_account ON sketchizi_ai.reviews(account_subject) WHERE status <> 'DELETED';
CREATE INDEX IF NOT EXISTS idx_reviews_public ON sketchizi_ai.reviews(status, published_at DESC) WHERE status = 'PUBLISHED';
CREATE TABLE IF NOT EXISTS sketchizi_ai.review_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES sketchizi_ai.reviews(id),
  reporter_subject VARCHAR(255) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','DISMISSED','ACTIONED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMPTZ,
  UNIQUE(review_id, reporter_subject)
);
CREATE TABLE IF NOT EXISTS sketchizi_ai.feedback_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_subject VARCHAR(255) NOT NULL,
  category VARCHAR(32) NOT NULL CHECK (category IN ('BUG_REPORT','FEATURE_REQUEST','USABILITY_IMPROVEMENT','OTHER')),
  summary VARCHAR(160) NOT NULL,
  description VARCHAR(5000) NOT NULL,
  reference VARCHAR(300),
  status VARCHAR(24) NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED','UNDER_REVIEW','PLANNED','RESOLVED','DECLINED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_feedback_owner_created ON sketchizi_ai.feedback_submissions(account_subject, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_status_created ON sketchizi_ai.feedback_submissions(status, created_at DESC);
CREATE TABLE IF NOT EXISTS sketchizi_ai.feedback_status_history (
  id BIGSERIAL PRIMARY KEY,
  feedback_id UUID NOT NULL REFERENCES sketchizi_ai.feedback_submissions(id) ON DELETE CASCADE,
  old_status VARCHAR(24),
  new_status VARCHAR(24) NOT NULL,
  message VARCHAR(2000),
  actor_subject VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sketchizi_ai.feedback_admin_responses (
  id BIGSERIAL PRIMARY KEY,
  feedback_id UUID NOT NULL REFERENCES sketchizi_ai.feedback_submissions(id) ON DELETE CASCADE,
  admin_subject VARCHAR(255) NOT NULL,
  response VARCHAR(4000) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
