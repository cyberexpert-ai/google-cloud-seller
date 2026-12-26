-- Release 1.6: gift card store (brands x denominations), SEO page templates.
CREATE TABLE IF NOT EXISTS gift_brands (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,40}$'),
  name        text NOT NULL,
  active      boolean NOT NULL DEFAULT true,
  sort_order  int NOT NULL DEFAULT 100,
  provider_id uuid REFERENCES gift_card_providers(id) ON DELETE SET NULL,
  denominations jsonb,                       -- NULL = use the global list
  image_ext   text NOT NULL DEFAULT 'png' CHECK (image_ext IN ('png','jpg','jpeg','webp','svg')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE gift_cards ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE gift_cards ADD COLUMN IF NOT EXISTS managed   boolean NOT NULL DEFAULT false;
ALTER TABLE gift_cards ADD COLUMN IF NOT EXISTS brand_id  uuid REFERENCES gift_brands(id) ON DELETE SET NULL;
-- (release 1.8 replaces this index; it is only created while the 1.8 column does not exist yet, so re-running this file stays safe)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='gift_cards' AND column_name='is_custom') THEN
    CREATE UNIQUE INDEX IF NOT EXISTS gift_cards_managed_uq ON gift_cards (brand_id, price) WHERE managed;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS seo_templates (
  id          text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,40}$'),
  name        text NOT NULL,
  description text,
  html        text NOT NULL,
  builtin     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS template_id text;
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS fields jsonb;

INSERT INTO gift_brands(slug,name,sort_order) VALUES
 ('ajio','AJIO',10),('amazon','Amazon',20),('flipkart','Flipkart',30),('myntra','Myntra',40),
 ('swiggy','Swiggy',50),('zomato','Zomato',60),('google-play','Google Play',70),('bigbasket','BigBasket',80)
ON CONFLICT (slug) DO NOTHING;
