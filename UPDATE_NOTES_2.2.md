# ZOVO Seller 2.2: company portfolio, team CMS, blog, SEO

## Deploy
1. Push the update files to GitHub (branch main). Render redeploys. Migration `011_company_blog_seo.sql` runs automatically at start (additive; no existing data is changed).
2. No new environment variables are required. Optional: `SUPPORT_EMAIL` (shown in the footer and in Organization data when set).
3. Manual deletion (an update zip cannot delete files): `backend/services/landingBlocks.js` (unused since 2.1).
4. Admin > BLOG AND SEO > Social and Contact: enter your real social accounts (https:// only). Admin > Company > Team Management: replace or hide the Demo profiles.
5. Search Console: add the site, submit `https://google-cloud-seller.onrender.com/sitemap.xml`, inspect the home page. Nothing is submitted for you.

## New public routes
`/about /team /leadership /team/founder /team/co-founder /team/management /team/<slug> /our-mission /our-vision /company-history /careers /press /company-achievements /blog /blog/<slug> /blog/category/<slug> /telegram-bots` (`/telegram` and `/post-<slug>` redirect with 301). `/robots.txt` and `/sitemap.xml` are generated.

## New admin pages and APIs (all under /api/admin, behind admin login and CSRF)
Team Management (full profile, photo, cover, alt text, featured, demo flag, preview, bulk hide/show demo), Departments, Company Pages, Testimonials, Blog Posts (categories, tags, scheduling, cover, SEO fields, canonical, preview), SEO Manager (per-page title, description, keywords, canonical, robots, OG and Twitter image), Redirects, SEO Audit (stored reports), Social and Contact.
Endpoints: `team-full`, `team/:id/cover`, `team-demo`, `team/:id/preview`, `team-departments`, `blog-posts`, `blog-categories`, `company-pages`, `seo/pages`, `seo/page`, `seo/social`, `seo/redirects`, `seo/audit`, `seo/audits`, `testimonials`.

## Migration 011 (additive)
team_members: intro, responsibilities, skills, achievements, projects, experience, photo_alt, cover_*, featured, is_demo, joined_on, public_email. New tables: team_departments, blog_categories, company_pages, seo_settings, redirects, seo_audits, testimonials. cms_pages: category_id, tags, canonical_url, cover_alt, featured. Rollback notes are at the bottom of the SQL file.

## Honest limits
- The 19 non-founder team profiles are FICTIONAL demo content, labelled "Demo profile", noindex, no Person schema, not in the sitemap. Only the founder profile is real.
- The sitemap still lists the generated help-center and gift card pages (about 7,000 URLs); the audit samples 220 pages.
- Images are served as uploaded (JPEG/PNG/WEBP); there is no AVIF/WebP conversion.
- No search box exists, so WebSite JSON-LD has no SearchAction.
- Core Web Vitals were not measured; no external script was added.
