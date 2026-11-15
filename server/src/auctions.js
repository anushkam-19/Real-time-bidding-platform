import { pool, transaction } from './db.js';
import { HttpError, closingDate, imageUrl, moneyToCents, positiveId, requiredText } from './validation.js';
import { verifyOwnedImage } from './images.js';

const auctionSelect = `
  SELECT a.*, s.name AS seller_name, w.name AS winner_name,
    CASE WHEN a.status = 'closed' OR a.ends_at <= clock_timestamp() THEN 'closed' ELSE 'active' END AS effective_status
  FROM auctions a
  JOIN users s ON s.id = a.seller_id
  LEFT JOIN users w ON w.id = a.highest_bidder_id`;

export function serializeAuction(row) {
  return {
    id: row.id, sellerId: row.seller_id, sellerName: row.seller_name,
    title: row.title, description: row.description, isDemo: Boolean(row.demo_key),
    imageUrl: row.image_url.startsWith('/') ? row.image_url : '/removed.svg',
    startingPriceCents: Number(row.starting_price_cents),
    minimumIncrementCents: Number(row.minimum_increment_cents),
    currentHighestBidCents: row.current_highest_bid_cents == null ? null : Number(row.current_highest_bid_cents),
    minimumNextBidCents: row.current_highest_bid_cents == null ? Number(row.starting_price_cents) : Number(row.current_highest_bid_cents) + Number(row.minimum_increment_cents),
    highestBidderId: row.highest_bidder_id, winnerName: row.effective_status === 'closed' ? row.winner_name : null,
    status: row.effective_status, createdAt: row.created_at, endsAt: row.ends_at,
    closedAt: row.closed_at || (row.effective_status === 'closed' ? row.ends_at : null)
  };
}

export async function closeExpired(io) {
  const { rows } = await pool.query(`
    UPDATE auctions SET status='closed', closed_at=clock_timestamp()
    WHERE status='active' AND ends_at <= clock_timestamp()
    RETURNING id, highest_bidder_id`);
  for (const row of rows) io.to(`auction:${row.id}`).emit('auction:closed', { auctionId: row.id });
  return rows.length;
}

async function closeOneIfExpired(id, io) {
  const { rows } = await pool.query(`
    UPDATE auctions SET status='closed', closed_at=clock_timestamp()
    WHERE id=$1 AND status='active' AND ends_at <= clock_timestamp()
    RETURNING id`, [id]);
  if (rows.length) io.to(`auction:${id}`).emit('auction:closed', { auctionId: id });
}

