ALTER TABLE app_users ADD COLUMN deleted_at timestamptz;
ALTER TABLE app_users DROP CONSTRAINT app_users_check;
ALTER TABLE app_users ADD CONSTRAINT app_users_contact_or_deleted CHECK(email IS NOT NULL OR phone IS NOT NULL OR is_guest OR deleted_at IS NOT NULL);
CREATE TABLE retained_customer_records (
 user_id uuid PRIMARY KEY REFERENCES app_users(id),
 label text NOT NULL,
 contact text NOT NULL DEFAULT '',
 retained_at timestamptz NOT NULL DEFAULT now(),
 reason text NOT NULL DEFAULT 'Registros comerciales conservados tras eliminar la cuenta de acceso'
);
