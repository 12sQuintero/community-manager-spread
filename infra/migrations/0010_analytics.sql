-- Analítica fiable: cuándo cambió de estado cada publicación (la serie diaria de fallos no depende de otros UPDATE posteriores, como
-- «marcar como visto») e índice para las consultas por fecha de publicación (Retención real).
ALTER TABLE publication_jobs ADD COLUMN IF NOT EXISTS status_at timestamptz;
UPDATE publication_jobs SET status_at = updated_at WHERE status_at IS NULL;
ALTER TABLE publication_jobs ALTER COLUMN status_at SET DEFAULT now();
ALTER TABLE publication_jobs ALTER COLUMN status_at SET NOT NULL;

CREATE OR REPLACE FUNCTION cms_job_status_changed() RETURNS trigger AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.ack_at := NULL;
    NEW.status_at := now();
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE INDEX IF NOT EXISTS publications_published_at_idx ON publications (published_at);
