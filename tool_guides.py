"""Practical workflows that connect the site's browser tools."""

API_STUDIO_HELP = {
    'color-contrast-studio': 'Conversion and WCAG checks run locally. Generating a palette sends the base color and scheme to The Color API.',
    'link-safety-checker': 'Your browser sends the hostname to ScanMalware after you choose Check link. Results reflect past public reports and are never a safety guarantee.',
    'svg-icon-font-finder': 'Search terms are sent to Iconify or Fontsource. Review the license shown with each result before reusing it.',
    'anime-scene-finder': 'When you choose Find scene, the selected image or public image URL is sent to trace.moe for matching.',
}

STUDY_TOOL_HELP = {
    'dictionary-science-reference': 'English word searches go to Free Dictionary API. The unit catalogue comes from Toolalize, and the curated formula reference works locally.',
    'books-scripture-explorer': 'References go to the selected provider. Passages and book records retain their edition, language and source credit.',
    'weather-air-quality': 'The location you search is sent to Open-Meteo. Forecast and air quality values are modeled estimates, with U.S. AQI shown on its own scale.',
    'url-shortener': 'The full link you submit is sent to is.gd. Use public links without passwords or private access tokens. QR codes are generated locally.',
    'live-forex-crypto-converter': 'Coinbase supplies current indicative exchange rates. Unit conversions use Toolalize. Exchange rates can change before a transaction.',
    'caption-transcript-extractor': 'Caption files are parsed locally in your browser.',
}

