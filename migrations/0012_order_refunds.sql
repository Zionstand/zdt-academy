-- Cumulative refund tracking for Paystack refund.processed webhooks so partial refunds never revoke paid access.
-- The worker also creates this table on first use (src/pay.js), so deploying before applying this migration is safe.
CREATE TABLE IF NOT EXISTS order_refunds (
  refund_id TEXT PRIMARY KEY,
  order_reference TEXT NOT NULL,
  amount_kobo INTEGER NOT NULL CHECK (amount_kobo > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_order_refunds_ref ON order_refunds(order_reference);
