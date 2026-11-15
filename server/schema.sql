CREATE TABLE IF NOT EXISTS users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  accepted_legal_version TEXT,
  accepted_legal_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS accepted_legal_version TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS accepted_legal_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS image_uploads (
  image_url TEXT PRIMARY KEY,
  uploader_id BIGINT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS image_uploads_uploader_idx ON image_uploads (uploader_id);

CREATE TABLE IF NOT EXISTS auctions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  seller_id BIGINT NOT NULL REFERENCES users(id),
  title VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT NOT NULL,
  starting_price_cents BIGINT NOT NULL CHECK (starting_price_cents > 0),
  minimum_increment_cents BIGINT NOT NULL CHECK (minimum_increment_cents > 0),
  current_highest_bid_cents BIGINT CHECK (current_highest_bid_cents > 0),
  highest_bidder_id BIGINT REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  ends_at TIMESTAMPTZ NOT NULL,
  closed_at TIMESTAMPTZ,
  demo_key TEXT,
  CHECK ((current_highest_bid_cents IS NULL) = (highest_bidder_id IS NULL))
);

ALTER TABLE auctions ADD COLUMN IF NOT EXISTS demo_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS auctions_demo_key_idx ON auctions (demo_key);

CREATE TABLE IF NOT EXISTS bids (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  auction_id BIGINT NOT NULL REFERENCES auctions(id),
  bidder_id BIGINT NOT NULL REFERENCES users(id),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  request_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (auction_id, bidder_id, request_id)
);

CREATE INDEX IF NOT EXISTS auctions_active_ends_idx ON auctions (ends_at) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS bids_auction_order_idx ON bids (auction_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS bids_bidder_idx ON bids (bidder_id);
