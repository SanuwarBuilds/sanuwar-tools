# Directory SEO

Published profiles and curated category introductions render on the server. Every indexable page uses the site's existing canonical origin, social metadata and WebSite graph. BreadcrumbList reflects the navigation hierarchy. Collection pages include ItemList entries pointing to the visible profiles. Page titles and descriptions come from the individual profile or editorial category copy.

Robots.txt advertises a separate directory sitemap at `/websites-sitemap.xml`. This leaves the original sitemap available at its existing URL. Beyond 10,000 directory URLs, the directory sitemap becomes an index of numbered files. Pagination links remain navigable. Query variants carry noindex. Disabled, pending and empty category routes return 404. Newly populated categories without editorial copy remain outside the index and sitemap.

The expanded catalog has 114 canonical directory URLs. Route tests parse every emitted structured-data graph and compare sitemap URLs with public routes. Search engine indexing and ranking are determined externally.
