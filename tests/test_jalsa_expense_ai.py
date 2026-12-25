import json
import os
import unittest
from unittest.mock import Mock, patch

import requests

from jalsa import expense_ai
from jalsa.ledger import Problem

FACTS = {
    "purpose": "Fire Brigade Permission",
    "category": "Transport",
    "location": "Mangaldai",
    "paidBy": "Mohibul",
    "amount": 20000,
}
DRAFT = {
    "en": {
        "sentence": "{paidBy} spent {amount} on travel to {location} for {purpose}."
    },
    "as": {
        "sentence": "{location}লৈ {purpose}ৰ বাবে যাতায়াতত {amount} খৰচ কৰা হয়। ধন দিওঁতা: {paidBy}।",
        "paidBy": "মহিবুল",
        "location": "মঙলদৈ",
        "purpose": "অগ্নিনিৰ্বাপক বাহিনীৰ অনুমতি",
    },
}


@patch.dict(os.environ, GEMINI_API_KEY="", GROQ_API_KEY="")
@patch("jalsa.expense_ai.cloudflare.available", return_value=True)
@patch("jalsa.expense_ai.requests.post")
class ExpenseDescriptionTest(unittest.TestCase):
    def test_hinglish_titles_without_amount_or_category(self, post, available):
        os.environ["GROQ_API_KEY"] = "dummy"
        titles = {
            "as": {"title": "সভাৰ বাবে চাহ আৰু বিস্কুটৰ খৰচ"},
            "en": {"title": "Tea and Biscuits for the Meeting"},
        }
        post.return_value.status_code = 200
        post.return_value.json.return_value = {
            "choices": [
                {"finish_reason": "stop", "message": {"content": json.dumps(titles)}}
            ]
        }
        result = expense_ai.generate(
            {"mode": "titles", "purpose": "meeting chai biscuit"}
        )
        self.assertEqual(
            result,
            {
                "titleAs": titles["as"]["title"],
                "titleEn": titles["en"]["title"],
                "provider": "Groq",
            },
        )
        post.assert_called_once()
        body = post.call_args.kwargs["json"]
        self.assertNotIn("paidBy", body["messages"][1]["content"])
        self.assertEqual(
            body["response_format"]["json_schema"]["schema"]["properties"]["as"][
                "required"
            ],
            ["title"],
        )

    def test_combined_output_uses_one_request(self, post, available):
        os.environ["GEMINI_API_KEY"] = "dummy"
        raw = {
            "en": dict(DRAFT["en"], title="Fire Brigade Permission in Mangaldai"),
            "as": dict(DRAFT["as"], title="মঙলদৈত অগ্নিনিৰ্বাপক বাহিনীৰ অনুমতি"),
        }
        post.return_value.status_code = 200
        post.return_value.json.return_value = {
            "candidates": [
                {
                    "finishReason": "STOP",
                    "content": {"parts": [{"text": json.dumps(raw)}]},
                }
            ]
        }
        result = expense_ai.generate(dict(FACTS, mode="both"))
        self.assertEqual(result["titleAs"], raw["as"]["title"])
        self.assertEqual(result["titleEn"], raw["en"]["title"])
        self.assertIn("₹২০০", result["descriptionAs"])
        self.assertIn("Mohibul", result["descriptionEn"])
        self.assertNotIn("Mohibul", json.dumps(post.call_args.kwargs["json"]))
        post.assert_called_once()

    def test_reject_empty_input_and_invalid_generated_title(self, post, available):
        for body in [
            {"mode": "titles", "purpose": " "},
            {"mode": "both", "purpose": "tea"},
            {"mode": "invalid"},
        ]:
            with self.assertRaises(Problem):
                expense_ai.generate(body)
        post.assert_not_called()
        post.return_value.status_code = 200
        for title in ["", "Tea", "চাহ ₹৫০০", "খৰচ ৩", "चाय", "খৰচ" * 40, "{amount} খৰচ"]:
            post.return_value.json.return_value = {
                "result": {"response": {"as": {"title": title}, "en": {"title": "Tea"}}}
            }
            with self.assertRaises(Problem):
                expense_ai.generate({"mode": "titles", "purpose": "chai"})

    def test_transport_place_only_and_reopening_saved_title(self, post, available):
        os.environ["GROQ_API_KEY"] = "dummy"
        raw = {
            "en": {
                "location": "Guwahati",
                "sentence": "{paidBy} paid {amount} to cover transportation expenses for travel associated with {location}.",
            },
            "as": {
                "location": "গুৱাহাটী",
                "sentence": "{location}ৰ সৈতে জড়িত যাতায়াতৰ খৰচ বাবদ মুঠ {amount} পৰিশোধ কৰা হয়। এই ধন পৰিশোধ কৰে {paidBy}।",
            },
        }
        post.return_value.status_code = 200
        post.return_value.json.return_value = {
            "choices": [
                {"finish_reason": "stop", "message": {"content": json.dumps(raw)}}
            ]
        }
        for title in ("", "Guwahati", " guwahati "):
            result = expense_ai.generate(
                {
                    "purpose": title,
                    "location": "Guwahati",
                    "category": "Transport",
                    "paidBy": "XYZ",
                    "amount": 20000,
                }
            )
            self.assertEqual(result["descriptionEn"].count("Guwahati"), 1)
            self.assertIn("গুৱাহাটী", result["descriptionAs"])
            self.assertIn("₹২০০", result["descriptionAs"])
            self.assertIn("XYZ", result["descriptionEn"])
            body = post.call_args.kwargs["json"]
            self.assertNotIn("purpose", json.loads(body["messages"][1]["content"]))
            self.assertNotIn("XYZ", json.dumps(body))
            self.assertEqual(
                body["response_format"]["json_schema"]["schema"]["properties"]["as"][
                    "required"
                ],
                ["sentence", "location"],
            )

    def test_short_input_needs_full_sentence(self, post, available):
        facts = {"purpose": "bus fare", "category": "Transport", "amount": 10000}
        with self.assertRaises(ValueError):
            expense_ai.render({"sentence": "Travel {purpose} {amount}"}, facts, "en")
        self.assertEqual(
            expense_ai.render(
                {"sentence": "The payment of {amount} covered the {purpose}."},
                facts,
                "en",
            ),
            "The payment of ₹100 covered the bus fare.",
        )

    def test_groq_strict_bilingual_drafts(self, post, available):
        os.environ.update(GROQ_API_KEY="groq-test", GEMINI_API_KEY="gemini-test")
        raw = {
            "en": {
                "sentence": "{paidBy} spent {amount} on {purpose}.",
                "purpose": "bus fare paid via UPI",
            },
            "as": {
                "sentence": "{purpose}ৰ বাবে {amount} খৰচ কৰা হয়। ধন দিওঁতা: {paidBy}।",
                "purpose": "UPI-ৰে বাছৰ ভাড়া",
            },
        }
        post.return_value.status_code = 200
        post.return_value.json.return_value = {
            "choices": [
                {"finish_reason": "stop", "message": {"content": json.dumps(raw)}}
            ]
        }
        result = expense_ai.generate(
            {
                "amount": 23456,
                "category": "Transport",
                "purpose": "UPI se bus ka kiraya",
                "paidBy": "First, Second",
                "preferGroq": True,
            }
        )
        self.assertEqual(result["provider"], "Groq")
        self.assertEqual(
            result["descriptionEn"],
            "First, Second spent ₹234.56 on bus fare paid via UPI.",
        )
        self.assertIn("ইউপিআই", result["descriptionAs"])
        self.assertIn("₹২৩৪.৫৬", result["descriptionAs"])
        post.assert_called_once()
        self.assertIn("api.groq.com", post.call_args.args[0])
        self.assertEqual(
            post.call_args.kwargs["headers"], {"Authorization": "Bearer groq-test"}
        )
        data = post.call_args.kwargs["json"]
        fmt = data["response_format"]["json_schema"]
        self.assertTrue(fmt["strict"])
        self.assertFalse(fmt["schema"]["additionalProperties"])
        self.assertEqual(
            fmt["schema"]["properties"]["as"]["required"], ["sentence", "purpose"]
        )
        for private in [
            "First",
            "Second",
            "23456",
            "groq-test",
            "gemini-test",
            "preferGroq",
        ]:
            self.assertNotIn(private, json.dumps(data))

    def test_gemini_then_groq_then_cloudflare(self, post, available):
        os.environ.update(GROQ_API_KEY="groq-test", GEMINI_API_KEY="gemini-test")
        partial = Mock(status_code=200)
        partial.json.return_value = {
            "choices": [
                {"finish_reason": "length", "message": {"content": json.dumps(DRAFT)}}
            ]
        }
        fallback = Mock(status_code=200)
        fallback.json.return_value = {"result": {"response": DRAFT}}
        post.side_effect = [requests.Timeout(), partial, fallback]
        self.assertEqual(expense_ai.generate(FACTS)["provider"], "Cloudflare")
        self.assertEqual(
            [call.args[0].split("/")[2] for call in post.call_args_list],
            ["generativelanguage.googleapis.com", "api.groq.com", "api.cloudflare.com"],
        )
        self.assertNotIn("groq-test", str(post.call_args))

    def test_groq_after_quota_limit(self, post, available):
        os.environ.update(GROQ_API_KEY="groq-test", GEMINI_API_KEY="gemini-test")
        response = Mock(status_code=200)
        response.json.return_value = {
            "choices": [
                {"finish_reason": "stop", "message": {"content": json.dumps(DRAFT)}}
            ]
        }
        post.side_effect = [Mock(status_code=429), response]
        self.assertEqual(expense_ai.generate(FACTS)["provider"], "Groq")
        self.assertEqual(post.call_count, 2)

    def test_groq_timeout_and_bad_preference(self, post, available):
        os.environ["GROQ_API_KEY"] = "groq-test"
        available.return_value = False
        with self.assertRaises(Problem):
            expense_ai.generate(dict(FACTS, preferGroq="true"))
        post.assert_not_called()
        post.side_effect = requests.Timeout()
        with self.assertRaises(Problem) as caught:
            expense_ai.generate(FACTS)
        self.assertEqual(caught.exception.status, 504)

    def test_gemini_preferred_and_private(self, post, available):
        os.environ["GEMINI_API_KEY"] = "dummy-key"
        post.return_value.status_code = 200
        post.return_value.json.return_value = {
            "candidates": [
                {
                    "finishReason": "STOP",
                    "content": {"parts": [{"text": json.dumps(DRAFT)}]},
                }
            ]
        }
        result = expense_ai.generate(FACTS)
        post.assert_called_once()
        self.assertIn("generativelanguage.googleapis.com", post.call_args.args[0])
        self.assertNotIn("dummy-key", post.call_args.args[0])
        self.assertEqual(
            post.call_args.kwargs["headers"]["x-goog-api-key"], "dummy-key"
        )
        body = post.call_args.kwargs["json"]
        self.assertNotIn("Mohibul", json.dumps(body))
        self.assertNotIn("20000", json.dumps(body))
        self.assertIn("Mohibul", result["descriptionAs"])
        self.assertIn("₹২০০", result["descriptionAs"])

    def test_gemini_failure_falls_back_once(self, post, available):
        os.environ["GEMINI_API_KEY"] = "dummy-key"
        fallback = Mock(status_code=200)
        fallback.json.return_value = {"result": {"response": DRAFT}}
        for failure in [
            requests.Timeout(),
            Mock(status_code=429),
            Mock(status_code=200, json=dict),
        ]:
            post.reset_mock()
            post.side_effect = [failure, fallback]
            result = expense_ai.generate(FACTS)
            self.assertEqual(post.call_count, 2)
            self.assertIn("₹200", result["descriptionEn"])
            self.assertIn("api.cloudflare.com", post.call_args.args[0])
            self.assertNotIn("Mohibul", json.dumps(post.call_args.kwargs["json"]))
            self.assertNotIn("x-goog-api-key", post.call_args.kwargs["headers"])

    def test_exact_money_and_names(self, post, available):
        post.return_value.status_code = 200
        post.return_value.json.return_value = {
            "result": {"response": json.dumps(DRAFT)}
        }
        result = expense_ai.generate(dict(FACTS, amount=20005))
        self.assertEqual(
            result["descriptionEn"],
            "Mohibul spent ₹200.05 on travel to Mangaldai for Fire Brigade Permission.",
        )
        self.assertIn("₹২০০.০৫", result["descriptionAs"])
        self.assertIn("মঙলদৈলৈ", result["descriptionAs"])
        self.assertNotIn(
            "20005", post.call_args.kwargs["json"]["messages"][1]["content"]
        )

    def test_assamese_source_names_stay_intact(self, post, available):
        post.return_value.status_code = 200
        facts = dict(
            FACTS, paidBy="মহিবুল", location="মঙলদৈ", purpose="অগ্নিনিৰ্বাপক বাহিনীৰ অনুমতি"
        )
        en = dict(
            DRAFT["en"],
            paidBy="Mohibul",
            location="Mangaldai",
            purpose="Fire Brigade permission",
        )
        translated = {"as": dict(DRAFT["as"], paidBy="ভুল", location="ভুল"), "en": en}
        post.return_value.json.return_value = {"result": {"response": translated}}
        draft = expense_ai.generate(facts)
        self.assertIn("মহিবুল", draft["descriptionAs"])
        self.assertIn("মঙলদৈ", draft["descriptionAs"])
        self.assertIn("মহিবুল", draft["descriptionEn"])

    def test_only_category_and_amount(self, post, available):
        post.return_value.status_code = 200
        result = {
            "en": {"sentence": "Food expenses totalled {amount}."},
            "as": {"sentence": "আহাৰৰ বাবে {amount} খৰচ হ’ল।"},
        }
        post.return_value.json.return_value = {
            "choices": [{"message": {"content": json.dumps(result)}}]
        }
        draft = expense_ai.generate({"category": "Food", "amount": 1})
        self.assertIn("₹০.০১", draft["descriptionAs"])
        self.assertEqual(draft["descriptionEn"], "Food expenses totalled ₹0.01.")

    def test_reject_bad_inputs_before_contacting_provider(self, post, available):
        for change in (
            {"amount": True},
            {"amount": -1},
            {"remarks": "secret"},
            {"category": " "},
            {"location": "x" * 101},
        ):
            with self.assertRaises(Problem):
                expense_ai.generate(dict(FACTS, **change))
        post.assert_not_called()

    def test_bad_outputs_never_return_partial_drafts(self, post, available):
        post.return_value.status_code = 200
        for change in (
            "₹300",
            "{amount} {amount}",
            "Hindi खर्च {amount}",
            "Paid {amount}",
        ):
            bad = dict(DRAFT["as"], sentence="{paidBy} {location} {purpose} " + change)
            post.return_value.json.return_value = {
                "result": {"response": dict(DRAFT, **{"as": bad})}
            }
            with self.assertRaises(Problem):
                expense_ai.generate(FACTS)
        post.side_effect = requests.Timeout("upstream details")
        with self.assertRaisesRegex(Problem, "^AI unavailable$"):
            expense_ai.generate(FACTS)
