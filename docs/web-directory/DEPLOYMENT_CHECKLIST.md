# Deployment checks

- Recovery branch `checkpoint/web-directory-20261201-073419` records the original checkout at `7dd8bc0`. The implementation incorporates the subsequent upstream catalog changes through `d5187eb`.
- Run `python -m unittest discover -s tests`, the Node suites under `tests/*.cjs`, syntax checks, `python -m pip check` and directory validation.
- Verify the new sitemap, robots entry, a category, a profile, a filtered page and an unpublished 404. Check light/dark mode, mobile width, keyboard navigation, bookmark persistence and comparison when changing the UI.
- Ad placements are opt-in via the existing client and `ADSENSE_SLOT_DIRECTORY_HERO`, `_BETWEEN`, `_CATEGORY`, `_DETAIL` and `_SIDEBAR` (each with the full `ADSENSE_SLOT_DIRECTORY` prefix). Leave slots unset until reviewed. Pages must be explicitly eligible, canonical and served over HTTPS on the production host. Mixed-eligibility result pages do not show ads.
- Push through the existing main-branch workflow and verify the custom domain after Vercel publishes. Use a normal revert commit for rollback, preserving intervening content changes.
- Recheck the weekly report after its first scheduled run. Field Web Vitals, actual ad impressions and search indexing require production observations.

- Regenerate coverage and queue reports after changes, then run `python scripts/audit_web_directory.py --check`. Verify the PDF Tools and Movie Streaming pagination, the separate category-wide ranking, a secondary category assignment and a restricted 404 on the deployed site.