export function auctionRoutes(app, io) {
  app.get('/api/auctions', async (req, res, next) => {
    try {
      const scope = String(req.query.scope || 'active');
      if (!['active', 'all', 'mine', 'bids'].includes(scope)) throw new HttpError(400, 'Invalid auction filter.');
      if (['mine', 'bids'].includes(scope) && !req.user) throw new HttpError(401, 'Log in to view your auctions.');
      let where = '';
      const params = [];
      if (scope === 'active') where = "WHERE a.status='active' AND a.ends_at > clock_timestamp()";
      if (scope === 'mine') { where = 'WHERE a.seller_id=$1'; params.push(req.user.id); }
      if (scope === 'bids') { where = 'WHERE EXISTS (SELECT 1 FROM bids b WHERE b.auction_id=a.id AND b.bidder_id=$1)'; params.push(req.user.id); }
      const { rows } = await pool.query(`${auctionSelect} ${where} ORDER BY a.created_at DESC LIMIT 100`, params);
      res.json({ auctions: rows.map(serializeAuction) });
    } catch (error) { next(error); }
  });

  app.post('/api/auctions', async (req, res, next) => {
    try {
      const title = requiredText(req.body.title, 'Title', 120);
      const description = requiredText(req.body.description, 'Description', 5000);
      const url = imageUrl(req.body.imageUrl);
      await verifyOwnedImage(url, req.user.id);
      const starting = moneyToCents(req.body.startingPrice, 'Starting price');
      const increment = moneyToCents(req.body.minimumIncrement, 'Minimum increment');
      const endsAt = closingDate(req.body.endsAt);
      const { rows } = await pool.query(`INSERT INTO auctions
        (seller_id,title,description,image_url,starting_price_cents,minimum_increment_cents,ends_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [req.user.id, title, description, url, starting, increment, endsAt]);
      res.status(201).json({ id: rows[0].id });
    } catch (error) { next(error); }
  });

  app.get('/api/auctions/:id', async (req, res, next) => {
    try {
      const id = positiveId(req.params.id);
      await closeOneIfExpired(id, io);
      const { rows } = await pool.query(`${auctionSelect} WHERE a.id=$1`, [id]);
      if (!rows.length) throw new HttpError(404, 'Auction not found.');
      const bids = await pool.query(`SELECT b.id, b.bidder_id, u.name AS bidder_name, b.amount_cents, b.created_at
        FROM bids b JOIN users u ON u.id=b.bidder_id WHERE b.auction_id=$1
        ORDER BY b.created_at DESC, b.id DESC LIMIT 100`, [id]);
      res.json({ auction: serializeAuction(rows[0]), bids: bids.rows.map(serializeBid) });
    } catch (error) { next(error); }
  });

  app.post('/api/auctions/:id/bids', async (req, res, next) => {
    try {
      const id = positiveId(req.params.id);
      const amountCents = moneyToCents(req.body.amount, 'Bid');
      const requestId = String(req.body.requestId ?? '');
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) throw new HttpError(400, 'Invalid bid request ID.');
      const outcome = await placeBid({ auctionId: id, bidderId: req.user.id, amountCents, requestId });
      if (outcome.closed) {
        io.to(`auction:${id}`).emit('auction:closed', { auctionId: id });
        throw new HttpError(410, 'This auction has closed.');
      }
      io.to(`auction:${id}`).emit('bid:accepted', outcome.event);
      res.status(201).json(outcome.event);
    } catch (error) { next(error); }
  });
}

export function serializeBid(row) {
  return { id: row.id, bidderId: row.bidder_id, bidderName: row.bidder_name,
    amountCents: Number(row.amount_cents), createdAt: row.created_at };
}

export async function placeBid({ auctionId, bidderId, amountCents, requestId }) {
  return transaction(async client => {
    const { rows } = await client.query('SELECT * FROM auctions WHERE id=$1 FOR UPDATE', [auctionId]);
    const auction = rows[0];
    if (!auction) throw new HttpError(404, 'Auction not found.');
    const now = (await client.query('SELECT clock_timestamp() AS now')).rows[0].now;
    if (auction.status === 'closed' || new Date(auction.ends_at) <= new Date(now)) {
      if (auction.status !== 'closed') await client.query("UPDATE auctions SET status='closed',closed_at=$2 WHERE id=$1", [auctionId, now]);
      return { closed: true };
    }
    if (String(auction.seller_id) === String(bidderId)) throw new HttpError(403, 'You cannot bid on your own auction.');
    const duplicate = await client.query('SELECT 1 FROM bids WHERE auction_id=$1 AND bidder_id=$2 AND request_id=$3', [auctionId, bidderId, requestId]);
    if (duplicate.rowCount) throw new HttpError(409, 'This bid request was already submitted.');
    const required = auction.current_highest_bid_cents == null
      ? Number(auction.starting_price_cents)
      : Number(auction.current_highest_bid_cents) + Number(auction.minimum_increment_cents);
    if (amountCents < required) throw new HttpError(409, `Bid is too low. Minimum next bid is $${(required / 100).toFixed(2)}.`);
    const inserted = await client.query(`INSERT INTO bids (auction_id,bidder_id,amount_cents,request_id)
      VALUES ($1,$2,$3,$4) RETURNING id,bidder_id,amount_cents,created_at`, [auctionId, bidderId, amountCents, requestId]);
    await client.query('UPDATE auctions SET current_highest_bid_cents=$2,highest_bidder_id=$3 WHERE id=$1', [auctionId, amountCents, bidderId]);
    const bidder = await client.query('SELECT name FROM users WHERE id=$1', [bidderId]);
    const bid = serializeBid({ ...inserted.rows[0], bidder_name: bidder.rows[0].name });
    return { event: { auctionId, bid, currentHighestBidCents: amountCents,
      minimumNextBidCents: amountCents + Number(auction.minimum_increment_cents) } };
  });
}
