# Directory progress

## 1 December 2026

| Measure | Count |
|---|---:|
| Main categories configured, including the restricted group | 32 |
| Subcategories configured | 530 |
| Restricted subcategories, disabled | 7 |
| Main categories with public listings | 15 |
| Subcategories with public listings | 21 |
| Candidates researched | 28 |
| Verified and published | 23 |
| Candidates held for review | 5 |
| Eligible subcategories awaiting their first verified website | 502 |
| Confirmed permanently broken destinations | 0 |

The category master list identifies each remaining subcategory. The verification report records observations for every candidate. A failed automated request is insufficient evidence to mark a destination permanently broken.

## Completed

Server-rendered homepage, category and profile pages, public navigation, bounded global-palette integration, directory-wide token search with fuzzy matching, filters, ranking, pagination, grid and list views, local bookmarks, visit history, recent searches, comparison, share and copy actions, curated discovery and random selection. Repository management, JSON and CSV transfer, moderated suggestions, weekly checks, safe URL handling, sitemap splitting and opt-in ad slots are implemented.

## QA evidence

204 Python tests passed, including public routes, metadata, unpublished entries and ad eligibility. Six Node test files passed. Python compilation, JS syntax, dependency consistency and diff checks passed. The existing bypass test fixture needed both visibility flags enabled in its isolated test configuration. Production tool flags were preserved. The OSV check identified four advisories against the existing pyasn1 0.6.4 pin. Version 0.6.5 contains the published fixes.

In local Chrome at 390, 768 and 1440 pixels the directory had no horizontal overflow or uncaught JavaScript errors. Bookmarks survived reload; typo search, list view and comparison worked. A local mobile-size WCAG A/AA axe scan returned zero findings in the directory component on the homepage, a category and a profile. Sample local LCP was 44–140 ms and CLS was 0–0.002. Local Flask search response median was about 1.1 ms over 30 warm requests. These timings use the initial batch. A separate synthetic, offline test exercised 20,000 records in 500 subcategories. Cold catalog indexing took 0.63 s. Median warm requests took 59 ms for the homepage, 6.4 ms for search and 0.9 ms for a subcategory. The split sitemap served both the index and a numbered file. Concurrency, production field INP and field Core Web Vitals remain unmeasured.

## Resume research

1. Start the next batch with lawful entertainment archives, free hosting, school education and Assam citizen services. Verify deep links, registration and pricing on the official source. Prefer useful comparisons in existing topics before publishing many single-entry categories.
2. Review the five held destinations using normal browser access. Add positive observations to the verification report before publishing.
3. Add category introductions and sufficiently detailed original profile guidance for new topics. Maintain at most 40 listings per subcategory. Update the manifest, master list and verification record together.
4. Trending and popularity sorting need measured activity over a defined interval. No activity counters or synthetic trends were seeded. Future work includes richer geographic and language coverage, cross-category associations, production measurements and rechecking ad eligibility when content changes.
