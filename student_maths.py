"""Original worked examples for the 2026 HSLC General Mathematics paper, set C."""
MATHS_PATH = '/eduhelp/maths-2026'
PAPER_URL = 'https://jobassam.in/wp-content/uploads/question-papers/seba/2026/General-Mathematics-2026.pdf'

# Each pair contains the English and Assamese versions of the same teaching step.
QUESTIONS = {
    53: ('Quadratic equations', 'দ্বিঘাত সমীকৰণ', [
        ('Solve 132/x − 1 = 132/(x + 11).', '132/x − 1 = 132/(x + 11) সমীকৰণটোৰ মূল নিৰ্ণয় কৰা।'),
        ('Exclude 0 and −11 because a denominator would be zero. Move the fractions to one side.', 'হৰ শূন্য হ’ব নোৱাৰে, গতিকে x ≠ 0 আৰু x ≠ −11। ভগ্নাংশ দুটা একে পক্ষলৈ আনো।'),
        ('132/x − 132/(x + 11) = 1. Combining the fractions gives 1452/[x(x + 11)] = 1.', '132/x − 132/(x + 11) = 1। একে হৰ কৰি সৰল কৰিলে 1452/[x(x + 11)] = 1 পাওঁ।'),
        ('Expand x(x + 11) = 1452. Then x² + 11x − 1452 = (x − 33)(x + 44) = 0.', 'x(x + 11) = 1452 বিস্তাৰ কৰি উৎপাদকত ভাগ কৰিলে (x − 33)(x + 44) = 0 পাওঁ।'),
        ('Both roots are allowed: x = 33 or x = −44.', 'দুয়োটা মানেই গ্ৰহণযোগ্য। মূল দুটা হ’ল 33 আৰু −44।')]),
    55: ('Dividing a line segment', 'ৰেখাখণ্ডৰ বিভাজন', [
        ('For A(−2, −2) and B(2, −4), find P on AB when PB is two fifths of AB. Use the first option in Q55.', 'A(−2, −2) আৰু B(2, −4)। AB ৰ ওপৰত থকা P বিন্দুটোৰ বাবে PB = 2AB/5। P নিৰ্ণয় কৰা। ইয়াত 55 নম্বৰৰ প্ৰথম বিকল্পটো লোৱা হৈছে।'),
        ('Starting at A, travel three fifths of the way to B: AP/AB = 1 − 2/5 = 3/5.', 'A ৰ পৰা B লৈ তিনিটা পঞ্চমাংশ আগবাঢ়িব লাগিব, কাৰণ AP/AB = 1 − 2/5 = 3/5।'),
        ('From A to B, x increases by 4 and y decreases by 2. Scale these changes by 3/5.', 'A ৰ পৰা B লৈ x ৰ বৃদ্ধি 4 আৰু y ৰ পৰিৱৰ্তন −2। দুয়োটা পৰিৱৰ্তনক 3/5 ৰে পূৰণ কৰোঁ।'),
        ('Add to A: x = −2 + 12/5 = 2/5 and y = −2 − 6/5 = −16/5.', 'A ৰ স্থানাংকৰ লগত যোগ কৰিলে x = −2 + 12/5 = 2/5 আৰু y = −2 − 6/5 = −16/5।'),
        ('P = (2/5, −16/5).', 'P ৰ স্থানাংক (2/5, −16/5)।')]),
    57: ('Arc, boundary and area', 'চাপ, পৰিসীমা আৰু কালি', [
        ('A sector has radius 21 cm and angle 60°. Find its arc length, perimeter and area using π = 22/7.', 'এটা বৃত্তকলাৰ ব্যাসাৰ্ধ 21 cm আৰু কেন্দ্ৰীয় কোণ 60°। π = 22/7 লৈ চাপৰ দৈৰ্ঘ্য, পৰিসীমা আৰু কালি উলিওৱা।'),
        ('The sector is 60/360 = 1/6 of a circle. Its arc length is (1/6) × 2 × (22/7) × 21 = 22 cm.', 'বৃত্তকলাটো গোটেই বৃত্তটোৰ 60/360 = 1/6 অংশ। চাপৰ দৈৰ্ঘ্য = (1/6) × 2 × (22/7) × 21 = 22 cm।'),
        ('Include the two straight radii in the boundary: 22 + 21 + 21 = 64 cm.', 'পৰিসীমাত চাপৰ লগতে দুয়োডাল ব্যাসাৰ্ধও থাকে। সেয়ে পৰিসীমা = 22 + 21 + 21 = 64 cm।'),
        ('For area take one sixth of πr²: (1/6) × (22/7) × 21² = 231 cm².', 'কালি হ’ল πr² ৰ এক ষষ্ঠাংশ। গতিকে (1/6) × (22/7) × 21² = 231 cm²।'),
        ('Arc 22 cm · perimeter 64 cm · area 231 cm².', 'চাপৰ দৈৰ্ঘ্য 22 cm, পৰিসীমা 64 cm আৰু কালি 231 cm²।')]),
    58: ('Volume of a composite pillar', 'যৌগিক স্তম্ভৰ আয়তন', [
        ('A 252 cm pillar consists of a cylinder topped by a 42 cm cone. Both have diameter 14 cm. Find the volume using π = 22/7 (first option).', '252 cm ওখ স্তম্ভ এটাৰ তলৰ অংশ বেলন আৰু ওপৰৰ অংশ 42 cm ওখ শংকু। দুয়োটাৰ ব্যাস 14 cm। π = 22/7 লৈ আয়তন উলিওৱা (প্ৰথম বিকল্প)।'),
        ('The shared radius is 14/2 = 7 cm. The cylinder height is 252 − 42 = 210 cm.', 'দুয়োটাৰ ব্যাসাৰ্ধ 14/2 = 7 cm। বেলনৰ উচ্চতা 252 − 42 = 210 cm।'),
        ('The base area is (22/7) × 7² = 154 cm². The cylinder occupies 154 × 210 = 32,340 cm³.', 'ভূমিৰ কালি (22/7) × 7² = 154 cm²। বেলনৰ আয়তন 154 × 210 = 32,340 cm³।'),
        ('For the cone, divide by three: 154 × 42/3 = 2,156 cm³.', 'শংকুৰ আয়তন গণনা কৰোঁতে তিনিৰে ভাগ দিওঁ। সেয়ে 154 × 42/3 = 2,156 cm³।'),
        ('Add both volumes: 32,340 + 2,156 = 34,496 cm³.', 'দুয়োটা আয়তন যোগ কৰিলে 32,340 + 2,156 = 34,496 cm³ পাওঁ।')]),
    61: ('Counting saplings in rows', 'শাৰীত পুলি গণনা', [
        ('Start with 20 saplings and add 10 more in each successive row. Find row 10, the difference between rows 6 and 3, and the number of rows for 900 saplings.', 'প্ৰথম শাৰীত 20 টা পুলি আছে। প্ৰতিটো পৰৱৰ্তী শাৰীত 10 টাকৈ বেছি। দশম শাৰীৰ পুলিৰ সংখ্যা, ষষ্ঠ আৰু তৃতীয় শাৰীৰ পাৰ্থক্য আৰু 900 টা পুলিৰ বাবে শাৰীৰ সংখ্যা উলিওৱা।'),
        ('The nth row has 20 + (n − 1) × 10 saplings. Row 10 therefore has 20 + 9 × 10 = 110.', 'n নম্বৰ শাৰীত 20 + (n − 1) × 10 টা পুলি। দশম শাৰীত 20 + 9 × 10 = 110 টা।'),
        ('Row 6 has 70 and row 3 has 40. The difference is 30 saplings.', 'ষষ্ঠ শাৰীত 70 টা আৰু তৃতীয় শাৰীত 40 টা। পাৰ্থক্য 30 টা পুলি।'),
        ('Sum the rows: n[40 + 10(n − 1)]/2 = 900. Simplify to n² + 3n − 180 = (n − 12)(n + 15) = 0.', 'শাৰীবোৰৰ যোগফল n[40 + 10(n − 1)]/2 = 900। সৰল কৰিলে n² + 3n − 180 = (n − 12)(n + 15) = 0 পাওঁ।'),
        ('Only the positive row count works: 12 rows. Check: the average of the first and last rows is (20 + 130)/2 = 75, and 75 × 12 = 900.', 'শাৰীৰ সংখ্যা ধনাত্মক, সেয়ে 12 শাৰী। পৰীক্ষা কৰোঁ: প্ৰথম আৰু শেষ শাৰীৰ গড় (20 + 130)/2 = 75 আৰু 75 × 12 = 900।')]),
}

