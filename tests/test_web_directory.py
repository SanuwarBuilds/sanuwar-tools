import copy
import json
import re
import unittest
from unittest.mock import patch
from xml.etree.ElementTree import fromstring

from app import app
from web_directory import DATA, catalog, public_paths, validate


class WebDirectoryTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_public_pages_and_sitemap_agree(self):
        paths = public_paths()
        xml = fromstring(self.client.get('/websites-sitemap.xml').data)
        self.assertEqual([e.text for e in xml.findall('.//{*}loc')], ['https://sanuwartools.online'+p for p in paths])
        for path in paths:
            with self.subTest(path=path):
                result = self.client.get(path)
                self.assertEqual(result.status_code, 200)
                html = result.get_data(as_text=True)
                self.assertEqual(html.count('<h1'), 1)
                graph = json.loads(re.search(r'type="application/ld\+json">(.*?)</script>',html).group(1))['@graph']
                self.assertIn('BreadcrumbList',[node['@type'] for node in graph])
                self.assertIn('rel="canonical"',html)

    def test_visibility_and_discovery(self):
        for path in ('restricted/', 'site/blender/', 'unknown/', '?page=999999'):
            self.assertEqual(self.client.get('/websites/'+path).status_code,404)
        result = self.client.get('/websites/?q=desmoss')
        self.assertIn(b'data-record="desmos-graphing-calculator"',result.data)
        self.assertIn(b'noindex',result.data)
        self.assertNotIn(b'data-record="desmos-graphing-calculator"',self.client.get('/websites/?q=Desmos&pricing=Paid').data)
        self.assertIn(self.client.get('/websites/random/').location,public_paths())

    def test_overall_ranking_is_capped_across_pages(self):
        group = catalog()[2]['entertainment']
        expected = [site['slug'] for site in group[:40]]
        results = []
        for n in range(1, (len(expected) + 11) // 12 + 1):
            html = self.client.get(f'/websites/entertainment/?ranking=top&page={n}').get_data(as_text=True)
            results.extend(re.findall(r'<article class="wd-card" data-record="([^"]+)"', html))
        self.assertEqual(expected, results)

    def test_secondary_membership_is_searchable_and_unique(self):
        page = self.client.get('/websites/?q=handbrake&category=downloads')
        self.assertIn(b'data-record="handbrake"', page.data)
        self.assertEqual(sum(row['slug']=='handbrake' for row in catalog()[2]['']), 1)
        row = copy.deepcopy(catalog()[1]['handbrake'])
        row['related_categories'] = {row['category']: row['subcategories']}
        with self.assertRaises(ValueError):
            validate(catalog()[0], [row])

    def test_ads_require_review_and_configured_slot(self):
        with patch.dict('os.environ',{'ADSENSE_ENABLED':'1','ADSENSE_SLOT_DIRECTORY_DETAIL':'1234567890'}):
            for slug,expected in [('mdn-web-docs',True),('chatgpt',False)]:
                page = self.client.get('/websites/site/'+slug+'/',base_url='https://sanuwartools.online')
                self.assertEqual(b'data-ad-slot="1234567890"' in page.data,expected)

    def test_invalid_imports_fail_validation(self):
        categories = catalog()[0]
        source = json.loads((DATA/'sites.json').read_text())[0]
        for changes in ({'url':'javascript:alert(1)'},{'url':'https://127.0.0.1/'},{'verified':'pending'},
                        {'scores':[11]*6},{'safety':'restricted'},{'enabled':'false'}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                validate(categories,[{**source,**changes}])
        with self.assertRaises(ValueError):
            validate(categories,[source,copy.deepcopy(source)])
