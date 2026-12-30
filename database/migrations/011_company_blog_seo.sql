-- Release 2.2: company portfolio, team CMS, blog categories/tags, SEO manager, redirects, audits.
-- Additive only: no existing column or row is changed or dropped. Rollback notes are at the bottom.

-- ---- team members: richer profile ----
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS intro text;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS responsibilities jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS skills jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS achievements jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS projects jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS experience jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS photo_alt text;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS cover_path text;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS cover_w int;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS cover_h int;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS cover_alt text;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS joined_on date;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS public_email text;
CREATE INDEX IF NOT EXISTS team_members_pub_idx ON team_members (published, is_founder DESC, sort_order);

CREATE TABLE IF NOT EXISTS team_departments (
  id serial PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  description text,
  sort_order int NOT NULL DEFAULT 1000,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---- blog: categories and tags on top of cms_pages ----
CREATE TABLE IF NOT EXISTS blog_categories (
  id serial PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  sort_order int NOT NULL DEFAULT 1000,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS category_id int REFERENCES blog_categories(id) ON DELETE SET NULL;
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS canonical_url text;
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS cover_alt text;
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS cms_pages_blog_idx ON cms_pages (kind, status, published_at DESC);
CREATE INDEX IF NOT EXISTS cms_pages_cat_idx ON cms_pages (category_id);

-- ---- company pages (about, mission, vision, history, careers, press, achievements, leadership intro) ----
CREATE TABLE IF NOT EXISTS company_pages (
  slug text PRIMARY KEY,
  title text NOT NULL,
  meta_description text,
  body text NOT NULL DEFAULT '',
  published boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---- SEO manager: per-path overrides ----
CREATE TABLE IF NOT EXISTS seo_settings (
  path text PRIMARY KEY,
  title text,
  description text,
  keywords text,
  canonical text,
  robots text,
  og_image text,
  twitter_image text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS redirects (
  id serial PRIMARY KEY,
  from_path text NOT NULL UNIQUE,
  to_path text NOT NULL,
  code int NOT NULL DEFAULT 301 CHECK (code IN (301, 302)),
  active boolean NOT NULL DEFAULT true,
  hits int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS seo_audits (
  id serial PRIMARY KEY,
  run_at timestamptz NOT NULL DEFAULT now(),
  pages int NOT NULL DEFAULT 0,
  issue_count int NOT NULL DEFAULT 0,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  issues jsonb NOT NULL DEFAULT '[]'::jsonb
);

-- ---- testimonials: shown on the home page only when the admin adds a real, permitted quote ----
CREATE TABLE IF NOT EXISTS testimonials (
  id serial PRIMARY KEY,
  name text NOT NULL,
  role text,
  quote text NOT NULL,
  published boolean NOT NULL DEFAULT false,
  sort_order int NOT NULL DEFAULT 1000,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---- seed: departments and blog categories (idempotent) ----
INSERT INTO team_departments(slug,name,sort_order) VALUES
 ('executive-leadership','Executive Leadership',10),('engineering','Technology & Software',20),('product-design','Product & Design',30),
 ('operations','Operations',40),('finance','Finance & Accounting',50),('marketing','Marketing',60),('security','Security & Compliance',70),
 ('people','Human Resources',80),('customer-support','Customer Support',90)
ON CONFLICT DO NOTHING;
INSERT INTO blog_categories(slug,name,description,sort_order) VALUES
 ('guides','Guides','Step-by-step guides for sellers.',10),('payouts','Payouts','UPI, bank and gift card withdrawals.',20),
 ('security','Security','How we keep accounts and payouts safe.',30),('product','Product','What is new on the platform.',40)
ON CONFLICT DO NOTHING;

-- Rollback (manual, only if ever needed): DROP TABLE testimonials, seo_audits, redirects, seo_settings, company_pages, team_departments;
-- ALTER TABLE cms_pages DROP COLUMN category_id, tags, canonical_url, cover_alt, featured; DROP TABLE blog_categories;
-- ALTER TABLE team_members DROP the columns added above. Data in older columns is never touched by this migration.
