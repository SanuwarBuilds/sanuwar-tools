# Sanuwar Web Directory

The public entry point is `/websites/`. The existing `/directory` library has its own content and publication controls. Flask serves the directory HTML. The site-wide header, palette, mobile menu, footer, light and dark themes, nonce policy and AdSense renderer are shared with the rest of SanuwarTools.

## Editing

Review changes in Git. Edit `data/web_directory/categories.json` for the hierarchy, `sites.json` for listings and `editorial.json` for category introductions. Use a stable ID and slug. Each listing has one primary category and one or more subcategory slugs. A nested subcategory can use a slash-delimited key. Keep the primary URL on the official HTTPS hostname. Duplicate domains, unsafe URL forms, unreviewed publications and over-capacity groups fail validation. Use tags to describe secondary uses.

The six editorial inputs are numbers from 0 through 10, in order of usefulness, functionality, reliability, user experience, access and pricing, and security and privacy. Weights are 30, 20, 15, 15, 10 and 10 percent. Editors may revise individual scores in Git. Rank is relative to the current category before filtering. Scores are editorial assessments, not security audits. Feature flags select editorial collections. Optional profile fields include `features`, `advantages`, `use_cases`, `seo.title`, `seo.description` and a local PNG favicon. Missing icons use the site's initial. Pricing describes the listed core use. Languages list confirmed examples and may be incomplete.

Run these from the repository root using its Python environment.

```sh
python scripts/manage_web_directory.py validate
python scripts/manage_web_directory.py report
python scripts/manage_web_directory.py check
python scripts/manage_web_directory.py export directory.csv
python scripts/manage_web_directory.py export directory.json
python scripts/manage_web_directory.py import directory.csv
```

Import replaces the complete listings file after validation. Export first and review the Git diff. CSV values use JSON types to preserve booleans, arrays and optional fields. For removal prefer unpublishing while investigation is open. The weekly GitHub Action produces a report and never edits the catalog. The link checker pins a public IPv4 address, uses HTTPS, timeouts and one retry, and reports redirects for review. A failed probe alone does not establish a dead site.

Visitors can submit feedback using the repository issue form or existing contact page. Editors check relevance, website identity, final destination, pricing, terms, limitations and content safety before publication. Suggestions have no direct path into production. Personal bookmarks, short search history, comparison and recently visited links stay in browser storage.

## Deployment

The existing GitHub main branch deploys the existing Flask app through Vercel. No database migration or new runtime dependency is required. See the progress manifest and deployment checklist beside this document.
