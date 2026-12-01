-- Every MLB transaction alert, once per fan, ever (Pete, Dec 1 2026: a fan got the same July
-- transaction every 15 minutes for days; "we need to make sure this never happens to a fan ever
-- again"). The alert job claims (transaction, recipient) here BEFORE it sends; a claim that
-- already exists means it was sent, and it is never sent again. 'arms-webhook' is the claim for
-- the one ARMS (HighLevel) post per transaction. Without this table the job sends nothing.
CREATE TABLE IF NOT EXISTS public.mlb_transaction_alert_sends (
  transaction_id bigint NOT NULL,
  recipient text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (transaction_id, recipient)
);
