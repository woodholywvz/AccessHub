CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('visitor', 'organization')),
  needs TEXT NOT NULL DEFAULT '{}'
);
--> statement-breakpoint
CREATE TABLE publications (
  place_id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id),
  data TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE reports (
  id TEXT PRIMARY KEY NOT NULL,
  place_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  edge_id TEXT NOT NULL,
  location TEXT NOT NULL,
  description TEXT NOT NULL,
  photo TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'resolved', 'dismissed')),
  created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX reports_by_place ON reports (place_id, created DESC);
--> statement-breakpoint
CREATE INDEX reports_by_user ON reports (user_id, created DESC);
