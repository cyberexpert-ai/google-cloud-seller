INSERT INTO admin_roles(name) VALUES ('super_admin'),('finance_admin'),('listing_moderator'),('support_agent'),('readonly_admin') ON CONFLICT DO NOTHING;

INSERT INTO admin_permissions(role_id, permission)
SELECT r.id, p FROM admin_roles r, unnest(
  CASE r.name
    WHEN 'super_admin' THEN ARRAY['*']
    WHEN 'finance_admin' THEN ARRAY['read','finance','wallet','withdrawals','export']
    WHEN 'listing_moderator' THEN ARRAY['read','listings','pricing_view']
    WHEN 'support_agent' THEN ARRAY['read','support']
    ELSE ARRAY['read'] END) AS p
ON CONFLICT DO NOTHING;

INSERT INTO system_settings(key, value) VALUES
 ('min_withdrawal','100'), ('max_withdrawal','50000'), ('withdrawal_fee','0'),
 ('withdrawal_processing_time','"24-48 hours"'),
 ('registration_open','true'), ('maintenance_mode','false'), ('submissions_open','true'),
 ('max_screenshot_mb','5'), ('membership_required','true'),
 ('supported_payment_methods','["bank","upi"]'), ('max_video_mb','100'), ('session_days','7'),
 ('site_name','"FINZO CLOUD"'), ('bot_welcome_message','"Welcome to FINZO CLOUD."'), ('support_welcome_message','"Welcome to FINZO CLOUD Support."'),
 ('referral_reward','10'), ('referral_enabled','true'), ('referral_min_listings','1'),
 ('referral_max_rewards_per_user','100'),
 ('example_instructions','"Upload ONE clear screenshot of the cloud service you are authorised to offer, then enter your own email address, first name and surname. Never include passwords, keys or OTPs in screenshots or any field."')
ON CONFLICT DO NOTHING;

-- sample pricing, inserted only when the table is empty (safe to re-run; admin edits are never overwritten)
INSERT INTO pricing_rules(category_code, category_name, base_price, min_age_days, max_age_days, age_bonus, eligibility_notes)
SELECT * FROM (VALUES
 ('cloud_edu','FINZO CLOUD Education Service',50,0,NULL::int,0,'Authorised education deliverable'),
 ('cloud_consult','FINZO CLOUD Consulting Deliverable',120,0,NULL::int,20,'Documented consulting output'),
 ('cloud_setup','FINZO CLOUD Setup Service',80,30,NULL::int,10,'Service must be at least 30 days old')
) AS v(c,n,b,mi,ma,ab,en)
WHERE NOT EXISTS (SELECT 1 FROM pricing_rules);

INSERT INTO tutorial_categories(name, sort_order) VALUES
 ('How to Sell',1),('How to Submit Listings',2),('How Payments Work',3),('How Withdrawals Work',4),
 ('How Referrals Work',5),('FINZO CLOUD Education',6),('Security and Privacy',7)
ON CONFLICT DO NOTHING;
