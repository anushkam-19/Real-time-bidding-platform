CREATE TABLE IF NOT EXISTS users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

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
  CHECK ((current_highest_bid_cents IS NULL) = (highest_bidder_id IS NULL))
);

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
