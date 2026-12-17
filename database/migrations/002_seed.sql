-- Categories start with a price of 0: the admin must configure real prices
-- (admin panel > Pricing, or /setprice in the bot) before any payout can be approved.
INSERT INTO pricing_rules (category, base_price, min_age_days, max_age_days) VALUES
  ('Compute Engine', 0, 0, 30),
  ('Cloud Storage', 0, 0, 30),
  ('BigQuery', 0, 0, 30),
  ('Other', 0, 0, 30)
ON CONFLICT DO NOTHING;

INSERT INTO tutorials (slug, title, description, instructions, position) VALUES
('how-to-sell', 'How to Sell',
 'Step-by-step guide to submitting a Google Cloud service listing.',
 E'1. Open "Sell Google Cloud Services" and choose Single Listing or Bulk Listing.\n2. Upload a clear screenshot of your Google Cloud console showing the project name, the service and its creation date.\n3. Enter the project name, a short description, the service type and the creation date (YYYY-MM-DD). The date must be within the allowed age limit.\n4. Add any extra service details that help reviewers verify the listing.\n5. Review the preview and price, then confirm. You receive a Listing ID such as GCS-10021.\n6. Track the status under My Accounts. Approved earnings are held until payment is confirmed, then move to your available balance.\n\nExample submission:\nProject name: demo-analytics-01\nService type: BigQuery\nCreation date: 2026-01-10\nDescription: New project with a BigQuery dataset, created this week.\n\nCommon mistakes:\n- Screenshot is blurry, cropped, or hides the project name or date.\n- Creation date does not match the screenshot.\n- The service is older than the allowed age limit.\n- Submitting the same project twice.\n- Including passwords, OTP codes, recovery codes or API keys. We NEVER ask for these. Do not send them to anyone.\n\nFAQ:\nQ: Do you need my Google password? A: No. Never share it.\nQ: How long does review take? A: Reviews are done manually; you are notified of every status change.\nQ: When can I withdraw? A: Once your available balance reaches the minimum withdrawal amount.',
 1),
('how-google-cloud-works', 'How Google Cloud Services Work',
 'Basics of Google Cloud projects, billing and secure ownership.',
 E'Projects: a Google Cloud project is the container for your resources (VMs, storage buckets, datasets). Every resource belongs to exactly one project, identified by a project name, ID and number.\n\nBilling: usage is charged to a billing account linked to the project. Free-tier and trial credits are subject to Google\'s own terms.\n\nCloud services: Compute Engine (virtual machines), Cloud Storage (object storage), BigQuery (analytics data warehouse) and many more.\n\nProject management: use IAM to control who can do what. Grant the minimum role needed and review members regularly.\n\nSecure ownership: never share your Google password, OTP, 2FA keys, recovery codes, API keys or service-account keys with anyone. Access should only ever be granted through Google\'s official IAM and billing tools.\n\nTransfers and authorization: where Google supports it, ownership and billing changes are performed by the owner inside the Google Cloud console following Google\'s official procedures. Make sure any activity complies with Google\'s Terms of Service.',
 2)
ON CONFLICT (slug) DO NOTHING;