# Marks printed beside the selected questions on pages 10 and 11 of set C.
PRACTICE = {
    53: (3, 'List the forbidden values first. A negative root can still be valid. Substitute −44 into both sides: each gives −4.',
         'প্ৰথমে হৰ শূন্য কৰা মান দুটা লিখা। ঋণাত্মক মূলও গ্ৰহণযোগ্য হ’ব পাৰে। −44 বহুৱালে দুয়ো পক্ষতে −4 পোৱা যায়।'),
    55: (3, 'PB is measured from B. If you travel only 2/5 of the way from A, you land closer to A, although P should be closer to B.',
         'PB অংশটো B ৰ ফালৰ পৰা জোখা হৈছে। A ৰ পৰা মাত্ৰ 2/5 অংশ গ’লে বিন্দুটো A ৰ ওচৰত পৰিব। কিন্তু P বিন্দুটো B ৰ ওচৰত থাকিব লাগে।'),
    57: (3, 'Trace the boundary with your finger. The arc gives 22 cm, but the return path also follows two radii. Only the area uses square centimetres.',
         'আঙুলিৰে সীমাৰেখাডাল অনুসৰণ কৰা। চাপৰ দৈৰ্ঘ্য 22 cm, কিন্তু পৰিসীমাত দুডাল ব্যাসাৰ্ধও আছে। কেৱল কালিৰ একক বৰ্গ চেণ্টিমিটাৰ।'),
    58: (3, 'Label the two heights before multiplying. Using 252 cm as the cylinder height counts the top 42 cm twice.',
         'পূৰণ কৰাৰ আগতে দুয়োটা অংশৰ উচ্চতা লিখা। বেলনৰ উচ্চতা 252 cm ধৰিলে ওপৰৰ 42 cm অংশটো দুবাৰ গণনা কৰা হ’ব।'),
    61: (4, 'In row ten there have been nine increases. For the final part, 900 counts all the trees together, so use the sum of the rows.',
         'দশম শাৰী পাওঁতে বৃদ্ধি হৈছে ন বাৰ। শেষৰ অংশত 900 হ’ল সকলো শাৰীৰ মুঠ পুলিৰ সংখ্যা। সেয়ে শাৰীবোৰৰ যোগফল ব্যৱহাৰ কৰা।'),
}
