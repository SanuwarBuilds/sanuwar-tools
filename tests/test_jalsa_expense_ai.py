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


@patch.dict(os.environ, GEMINI_API_KEY="")
@patch("jalsa.expense_ai.cloudflare.available", return_value=True)
@patch("jalsa.expense_ai.requests.post")
class ExpenseDescriptionTest(unittest.TestCase):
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
