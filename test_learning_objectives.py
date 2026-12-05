import unittest

from agents.curriculum_agent import DailyUnit, LearningObjective


class LearningObjectiveSchemaTests(unittest.TestCase):
    def test_old_unit_payload_without_objectives_still_validates(self):
        unit = DailyUnit.model_validate({
            "unit_number": 1,
            "unit_title": "Unit 01",
            "focus_summary": "Greetings",
            "study_cards": [],
            "exercises": [],
        })

        self.assertEqual(unit.learning_objectives, [])

    def test_objective_schema_carries_observable_curriculum_metadata(self):
        objective = LearningObjective.model_validate({
            "objective_id": "U01_O1",
            "title": "Greet a teacher",
            "description": "Use a polite greeting in context.",
            "target_vocabulary": ["こんにちは"],
            "target_grammar": [],
            "expected_learner_ability": "Choose a suitable greeting.",
            "difficulty": "BEGINNER",
            "completion_criteria": ["Uses a suitable greeting without a model."],
        })

        self.assertEqual(objective.objective_id, "U01_O1")
        self.assertEqual(objective.completion_criteria[0], "Uses a suitable greeting without a model.")


if __name__ == "__main__":
    unittest.main()
