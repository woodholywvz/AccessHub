CREATE INDEX users_by_email ON users (email COLLATE NOCASE);
--> statement-breakpoint
CREATE TABLE account_passwords (
  email TEXT PRIMARY KEY NOT NULL COLLATE NOCASE,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  salt TEXT NOT NULL,
  digest TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE account_sessions (
  token TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expiry INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX account_sessions_by_expiry ON account_sessions (expiry);
--> statement-breakpoint
CREATE TABLE account_chatgpt_links (
  subject TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE auth_limits (
  scope TEXT PRIMARY KEY NOT NULL,
  attempts INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX auth_limits_by_expiry ON auth_limits (reset_at);
