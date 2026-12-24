PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS libraries (
    owner TEXT PRIMARY KEY, revision INTEGER NOT NULL, document TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS photos (
    owner TEXT NOT NULL, digest TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL,
    touched INTEGER NOT NULL, PRIMARY KEY(owner,digest)
);
PRAGMA user_version=1;
