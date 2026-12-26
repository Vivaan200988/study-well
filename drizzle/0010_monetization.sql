CREATE TABLE IF NOT EXISTS subscription_orders(
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  plan TEXT NOT NULL CHECK(plan IN ('plus','pro','institution')),
  interval TEXT NOT NULL CHECK(interval IN ('monthly','yearly','custom')),
  amount INTEGER NOT NULL CHECK(amount>=0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL CHECK(status IN ('pending','trialing','active','payment_failed','past_due','cancelled','expired','refunded','suspended')),
  provider TEXT NOT NULL DEFAULT 'unconfigured',
  provider_reference TEXT,
  created INTEGER NOT NULL DEFAULT(unixepoch()),
  updated INTEGER NOT NULL DEFAULT(unixepoch()),
  UNIQUE(provider,provider_reference)
);
CREATE INDEX IF NOT EXISTS subscription_owner_status ON subscription_orders(owner,status,updated);
CREATE TABLE IF NOT EXISTS payment_events(
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  received INTEGER NOT NULL DEFAULT(unixepoch()),
  payload_hash TEXT NOT NULL,
  processed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS platform_costs(
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  period TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount>=0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL CHECK(status IN ('estimated','pending','settled')),
  note TEXT NOT NULL DEFAULT '',
  editor TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE TABLE IF NOT EXISTS staff_payouts(
  id TEXT PRIMARY KEY,
  payee TEXT NOT NULL,
  role TEXT NOT NULL,
  category TEXT NOT NULL,
  period TEXT NOT NULL,
  gross INTEGER NOT NULL CHECK(gross>=0),
  deductions INTEGER NOT NULL DEFAULT 0 CHECK(deductions>=0),
  status TEXT NOT NULL CHECK(status IN ('draft','approved','paid','cancelled')),
  reference TEXT NOT NULL DEFAULT '',
  editor TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT(unixepoch()),
  updated INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE INDEX IF NOT EXISTS costs_period ON platform_costs(period,category);
CREATE INDEX IF NOT EXISTS payouts_period ON staff_payouts(period,status);
