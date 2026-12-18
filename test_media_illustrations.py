import unittest
from unittest.mock import Mock, patch

from agents.media_agent import MediaEnricherAgent, _is_relevant_commons_result


def commons_response(license_name, artist):
    return {
        "query": {
            "pages": {
                "1": {
                    "title": "File:Coffee cup.jpg",
                    "imageinfo": [{
                        "thumburl": "https://upload.wikimedia.org/coffee-thumb.jpg",
                        "descriptionurl": "https://commons.wikimedia.org/wiki/File:Coffee_cup.jpg",
                        "extmetadata": {
                            "LicenseShortName": {"value": license_name},
                            "Artist": {"value": artist},
                        },
                    }],
                }
            }
        }
    }


class TestMediaIllustrations(unittest.TestCase):
    @patch("agents.media_agent.requests.get")
    def test_resolves_free_image_and_keeps_attribution(self, get):
        response = Mock()
        response.json.return_value = commons_response(
            "CC BY-SA 4.0",
            '<a href="https://example.com">A. Artist</a>',
        )
        get.return_value = response
        agent = MediaEnricherAgent()

        illustration = agent.resolve_illustration("coffee")

        self.assertEqual(illustration["illustration_url"], "https://upload.wikimedia.org/coffee-thumb.jpg")
        self.assertEqual(illustration["illustration_source_url"], "https://commons.wikimedia.org/wiki/File:Coffee_cup.jpg")
        self.assertIn("A. Artist", illustration["illustration_attribution"])
        self.assertIn("CC BY-SA 4.0", illustration["illustration_attribution"])
        self.assertNotIn("<a", illustration["illustration_attribution"])

    @patch("agents.media_agent.requests.get")
    def test_skips_non_free_images(self, get):
        response = Mock()
        response.json.return_value = commons_response("CC BY-NC 4.0", "A. Artist")
        get.return_value = response

        self.assertEqual(MediaEnricherAgent().resolve_illustration("coffee"), {})

    @patch("agents.media_agent.requests.get")
    def test_caches_illustration_lookups(self, get):
        response = Mock()
        response.json.return_value = commons_response("CC0", "A. Artist")
        get.return_value = response
        agent = MediaEnricherAgent()

        agent.resolve_illustration("coffee")
        agent.resolve_illustration("Coffee")

        get.assert_called_once()

    def test_relevance_uses_whole_words_not_substrings(self):
        self.assertFalse(_is_relevant_commons_result("cat animal", "education catalog"))
        self.assertTrue(_is_relevant_commons_result("cat animal", "A cat in a garden"))


if __name__ == "__main__":
    unittest.main()
