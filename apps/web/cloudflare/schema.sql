CREATE TABLE IF NOT EXISTS demo_files (
  owner TEXT NOT NULL,
  letter TEXT NOT NULL,
  format TEXT NOT NULL CHECK(format IN ('docx','pdf')),
  receipt TEXT UNIQUE NOT NULL,
  number TEXT NOT NULL COLLATE NOCASE,
  hash TEXT NOT NULL,
  label TEXT NOT NULL,
  filename TEXT NOT NULL,
  data TEXT NOT NULL,
  confirmed INTEGER,
  expires INTEGER NOT NULL,
  PRIMARY KEY(owner,letter,format),
  UNIQUE(owner,number,format)
);
CREATE INDEX IF NOT EXISTS demo_expiry ON demo_files(expires);
CREATE INDEX IF NOT EXISTS demo_archive ON demo_files(owner,confirmed);
CREATE TRIGGER IF NOT EXISTS demo_identity BEFORE INSERT ON demo_files
WHEN EXISTS (SELECT 1 FROM demo_files WHERE owner=NEW.owner AND
 ((letter=NEW.letter AND hash!=NEW.hash) OR (number=NEW.number AND letter!=NEW.letter)))
BEGIN SELECT RAISE(ABORT,'demo_conflict'); END;

-- Keep editable inputs separate from the file bytes. Existing downloads
-- without inputs remain readable. Both formats share one revision history.
CREATE TABLE IF NOT EXISTS demo_letters (
  owner TEXT NOT NULL,
  letter TEXT NOT NULL,
  parent TEXT,
  family TEXT NOT NULL,
  number TEXT NOT NULL COLLATE NOCASE,
  details TEXT NOT NULL,
  PRIMARY KEY(owner,letter)
);
CREATE INDEX IF NOT EXISTS demo_parent ON demo_letters(owner,parent);
CREATE TRIGGER IF NOT EXISTS demo_number BEFORE INSERT ON demo_letters
WHEN EXISTS (SELECT 1 FROM demo_letters WHERE owner=NEW.owner
  AND number=NEW.number AND family!=NEW.family)
BEGIN SELECT RAISE(ABORT,'demo_conflict'); END;
CREATE TRIGGER IF NOT EXISTS demo_cleanup AFTER DELETE ON demo_files
WHEN NOT EXISTS (SELECT 1 FROM demo_files WHERE owner=OLD.owner AND letter=OLD.letter)
BEGIN DELETE FROM demo_letters WHERE owner=OLD.owner AND letter=OLD.letter; END;

CREATE TABLE IF NOT EXISTS demo_templates (
  owner TEXT NOT NULL,
  key TEXT NOT NULL,
  definition TEXT,
  active INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  PRIMARY KEY(owner,key)
);
CREATE INDEX IF NOT EXISTS demo_template_expiry ON demo_templates(expires);