GUIDES = {
    'calculate-exam-marks-and-improvement': {
        'title': 'Calculate exam percentages when subjects have different maximum marks',
        'intro': 'Suppose you scored 72 out of 80 in a written paper and 15 out of 20 in a practical. Here is how to combine the marks and compare two results.',
        'updated': '2026-12-08',
        'sections': [
            ('Combine the marks before dividing', [
                'If your school adds the raw marks, add both scores (72 + 15 = 87) and both maximums (80 + 20 = 100). In Percentage Calculator choose “X is what percent of Y?”, enter 87 and 100, and calculate. Your combined result is 87%.',
                'Averaging 90% and 75% gives 82.5%. That calculation gives both papers equal weight. Use it only if the marking scheme gives the two components equal weight. For a different explicit weighting, multiply each component percentage by its assigned share before adding.',
            ]),
            ('Work backwards from a target', [
                'For a target of 85% across 400 possible marks, choose “X% of Y” and enter 85 and 400. The target is 340 marks. If you already earned 252 out of the first 300, you need 88 out of the remaining 100.',
            ]),
            ('Describe improvement accurately', [
                'Moving from 72% to 81% is a gain of 9 percentage points. To express the gain relative to the earlier result, choose “Percentage change from X to Y” and enter 72 and 81. The result is 12.5% because the gain of 9 is divided by the starting value of 72.',
            ]),
        ],
        'tools': [('Percentage Calculator', '/tools/percentage-calculator')],
    },
    'scan-handwritten-pages-to-pdf': {
        'title': 'Scan handwritten pages into a readable PDF',
        'intro': 'Try this with two notebook pages, one in dark ink and one with a faint pencil diagram. Check both before exporting the rest of the notebook.',
        'updated': '2026-12-08',
        'sections': [
            ('Keep the margins and straighten the page', [
                'Place the sheet on a contrasting surface. Hold the camera parallel to the paper and include all four corners. In Scan to PDF, import the photos and compare Original with Enhanced. If the margin or a question number disappears, choose Adjust corners and move each handle to the corresponding paper corner.',
            ]),
            ('Choose a filter using the faintest mark', [
                'On the dark-ink page, try Black & white and inspect a comma, decimal point or exponent. On the diagram page, compare Grayscale and Original colors at the same spot. If a pencil line disappears, keep the version that preserves it. Use Original colors when a map key relies on colour.',
            ]),
            ('Check the exported pages on a phone', [
                'Open the downloaded PDF. Check the first question number, the bottom line of each page and the smallest diagram label. A clipped margin calls for a crop adjustment. If handwriting is blurry in the original photo too, retake that page in even light before exporting again.',
            ]),
        ],
        'tools': [('Scan to PDF', '/tools/scan-to-pdf')],
    },
    'use-eduhelp-reference-tools': {
        'title': 'Look up a word, formula or reading reference',
        'intro': 'Use the Eduhelp reference tools alongside the Study Planner and Science Labs.',
        'sections': [
            ('Check a word or formula', ['Look up a word and choose the definition that fits the sentence. For a formula, check its assumptions and units before substituting values.']),
            ('Find a passage or book', ['Choose a collection and enter its reference. BookRank accepts ISBN-13 numbers, and scripture results identify their source and translation.']),
            ('Compare weather and air quality', ['Search by city and confirm the region. Check the time on each result because weather and air quality are modeled and updated separately.']),
        ],
        'tools': [('Dictionary & Science Reference', '/tools/dictionary-science-reference'),
                  ('Books & Scripture Explorer', '/tools/books-scripture-explorer'),
                  ('Weather & Air Quality', '/tools/weather-air-quality')],
    },
    'share-a-short-link-and-qr-code': {
        'title': 'Share a short link and QR code',
        'intro': 'Make a short link for a public page, and turn it into a scannable QR code.',
        'sections': [
            ('Shorten the public URL', ['Paste the complete HTTPS URL. The short-link provider receives the link for redirection, so use a link intended for sharing.']),
            ('Generate and test the QR code', ['Choose Generate QR code to open the existing generator with the short link filled in. Scan the PNG and confirm the destination before sharing it.']),
        ],
        'tools': [('URL Shortener', '/tools/url-shortener'), ('QR Code Generator', '/tools/qr-code-generator')],
    },
    'check-colors-links-and-media': {
        'title': 'Check contrast, public link reports and media sources',
        'intro': 'Check text legibility, consult published link reports, find reusable assets or identify a scene from a screenshot.',
        'sections': [
            ('Check a foreground and background', [
                'Use the colors as they are displayed. WCAG AA requires at least 4.5:1 for normal text and 3:1 for large text.',
            ]),
            ('Read a past link report', [
                'Use Check link next to a directory or download link. The checker searches completed public reports and distinguishes exact page matches from other reports for the same host. An empty result means the provider returned no matching history.',
            ]),
            ('Check the source of an image or asset', [
                'Review the asset license before using an icon or font. For anime, choose a clear frame with as few overlays as possible, then review the similarity, episode and approximate timestamp.',
            ]),
        ],
        'tools': [('Color & WCAG Contrast Studio', '/tools/color-contrast-studio'),
                  ('Link & URL Safety Checker', '/tools/link-safety-checker'),
                  ('SVG Icon & Font Finder', '/tools/svg-icon-font-finder'),
                  ('Anime Scene Finder', '/tools/anime-scene-finder')],
    },
    'prepare-files-for-an-online-form': {
        'title': 'Prepare a photo and signature for an online form',
        'intro': 'Turn the requirements on your application form into a correctly sized photo and signature, then verify both files before uploading.',
        'sections': [
            ('Write down the rules for each field', [
                'Record the required format, width, height and maximum file size for the photo and signature separately. If the instructions use a minimum as well as a maximum size, record both. Use the requirements on your actual form, since values vary by portal.',
                'As a practice example, suppose the photo field requires a JPG of 200 × 230 pixels and at most 50 KB. Enter 200 for width and 230 for height. Enter 50 in Maximum size (KB), and choose JPG.',
            ]),
            ('Crop and export with Photo Tools', [
                'Select the photo or signature mode, then open a copy of the original file. Set the required output dimensions before adjusting the crop so the preview shows the final proportions. Move the crop to keep the entire face or signature inside the frame.',
                'Choose the output format required by the portal before saving. For JPG, a file size limit can reduce image quality. Check that the preview is still readable. If a PNG is too large, keep the requested format and check whether the form permits smaller dimensions.',
            ]),
            ('Check the exported file', [
                'Open the exported copy in Form File Checker and enter the same requirements. Passing the checker verifies the selected format, file size and dimensions. Check the photo or signature visually for any additional rules listed on the form.',
                'If the portal rejects the upload, confirm you selected the exported copy. Compare the portal’s error with each checker result and check any minimum-size rule on the portal itself.',
            ]),
        ],
        'tools': [('Photo Tools', '/photo-tools'), ('Form File Checker', '/tools/form-file-checker')],
    },
    'assemble-a-pdf-application': {
        'title': 'Assemble, sign and compress a PDF application',
        'intro': 'Put a form and its supporting documents into one PDF, add visible marks where needed, and check that the final file fits the upload limit.',
        'sections': [
            ('Make a copy and put documents in order', [
                'Keep the original documents separate. For example, if the portal requests a signed form, proof of address and a supporting letter in one file, arrange those three documents in that order in PDF Merge.',
                'If a scan is sideways or contains a blank page, use PDF Page Organizer. Move pages earlier or later to change the order, or rotate a page to make it readable. Download the organized copy and inspect the page sequence before continuing.',
            ]),
            ('Add visible text and signatures', [
                'Open the organized PDF in Fill & Sign PDF. Select the correct page, choose Text, Date, Tick mark or a signature option, then place it on the preview. Review each affected page of the downloaded copy to check that marks do not cover another field.',
                'If the form explicitly requires a certificate-based digital signature, use the signing process specified by its issuer. Fill & Sign adds visible marks to the page.',
            ]),
            ('Reduce size and check readability', [
                'If the finished PDF exceeds the portal limit, try Optimize structure first. For scanned pages that are still too large, test Rasterize pages on a separate copy. Lower the resolution one step at a time and check small print, stamps and signatures before using the result.',
                'Open the final PDF in Form File Checker and compare its size and page count to the instructions. Keep the editable original in case you need to make a correction.',
            ]),
        ],
        'tools': [('PDF Merge', '/tools/pdf-merge'), ('PDF Page Organizer', '/tools/pdf-organizer'),
                  ('Fill & Sign PDF', '/tools/fill-sign-pdf'), ('PDF Compress', '/tools/pdf-compress')],
    },
    'make-and-test-a-qr-code': {
        'title': 'Make and test a QR code before printing',
        'intro': 'Create a QR code for a shop sign, menu or handout and check that customers can scan it at the intended size.',
        'sections': [
            ('Choose a destination and check it on a phone', [
                'For a menu or product page, copy the public page URL and open it in a browser where you are signed out. This catches links that work for you because you are logged in or have access to a private draft.',
                'Paste the public URL into QR Code Generator in URL mode. For a Wi-Fi card, choose Wi-Fi mode and enter the guest network details. Anyone who reads a Wi-Fi code can see or use the network details encoded in it.',
            ]),
            ('Download the code and test a print sample', [
                'Download the PNG and place it in your label or poster design. Leave a clear margin around the square, use a light background and keep the code square. Avoid putting text or decorative graphics over the code.',
                'Print one sample at the final size. Scan it from the distance people will use, with at least one phone other than the device you used to make it. Verify the address or network shown by the scan before printing the full batch.',
            ]),
            ('Diagnose scan failures', [
                'If scanning fails, first test the original PNG on screen. If it scans there, enlarge the printed code or improve contrast and space around it. If it scans but opens the wrong page, correct the original URL and generate a new PNG.',
                'A static QR code encodes the value you enter. If you expect a menu to change, point the code to a stable public menu page and update the content at that address.',
            ]),
        ],
        'tools': [('QR Code Generator', '/tools/qr-code-generator')],
    },
    'compress-photos-for-sharing': {
        'title': 'Make photos smaller for email and web',
        'intro': 'Use the right pixel width and file format, then check the result against your attachment limit.',
        'updated': '2026-11-25',
        'sections': [
            ('Pick a width for the way the photo will be used', [
                'Keep the original file for printing or later edits. For a photo that will appear at about 800 pixels wide on a web page, try a 1,600-pixel export for sharper display on high-density screens.',
                'For example, set Max width to 1600 for a 4000 × 3000 photo. The result will be 1600 × 1200, with the original aspect ratio preserved. Enter 0 to leave the dimensions unchanged.',
            ]),
            ('Choose a format and compare two exports', [
                'Drop the original into Image Compressor. Pick JPG for a photo that you want to email or send to someone whose app format support is unknown. Start at 80% quality and press Compress images. Check the output size shown in the results.',
                'Try WebP if the receiving site accepts it. For screenshots or logos that need transparent backgrounds, choose PNG or WebP. JPG replaces transparency with the selected background colour, and the quality slider does not control PNG export.',
            ]),
            ('Fit the attachment limit without losing legibility', [
                'If the limit is 500 KB and the result is still too large, lower quality in small steps or reduce the width from 1,600 to 1,200 pixels. Use the original each time to avoid recompressing a copy.',
                'Open the saved file and zoom in on text, faces or other details you need to preserve. For a form with exact pixel and file size rules, verify the exported file in Form File Checker before uploading.',
            ]),
        ],
        'tools': [('Image Compressor', '/tools/image-compressor'), ('Form File Checker', '/tools/form-file-checker')],
    },
}
