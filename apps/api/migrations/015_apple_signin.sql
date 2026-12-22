CREATE TABLE apple_identities (
  subject text PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE apple_challenges (
  id uuid PRIMARY KEY,
  client_type text NOT NULL CHECK (client_type = 'native'),
  proof_hash text NOT NULL,
  nonce text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  consumed_at timestamptz
);
CREATE INDEX apple_challenges_expiry ON apple_challenges(expires_at);
