ALTER TABLE apple_challenges DROP CONSTRAINT apple_challenges_client_type_check;
ALTER TABLE apple_challenges ADD CONSTRAINT apple_challenges_client_type_check CHECK (client_type IN ('native','web'));
