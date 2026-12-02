# Directory progress

## Top 40 research intake, 2 December 2026

The master specification has 43 categories and 918 topics. The live configuration also preserves older routes and the Additional Categories section. Counts below describe reviewed subcategory assignments, so a resource can count in two relevant subjects while retaining a single profile.

| Measure | Count |
|---|---:|
| Catalog records | 775 |
| Published verified websites | 750 |
| Eligible subjects | 907 |
| Required assignments | 36280 |
| Published assignments | 1510 |
| Remaining assignments | 34770 |
| Overall coverage | 4.162% |

Eleven requested subjects have 40 published domains each: Movie Streaming, Movie Watching, Legal Movie Downloads, Web Series, TV Shows, Live TV, Anime Streaming, Cartoon Websites, OTT Platforms, Documentaries and PDF Tools. Downloads & File Sharing, Gaming, Agriculture & Environment, Religion & Culture, Artificial Intelligence, Graphic Design & Creative Resources, Science & Research, Books & Literature, Education & Learning, Entertainment and Documents have full main-category rankings. Complete lists describe the editorial selection researched to date. Similar viewing topics reuse many of the same services.

Run `python scripts/audit_web_directory.py` after catalog edits. Run the same command with `--check` in CI. The generated [coverage dashboard](DIRECTORY_COMPLETION_REPORT.md) reports every requested topic. The [research queue](WEBSITE_RESEARCH_QUEUE.json) lists each open target, held candidates, and recorded exceptions. The [machine-readable audit](DIRECTORY_COMPLETION_REPORT.json) also identifies missing profile fields and all legacy topics outside the requested denominator.

### Remaining research

The next intake covers anime downloads, Korean drama, Chinese drama, Japanese drama and Turkish drama. Verify rights on individual titles, regional access and durable price conditions on official product pages. A blocked probe or an unfilled category is not evidence that fewer than 40 legitimate providers exist. Some publishers challenge automated access. Authorized viewing links do not imply permission to download or redistribute.

Official public pages and catalog or documentation content were inspected. Account creation, paid playback, transactions, every geographic market and independent security testing were outside the observed checks. Public catalog access and subscription availability may differ. Profiles without a retrievable icon use the existing initial fallback. New profiles are ad-ineligible pending individual review.

### Previous viewing batch QA

The entertainment intake cross-listed existing profiles into the viewing subjects and added 108 new profiles. Ninety new profiles passed the live probe and entered the public catalog; 18 verified profiles are held behind the 40-entry cap; seven older pending destinations remain unreachable. `python -m unittest tests.test_web_directory` passed all six directory tests, and both the management validation and the audit passed. Broader browser, accessibility and performance checks from earlier releases were not repeated for this intake.

## Earlier releases

## Master-list expansion

The second batch adds 16 published profiles across the 16 formerly empty main categories. All 30 general subjects in the proposed list and the existing Additional Categories section now have public listings. The separate restricted group stays disabled. Etsy, Europeana and The Met Collection returned access challenges and remain in the review queue. Pricing distinctions such as free and paid courses or storage can use the existing price filter. Overlapping topics such as VPS and backlinks retain their original category.

## Completed

Server-rendered homepage, category and profile pages, public navigation, bounded global-palette integration, directory-wide token search with fuzzy matching, filters, ranking, pagination, grid and list views, local bookmarks, visit history, recent searches, comparison, share and copy actions, curated discovery and random selection. Repository management, JSON and CSV transfer, moderated suggestions, weekly checks, safe URL handling, sitemap splitting and opt-in ad slots are implemented.

## Earlier QA evidence

204 Python tests passed, including public routes, metadata, unpublished entries and ad eligibility. Six Node test files passed. Python compilation, JS syntax, dependency consistency and diff checks passed. The existing bypass test fixture needed both visibility flags enabled in its isolated test configuration. Production tool flags were preserved. The OSV check identified four advisories against the existing pyasn1 0.6.4 pin. Version 0.6.5 contains the published fixes.

In local Chrome at 390, 768 and 1440 pixels the directory had no horizontal overflow or uncaught JavaScript errors. Bookmarks survived reload; typo search, list view and comparison worked. A local mobile-size WCAG A/AA axe scan returned zero findings in the directory component on the homepage, a category and a profile. Sample local LCP was 44–140 ms and CLS was 0–0.002. Local Flask search response median was about 1.1 ms over 30 warm requests. These timings use the initial batch. A separate synthetic, offline test exercised 20,000 records in 500 subcategories. Cold catalog indexing took 0.63 s. Median warm requests took 59 ms for the homepage, 6.4 ms for search and 0.9 ms for a subcategory. The split sitemap served both the index and a numbered file. Concurrency, production field INP and field Core Web Vitals remain unmeasured.

### Animation and drama intake

62 new public profiles and 73 new subject placements. Cartoon Websites reached 40 distinct domains. Korean, Chinese, Japanese and Turkish drama have 5, 4, 8 and 11 entries respectively. Five official services document offline viewing in their apps.

### Regional drama and offline viewing follow-up

Nine new profiles and nine additional assignments on existing profiles added 18 placements across the five open topics. Four regional or inaccessible destinations were held for review.

### Documentaries

The collection expanded from 9 to 40 distinct public domains, adding 28 new profiles and 3 assignments on existing profiles. It includes viewing libraries, educational distributors and festivals.

### Education & Learning

The main category now offers 48 published websites. All 38 requested subjects have at least one assignment. This intake added 41 profiles and 110 placements. Each subject still needs additional research toward its individual Top 40.

### Books & Literature

All 24 subjects have published resources. The category expanded from 4 to 52 websites, including 43 new directory profiles. The 24 subject selections still need further research toward their individual Top 40.

### Graphic Design & Creative Resources

49 published websites cover the 29 requested subjects and the existing Creative Assets collection. The main ranking contains 40 resources.

### Science & Research

45 published websites cover all 26 requested subjects. The main ranking contains 40 resources. Individual subject rankings in both categories still need further research.

### Religion & Culture

The 48 public websites cover all 25 requested topics and the existing Other Religions collection. Readers can browse the main Top 40 or switch to the full selection.

### Artificial Intelligence

54 public websites cover all 33 requested topics. Both main rankings are populated. Individual subjects still need more sources to reach 40 each.

### Downloads & File Sharing, Gaming and Agriculture & Environment

On 2 December the three main selections reached 49, 42 and 43 public websites respectively. Across these categories, all 84 configured subject pages have resources. The intake added 115 new public profiles and 245 eligible subject placements. Individual subjects remain open for research.
