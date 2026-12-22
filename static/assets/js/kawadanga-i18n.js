"use strict";
const assameseLabels = {
  "Kawadanga Purabosti Jalsa": "কাৱাদাঙা পুৰাবস্তি জলছা",
  "Kawadanga Purabosti Jalsa · Financial report": "কাৱাদাঙা পুৰাবস্তি জলছা · আৰ্থিক প্ৰতিবেদন",
  "Uttar Kawadanga · Darrang, Assam": "উত্তৰ কাৱাদাঙা · দৰং, অসম",
  Install: "ইনষ্টল",
  "Install app": "এপ ইনষ্টল কৰক",
  "Install Jalsa": "জলছা এপ ইনষ্টল কৰক",
  "Open this page in Safari. Tap Share → Add to Home Screen. Turn on Open as Web App if shown, then tap Add.": "Safari-ত এই পৃষ্ঠাটো খোলক। Share → Add to Home Screen বাছক। Open as Web App দেখিলে অন কৰি Add টিপক।",
  "Open this page in Chrome. Tap ⋮ → Add to Home screen → Install.": "Chrome-ত এই পৃষ্ঠাটো খোলক। ⋮ → Add to Home screen → Install বাছক।",
  "In Chrome or Edge, look for the install icon in the address bar. In Safari on Mac, choose File → Add to Dock.": "Chrome বা Edge-ৰ ঠিকনা বাৰত ইনষ্টল চিহ্নটো বিচাৰক। Mac-ৰ Safari-ত File → Add to Dock বাছক।",
  "Connect to the internet to load the latest report. Sync any local drafts before switching to the app.": "শেহতীয়া প্ৰতিবেদন চাবলৈ ইণ্টাৰনেটৰ সৈতে সংযোগ কৰক। এপ ব্যৱহাৰ কৰাৰ আগতে স্থানীয় খচৰাবোৰ ছিংক কৰক।",
  "Dark mode": "ডাৰ্ক মোড",
  "Hide amounts": "ধনৰ পৰিমাণ লুকুৱাওক",
  "Darrang, Assam": "দৰং, অসম",
  "Search members & donors": "সদস্য আৰু দাতা বিচাৰক",
  "View all members": "সকলো সদস্য চাওক",
  "View all donors": "সকলো দাতা চাওক",
  Partial: "আংশিক",
  "Data Sync": "তথ্য ছিংক",
  "Official report": "মূল প্ৰতিবেদন",
  "Local preview": "স্থানীয় খচৰা চাওক",
  "Show official": "মূল প্ৰতিবেদন চাওক",
  "Unofficial local preview": "এই ডিভাইচৰ খচৰা",
  "Total received": "মুঠ জমা",
  "Total expenses": "মুঠ খৰচ",
  "Available balance": "হাতত থকা ধন",
  "＋ Add Membership": "＋ সদস্যৰ বৰঙণি",
  "＋ Add Donation": "＋ অনুদান",
  "＋ Add Expense": "＋ খৰচ",
  "Download simple PDF ↓": "সহজ হিচাপৰ PDF ডাউনলোড কৰক ↓",
  Name: "নাম",
  "Pending amounts are not included in the available balance.": "বাকী থকা ধন হাতত থকা ধনৰ লগত যোগ কৰা হোৱা নাই।",
  "+ Money received     − Money spent": "+ জমা ধন     − খৰচ হোৱা ধন",
  "Export Complete PDF Report ↓": "সম্পূৰ্ণ প্ৰতিবেদন PDF ডাউনলোড কৰক ↓",
  "Pending payments": "বাকী থকা ধন",
  "No pending membership fees or donations.":
    "সদস্যৰ বৰঙণি বা অনুদানৰ ধন বাকী নাই।",
  "Membership overview": "সদস্যৰ বৰঙণিৰ হিচাপ",
  "＋ Register member": "＋ সদস্য পঞ্জীয়ন",
  "Membership collection": "সদস্যৰ পৰা সংগৃহীত ধন",
  "Financial summary": "আৰ্থিক সাৰাংশ",
  Expenses: "খৰচৰ তালিকা",
  "Search expenses": "খৰচ বিচাৰক",
  "No expenses yet": "এতিয়ালৈকে কোনো খৰচ হোৱা নাই",
  "Expenses by category": "শিতান অনুসৰি খৰচ",
  "Transaction history": "লেনদেনৰ বিৱৰণ",
  "Refresh ↻": "সতেজ কৰক ↻",
  Synchronized: "ছিংক হৈছে",
  "On this device": "এই ডিভাইচত",
  "Search names, phones, IDs or reasons": "নাম, ফোন নম্বৰ, আইডি বা কাৰণ বিচাৰক",
  "Search transactions": "লেনদেন বিচাৰক",
  "Filter by date": "তাৰিখ অনুসৰি বাছনি",
  Today: "আজি",
  Yesterday: "কালি",
  "This week": "এই সপ্তাহ",
  "This month": "এই মাহ",
  "Clear dates": "তাৰিখ আঁতৰাওক",
  "Check date order": "তাৰিখৰ ক্ৰম পৰীক্ষা কৰক",
  "Filter and sort": "বাছনি আৰু ক্ৰম",
  Type: "প্ৰকাৰ",
  "All entries": "সকলো তথ্য",
  Membership: "সদস্যৰ বৰঙণি",
  Donation: "অনুদান",
  Expense: "খৰচ",
  Income: "আয়",
  "Historical income": "পুৰণি আয়",
  Status: "স্থিতি",
  "All statuses": "সকলো স্থিতি",
  "Local Only": "কেৱল এই ডিভাইচত",
  "Synchronization Failed": "ছিংক হোৱা নাই",
  From: "আৰম্ভৰ তাৰিখ",
  To: "শেষৰ তাৰিখ",
  "Payment method": "পৰিশোধৰ পদ্ধতি",
  "All methods": "সকলো পদ্ধতি",
  Cash: "নগদ",
  Cheque: "চেক",
  "Bank transfer": "বেংক স্থানান্তৰ",
  Other: "অন্যান্য",
  "Expense category": "খৰচৰ শিতান",
  "All categories": "সকলো শিতান",
  "Sort by": "ক্ৰম",
  Newest: "শেহতীয়াটো আগত",
  Oldest: "পুৰণিটো আগত",
  Amount: "পৰিমাণ",
  Category: "শিতান",
  "Unofficial preview PDF ↓": "খচৰা PDF ↓",
  "Private detailed PDF ↓": "গোপন সবিশেষ PDF ↓",
  Save: "সংৰক্ষণ কৰক",
  Close: "বন্ধ কৰক",
  "Enable Data Sync": "তথ্য ছিংক চালু কৰক",
  "6-digit authorisation code": "৬ অংকৰ অনুমোদন ক'ড",
  "Confirm authorisation": "অনুমোদন নিশ্চিত কৰক",
  "View Details": "সবিশেষ চাওক",
  Members: "সদস্যসকল",
  "Search member name, ID or phone": "সদস্যৰ নাম, আইডি বা ফোন নম্বৰ বিচাৰক",
  "Search members": "সদস্য বিচাৰক",
  "Registered members": "পঞ্জীয়নভুক্ত সদস্য",
  "Have paid": "ধন দিয়া সদস্য",
  "Fully paid": "সম্পূৰ্ণ পৰিশোধ",
  "Fully Paid": "সম্পূৰ্ণ পৰিশোধ",
  "Partially paid": "আংশিক পৰিশোধ",
  "Partially Paid": "আংশিক পৰিশোধ",
  Unpaid: "পৰিশোধ কৰা নাই",
  Expected: "পাবলগীয়া মুঠ ধন",
  "Fees received": "প্ৰাপ্ত বৰঙণি",
  "Pending fees": "বাকী বৰঙণি",
  "Excess donations": "অতিৰিক্ত অনুদান",
  Collection: "সংগ্ৰহ",
  Donations: "অনুদান",
  "Pending donations": "বাকী অনুদান",
  "Cash received": "নগদ জমা",
  "Online received": "অনলাইন জমা",
  "Search by name or ID": "নাম বা আইডি বিচাৰক",
  "Search members and donors by name or ID": "সদস্য বা দাতাৰ নাম বা আইডি বিচাৰক",
  "No registered members yet": "এতিয়াও কোনো সদস্য পঞ্জীয়ন কৰা হোৱা নাই",
  "No donations yet": "এতিয়াও কোনো অনুদান নাই",
  "View all": "সকলো চাওক",
  "Show less": "কমকৈ দেখুৱাওক",
  "No matches": "কোনো মিল পোৱা নগ’ল",
  "Donor records with payments": "ধন দিয়া দাতাৰ তথ্য",
  Donors: "দাতাসকল",
  "Expense entries": "খৰচৰ সংখ্যা",
  "Financial entries": "লেনদেনৰ সংখ্যা",
  "Pay": "জমা",
  "Enable Data Sync to view saved private details": "সংৰক্ষিত ব্যক্তিগত তথ্য চাবলৈ তথ্য ছিংক চালু কৰক",
  "Record payment": "ধন জমা কৰক",
  "All clear": "বাকী নাই",
  Member: "সদস্য",
  All: "সকলো",
  Paid: "পৰিশোধিত",
  Pending: "বাকী",
  Excess: "অতিৰিক্ত",
  Required: "দিবলগীয়া",
  Fee: "বৰঙণি",
  "Actions ▾": "বিকল্প ▾",
  "Record refund": "ধন ঘূৰাই দিয়ক",
  "Classify entry": "শ্ৰেণী নিৰ্ধাৰণ কৰক",
  "Edit Entry": "সালসলনি কৰক",
  "Delete Entry": "মচি পেলাওক",
  "Delete Entry (PIN)": "মচি পেলাওক (PIN)",
  "Confirm deletion": "মচি পেলোৱাটো নিশ্চিত কৰক",
  "Publish Entry": "প্ৰকাশ কৰক",
  "Discard change": "পৰিৱৰ্তন বাতিল কৰক",
  "Download receipt": "ৰচিদ ডাউনলোড কৰক",
  "Download local receipt": "স্থানীয় ৰচিদ ডাউনলোড কৰক",
  "Correction history": "সংশোধনৰ বিৱৰণ",
  "No corrections recorded.": "কোনো সংশোধন নাই।",
  "Add installment": "কিস্তি জমা কৰক",
  "No matching members.": "কোনো সদস্য পোৱা নগ'ল।",
  Deletion: "মচি পেলোৱা",
  "Direct Donation": "পোনপটীয়া অনুদান",
  "Excess Membership Payment": "অতিৰিক্ত সদস্য বৰঙণি",
  "Historical income excluded from totals. Use Actions to delete with a PIN. Only an admin can classify it.":
    "পুৰণি আয় মুঠ হিচাপত ধৰা হোৱা নাই। বিকল্পত গৈ PIN দি মচিব পাৰে। কেৱল প্ৰশাসকে শ্ৰেণী নিৰ্ধাৰণ কৰিব পাৰে।",
  "Classify as": "শ্ৰেণী",
  "New member": "নতুন সদস্য",
  "Member unavailable": "সদস্য পোৱা নগ'ল",
  "New member name (optional)": "নতুন সদস্যৰ নাম (ঐচ্ছিক)",
  "Phone number": "ফোন নম্বৰ",
  "Member name (optional)": "সদস্যৰ নাম (ঐচ্ছিক)",
  "Anonymous donation": "নাম প্ৰকাশ নকৰাকৈ অনুদান",
  Anonymous: "নামবিহীন",
  "Donor name": "দাতাৰ নাম",
  "Address or village": "ঠিকনা বা গাঁও",
  "Collected by": "সংগ্ৰাহকৰ নাম",
  "Expense title": "খৰচৰ শিৰোনাম",
  "Choose a category": "শিতান বাছক",
  "Custom category": "নিজৰ শিতান",
  "Detailed expense reason (optional)": "খৰচৰ সবিশেষ কাৰণ (ঐচ্ছিক)",
  "Paid to": "ধন লওঁতা",
  "Paid by": "ধন দিওঁতা",
  "Receipt image (up to 350 KB)": "ৰচিদৰ ছবি (সৰ্বাধিক ৩৫০ KB)",
  "Expense amount (₹)": "খৰচৰ পৰিমাণ (₹)",
  "Amount received (₹)": "প্ৰাপ্ত ধন (₹)",
  "Total promised (₹)": "প্ৰতিশ্ৰুতি দিয়া মুঠ ধন (₹)",
  "Optional for paid donations": "সম্পূৰ্ণ ধন পালে ঐচ্ছিক",
  "Enter the donor’s name for a pledge.": "প্ৰতিশ্ৰুতি দিয়া দাতাৰ নাম লিখক।",
  "The promised total must cover all payments.":
    "প্ৰতিশ্ৰুত ধন জমা ধনতকৈ কম হ’ব নোৱাৰে।",
  "Payments exceed the promised total.": "জমা ধন প্ৰতিশ্ৰুত ধনতকৈ বেছি।",
  "For a pending donation, enter the donor’s name and total promised. Enter 0 received if unpaid.":
    "বাকী অনুদানৰ বাবে দাতাৰ নাম আৰু প্ৰতিশ্ৰুত মুঠ ধন লিখক। ধন পোৱা নাই যদি প্ৰাপ্ত ধনত ০ লিখক।",
  "Payment history": "পৰিশোধৰ বিৱৰণ",
  "No payments yet": "এতিয়ালৈকে কোনো ধন জমা হোৱা নাই",
  "Payment date": "পৰিশোধৰ তাৰিখ",
  "Donation date": "অনুদানৰ তাৰিখ",
  "Expense date": "খৰচৰ তাৰিখ",
  "Transaction reference": "লেনদেনৰ প্ৰসংগ নম্বৰ",
  Remarks: "মন্তব্য",
  "This will update the official report.": "মূল প্ৰতিবেদন সলনি হ’ব।",
  "Local Only · Saved in this browser.": "কেৱল এই ব্ৰাউজাৰত সংৰক্ষণ হ’ব।",
  "Save and sync": "সংৰক্ষণ আৰু ছিংক কৰক",
  "Save locally": "এই ডিভাইচত ৰাখক",
  "Add Donation": "অনুদান যোগ কৰক",
  "Add Membership": "সদস্যৰ বৰঙণি জমা কৰক",
  "Add Expense": "খৰচ যোগ কৰক",
  "Add Member": "সদস্য যোগ কৰক",
  "Edit Member": "সদস্যৰ তথ্য সলনি কৰক",
  "Edit Membership": "বৰঙণি সলনি কৰক",
  "Edit Donation": "অনুদান সলনি কৰক",
  "Edit Expense": "খৰচ সলনি কৰক",
  "Edit Income": "আয় সলনি কৰক",
  "Only new actions will sync for up to 15 minutes. Saved drafts stay on this device.":
    "১৫ মিনিটলৈকে কেৱল নতুন তথ্য ছিংক হ’ব। আগৰ খচৰা এই ডিভাইচতে থাকিব।",
  "This changes the official report once. Sync will remain off.":
    "মূল প্ৰতিবেদন এবাৰ সলনি হ’ব। ছিংক বন্ধ থাকিব।",
  "Entry deleted. Data Sync is off.": "তথ্য মচা হ'ল। ছিংক বন্ধ আছে।",
  "Entry published. Data Sync is off.": "তথ্য প্ৰকাশ কৰা হ'ল। ছিংক বন্ধ আছে।",
  "Data Sync on. Older drafts remain local.":
    "ছিংক চালু হৈছে। আগৰ খচৰা এই ডিভাইচতে থাকিব।",
  "Data Sync is off. Changes stay on this device.":
    "ছিংক বন্ধ আছে। পৰিৱৰ্তন এই ডিভাইচতে থাকিব।",
  "Saved on this device only.": "কেৱল এই ডিভাইচত সংৰক্ষণ কৰা হ'ল।",
  "Entry deleted from the official report.": "মূল প্ৰতিবেদনৰ পৰা তথ্য মচা হ'ল।",
  "Official report updated.": "মূল প্ৰতিবেদন আপডেট কৰা হ'ল।",
  "Incorrect code. Drafts are still on this device.":
    "ক'ড ভুল। খচৰা এই ডিভাইচতে আছে।",
  "Too many attempts. Try again in 15 minutes.":
    "বহুবাৰ চেষ্টা কৰিলে। ১৫ মিনিটৰ পিছত পুনৰ চেষ্টা কৰক।",
  "Review the existing local change first.":
    "প্ৰথমে এই ডিভাইচত থকা আগৰ পৰিৱৰ্তনটো পৰীক্ষা কৰক।",
  "Turn on Data Sync again to publish.": "প্ৰকাশৰ বাবে পুনৰ ছিংক চালু কৰক।",
  "Entry changed on another device. Refresh and review.":
    "আন ডিভাইচত তথ্য সলনি হৈছে। সতেজ কৰি পৰীক্ষা কৰক।",
  "Refund amount in rupees": "ঘূৰাই দিয়া ধন টকাত লিখক",
  "Discard this local change?": "এই ডিভাইচৰ পৰিৱৰ্তন বাতিল কৰিবনে?",
  "Enter a valid refund up to the payment amount.":
    "জমা ধনৰ সীমাৰ ভিতৰত সঠিক পৰিমাণ লিখক।",
  "Delete member": "সদস্য মচক",
  "This member has payments. Review them in Transaction history before removing the member.":
    "এই সদস্যৰ নামত ধন জমা আছে। সদস্য মচাৰ আগতে লেনদেনৰ বিৱৰণত জমা ধন পৰীক্ষা কৰক।",
  "Reverse the member’s payments before deleting their record.":
    "সদস্য মচাৰ আগতে তেওঁৰ নামত থকা জমা ধন বাতিল কৰক।",
  "Reverse the linked payments before deleting this pledge.":
    "প্ৰতিশ্ৰুতি মচাৰ আগতে ইয়াৰ কিস্তিসমূহ বাতিল কৰক।",
  "Publish the donation pledge first.": "প্ৰথমে অনুদানৰ প্ৰতিশ্ৰুতি প্ৰকাশ কৰক।",
  "Enter a title and category.":
    "শিৰোনাম আৰু শিতান লিখক।",
  "Choose an image smaller than 350 KB.": "৩৫০ KB তকৈ সৰু ছবি বাছক।",
  "Sync expired. Reopen this form to save locally.":
    "ছিংকৰ সময় শেষ হৈছে। স্থানীয়ভাৱে ৰাখিবলৈ ফৰ্মখন পুনৰ খোলক।",
  "Islamic Speakers": "ইছলামিক বক্তাসকল",
  "Speaker Honorarium": "বক্তাৰ মাননি",
  Transportation: "যাতায়াত",
  Stage: "মঞ্চ",
  Pandal: "পেণ্ডেল",
  "Sound System": "শব্দ ব্যৱস্থা",
  Lighting: "পোহৰৰ ব্যৱস্থা",
  Electricity: "বিদ্যুৎ",
  "Generator and Fuel": "জেনেৰেটৰ আৰু ইন্ধন",
  Food: "আহাৰ",
  "Tea and Refreshments": "চাহ আৰু জলপান",
  "Drinking Water": "খোৱাপানী",
  "Posters and Banners": "পোষ্টাৰ আৰু বেনাৰ",
  "Printing and Stationery": "ছপা আৰু লিখন সামগ্ৰী",
  "Donation Receipt Books": "অনুদানৰ ৰচিদ বহী",
  "Administrative Permissions": "প্ৰশাসনিক অনুমতি",
  "Labour Charges": "শ্ৰমিকৰ মজুৰি",
  Cleaning: "চাফাই",
  Miscellaneous: "বিবিধ",
  "Custom Category": "নিজৰ শিতান",
  "UNOFFICIAL · Includes local changes": "খচৰা · স্থানীয় পৰিৱৰ্তনসহ",
  "PRIVATE · Administrator copy": "গোপন · প্ৰশাসকৰ প্ৰতিলিপি",
  "Official · Synchronized records": "মূল প্ৰতিবেদন · ছিংক কৰা তথ্য",
  "KAWADANGA  /  JALSA": "কাৱাদাঙা  /  জলছা",
  "Uttar Kawadanga First Annual Islamic Jalsa":
    "উত্তৰ কাৱাদাঙা প্ৰথম বাৰ্ষিক ইছলামিক জলছা",
  "Jalsa Management Committee": "জলছা পৰিচালনা সমিতি",
  "Uttar Kawadanga, Darrang, Assam": "উত্তৰ কাৱাদাঙা, দৰং, অসম",
  "A   Complete Financial Report": "ক   সম্পূৰ্ণ আৰ্থিক প্ৰতিবেদন",
  "No transactions": "কোনো লেনদেন নাই",
  "B   Executive financial summary": "খ   আৰ্থিক সাৰাংশ",
  "Public donations including excess": "অতিৰিক্ত ধনসহ ৰাইজৰ অনুদান",
  "C   Membership register": "গ   সদস্য পঞ্জী",
  "Collected fees": "সংগৃহীত বৰঙণি",
  "Membership installments": "সদস্যৰ বৰঙণিৰ কিস্তি",
  Date: "তাৰিখ",
  ID: "আইডি",
  Payment: "জমা",
  "D   Donation register": "ঘ   অনুদান পঞ্জী",
  Donor: "দাতা",
  Method: "পদ্ধতি",
  "Source ID": "উৎসৰ আইডি",
  "Total donations": "মুঠ অনুদান",
  "Donation pledges": "অনুদানৰ প্ৰতিশ্ৰুতি",
  Promised: "প্ৰতিশ্ৰুত ধন",
  Received: "প্ৰাপ্ত ধন",
  "E   Expenses by category": "ঙ   শিতান অনুসৰি খৰচ",
  "Expense & category": "খৰচ আৰু শিতান",
  "Detailed reason": "সবিস্তাৰ কাৰণ",
  "Legacy record": "পুৰণি তথ্য",
  "Total expenditure": "মুঠ ব্যয়",
  "F   Category-wise financial summary": "চ   শিতান অনুসৰি আৰ্থিক সাৰাংশ",
  "Direct donations": "পোনপটীয়া অনুদান",
  Spent: "খৰচ",
  "Remaining balance": "অৱশিষ্ট ধন",
  "G   Chronological transaction ledger": "ছ   তাৰিখ অনুসৰি লেনদেনৰ খতিয়ান",
  "Transaction ID": "লেনদেনৰ আইডি",
  Description: "বিৱৰণ",
  Balance: "অৱশিষ্ট",
  "Historical receipts awaiting classification · excluded from totals":
    "শ্ৰেণী নিৰ্ধাৰণ নোহোৱা পুৰণি আয় · মুঠত ধৰা হোৱা নাই",
  "H   Declaration and signatures": "জ   ঘোষণা আৰু স্বাক্ষৰ",
  "The undersigned have reviewed this statement against the supporting records.":
    "তলত স্বাক্ষৰ কৰা ব্যক্তিসকলে সংশ্লিষ্ট নথিৰ সৈতে এই হিচাপ পৰীক্ষা কৰিছে।",
  President: "সভাপতি",
  Secretary: "সম্পাদক",
  "Vice Secretary": "সহকাৰী সম্পাদক",
  Treasurer: "কোষাধ্যক্ষ",
  "Committee Seal": "সমিতিৰ মোহৰ",
  "No records": "কোনো তথ্য নাই",
  Item: "বিষয়",
  "Amount / count": "ধন / সংখ্যা",
  Page: "পৃষ্ঠা",
  Generated: "প্ৰস্তুতৰ সময়",
  "Generated by": "প্ৰস্তুতকৰ্তা",
  Period: "সময়সীমা",
  to: "ৰ পৰা",
  subtotal: "উপমুঠ",
  version: "সংস্কৰণ",
  label: "নাম",
  createdAt: "সৃষ্টিৰ সময়",
  modifiedAt: "সংশোধনৰ সময়",
  createdBy: "সৃষ্টিকৰ্তা",
  modifiedBy: "সংশোধনকাৰী",
  pledgeId: "প্ৰতিশ্ৰুতিৰ আইডি",
  village: "গাঁও",
  phone: "ফোন নম্বৰ",
  collector: "সংগ্ৰাহক",
  reference: "প্ৰসংগ নম্বৰ",
  paidBy: "ধন দিওঁতা",
  paidTo: "ধন লওঁতা",
  reason: "কাৰণ",
  anonymous: "নামবিহীন",
  save: "সংৰক্ষণ",
  delete: "বাতিল",
  Refund: "ধন ঘূৰাই দিয়া",
  Uncategorised: "শিতানহীন",
  "This device": "এই ডিভাইচ",
  "Could not refresh the official report. Your drafts stay on this device.":
    "মূল প্ৰতিবেদন সতেজ কৰিব পৰা নগ'ল। খচৰাবোৰ এই ডিভাইচতে থাকিব।",
  "Cannot read saved drafts. Check browser storage.":
    "খচৰা খুলিব পৰা নগ'ল। ব্ৰাউজাৰৰ সংৰক্ষণ পৰীক্ষা কৰক।",
  "Database unavailable. Refresh and check drafts before retrying.":
    "ডেটাবেছ উপলব্ধ নহয়। পুনৰ চেষ্টা কৰাৰ আগতে সতেজ কৰি খচৰা পৰীক্ষা কৰক।",
  "Payments exceed the promised amount. Refresh and review the balance.":
    "জমা ধন প্ৰতিশ্ৰুত ধনতকৈ বেছি। সতেজ কৰি বাকী ধন পৰীক্ষা কৰক।",
  "Remove linked installments first.": "প্ৰথমে সংলগ্ন কিস্তিসমূহ আঁতৰাওক।",
  "Remove linked donor payments first.": "প্ৰথমে দাতাৰ সংলগ্ন জমাসমূহ আঁতৰাওক।",
  "Sync disabled locally. Server permission will expire automatically.":
    "এই ডিভাইচত ছিংক বন্ধ হৈছে। ছাৰ্ভাৰৰ অনুমতি স্বয়ংক্ৰিয়ভাৱে শেষ হ’ব।",
  "Enable Data Sync again to view this receipt.":
    "ৰচিদ চাবলৈ পুনৰ ছিংক চালু কৰক।",
  "Request failed. Please retry.": "অনুৰোধ সফল নহ’ল। পুনৰ চেষ্টা কৰক।",
  Microphone: "মাইক্ৰ’ফোন",
  pledge: "প্ৰতিশ্ৰুত ধন",
  kind: "প্ৰকাৰ",
  amount: "পৰিমাণ",
  paid: "পৰিশোধিত",
  fee: "বৰঙণি",
  pending: "বাকী",
  excess: "অতিৰিক্ত",
  balance: "অৱশিষ্ট",
  member: "সদস্য",
  category: "শিতান",
  status: "স্থিতি",
  remarks: "মন্তব্য",
  date: "তাৰিখ",
  method: "পদ্ধতি",
  "source id": "উৎসৰ আইডি",
  id: "আইডি",
};

// Only interface labels are translated. Form values and user records stay canonical.
const languagePicker = /** @type {HTMLSelectElement} */ (
  document.getElementById("language")
);
const isAssamese = () => languagePicker.value === "as";
function tr(label) {
  return isAssamese() && Object.hasOwn(assameseLabels, label)
    ? assameseLabels[label]
    : label;
}
const applyLanguage = (() => {
  // The old key also stored the automatic English default on every visit.
  const key = "kawadanga.languageChoice";
  languagePicker.value = "as";
  try {
    if (localStorage.getItem(key) === "en") languagePicker.value = "en";
  } catch {
    /* The picker still works when storage is disabled. */
  }
  const title = document.title;
  const updates = [];
  // Capture the static template before any ledger data is inserted.
  for (const el of document.body.querySelectorAll("*")) {
    if (el.closest("#language")) continue;
    // Options without explicit values would otherwise submit the translated label.
    if (el instanceof HTMLOptionElement && !el.hasAttribute("value"))
      el.value = el.textContent.trim();
    for (const child of el.childNodes) {
      if (child.nodeType !== Node.TEXT_NODE) continue;
      const original = child.textContent;
      const label = original.trim();
      if (label)
        updates.push(() => {
          child.textContent = original.replace(label, tr(label));
        });
    }
    for (const attr of ["aria-label", "placeholder"]) {
      const original = el.getAttribute(attr);
      if (original) updates.push(() => el.setAttribute(attr, tr(original)));
    }
  }
  return (remember = true) => {
    document.documentElement.lang = languagePicker.value;
    document.title = tr(title);
    updates.forEach((update) => update());
    if (!remember) return;
    try {
      localStorage.setItem(key, languagePicker.value);
    } catch {
      /* Session only. */
    }
  };
})();
applyLanguage(false);
