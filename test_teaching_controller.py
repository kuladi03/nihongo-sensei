import unittest

from agents.teaching_controller import TeachingController, TeachingState, TurnEvaluation
from live_sensei import SessionState


def objective(objective_id, title):
    return {
        "objective_id": objective_id,
        "title": title,
        "description": f"Practice {title.lower()}.",
        "target_vocabulary": [],
        "target_grammar": [],
        "expected_learner_ability": title,
        "difficulty": "BEGINNER",
        "completion_criteria": [f"Demonstrates {title.lower()}."],
    }


class TeachingControllerTests(unittest.TestCase):
    def setUp(self):
        self.controller = TeachingController([
            objective("U1_O1", "Introduce yourself"),
            objective("U1_O2", "Ask a name"),
        ])

    def test_start_moves_into_teaching_and_success_advances_objective(self):
        self.assertEqual(self.controller.start()["state"], TeachingState.TEACHING.value)

        result = self.controller.record_evaluation(
            "turn-1",
            TurnEvaluation(verdict="correct", objective_completed=True),
        )

        self.assertTrue(result["objective_completed"])
        self.assertEqual(result["snapshot"]["state"], TeachingState.NEXT_OBJECTIVE.value)
        self.assertEqual(result["snapshot"]["current_objective"]["objective_id"], "U1_O2")
        self.assertEqual(result["snapshot"]["completed_count"], 1)

    def test_lesson_completion_requires_all_objectives_and_review(self):
        self.controller.start()
        self.controller.record_evaluation(
            "turn-1",
            TurnEvaluation(verdict="correct", objective_completed=True),
        )
        with self.assertRaises(ValueError):
            self.controller.complete_lesson()

        self.controller.record_evaluation(
            "turn-2",
            TurnEvaluation(verdict="correct", objective_completed=True),
        )
        self.assertEqual(self.controller.snapshot()["state"], TeachingState.LESSON_REVIEW.value)
        self.assertEqual(self.controller.complete_lesson()["state"], TeachingState.COMPLETED.value)

    def test_completed_objectives_are_preserved_across_sessions(self):
        controller = TeachingController(
            [objective("U1_O1", "Introduce yourself"), objective("U1_O2", "Ask a name")],
            completed_objective_ids=["U1_O1"],
        )

        snapshot = controller.snapshot()
        self.assertEqual(snapshot["completed_count"], 1)
        self.assertEqual(snapshot["current_objective"]["objective_id"], "U1_O2")

    def test_interruption_preserves_lesson_state(self):
        self.controller.start()
        before = self.controller.snapshot()

        after = self.controller.interrupt()

        self.assertEqual(after, before)

    def test_mistake_retries_then_tracks_successful_retry(self):
        self.controller.start()
        failed = self.controller.record_evaluation(
            "turn-1",
            TurnEvaluation(
                verdict="incorrect",
                mistake_category="grammar",
                corrected_expression="私は学生です。",
                explanation="Use は as the topic marker.",
                retry_recommended=True,
            ),
        )
        self.assertEqual(failed["snapshot"]["state"], TeachingState.RETRY.value)

        retried = self.controller.record_evaluation(
            "turn-2",
            TurnEvaluation(verdict="correct", objective_completed=True),
        )
        self.assertTrue(retried["objective_completed"])
        self.assertEqual(retried["snapshot"]["completed_count"], 1)

    def test_incomplete_answer_requests_retry_without_claiming_pronunciation_score(self):
        self.controller.start()
        result = self.controller.record_evaluation(
            "incomplete-turn",
            TurnEvaluation(verdict="incomplete", retry_recommended=True),
        )

        self.assertEqual(result["snapshot"]["state"], TeachingState.RETRY.value)
        self.assertFalse(result["objective_completed"])
        with self.assertRaises(ValueError):
            TurnEvaluation(verdict="correct", mistake_category="pronunciation")

    def test_duplicate_turn_does_not_advance_twice(self):
        self.controller.start()
        evaluation = TurnEvaluation(verdict="correct", objective_completed=True)
        first = self.controller.record_evaluation("turn-1", evaluation)
        duplicate = self.controller.record_evaluation("turn-1", evaluation)

        self.assertFalse(first["duplicate"])
        self.assertTrue(duplicate["duplicate"])
        self.assertEqual(self.controller.snapshot()["completed_count"], 1)

    def test_invalid_transitions_and_objectives_are_rejected(self):
        with self.assertRaises(ValueError):
            self.controller._transition(TeachingState.COMPLETED)
        with self.assertRaises(ValueError):
            TeachingController([objective("U1_O1", "First"), objective("U1_O1", "Duplicate")])
        with self.assertRaises(ValueError):
            self.controller.record_evaluation(
                "invalid",
                TurnEvaluation(verdict="incorrect", objective_completed=True),
            )

    def test_evaluation_categories_and_valid_alternative_are_supported(self):
        for category in ("grammar", "vocabulary", "conjugation", "context", "politeness", "spelling"):
            evaluation = TurnEvaluation(verdict="incorrect", mistake_category=category)
            self.assertEqual(evaluation.mistake_category, category)

        self.controller.start()
        accepted_alternative = self.controller.record_evaluation(
            "alternative",
            TurnEvaluation(verdict="correct", objective_completed=True),
        )
        self.assertTrue(accepted_alternative["objective_completed"])

    def test_legacy_unit_without_objectives_remains_unstructured(self):
        controller = TeachingController([])
        self.assertEqual(controller.snapshot()["total_count"], 0)
        self.assertEqual(controller.start()["state"], TeachingState.INTRODUCTION.value)
        with self.assertRaises(ValueError):
            controller.complete_lesson()

    def test_retry_limit_defers_objective_without_marking_it_complete(self):
        controller = TeachingController(
            [objective("U1_O1", "Introduce yourself"), objective("U1_O2", "Ask a name")],
            max_retries=1,
        )
        controller.start()
        controller.record_evaluation(
            "turn-1",
            TurnEvaluation(verdict="incorrect", retry_recommended=True),
        )
        result = controller.record_evaluation(
            "turn-2",
            TurnEvaluation(verdict="incorrect", retry_recommended=True),
        )

        self.assertEqual(result["snapshot"]["state"], TeachingState.NEXT_OBJECTIVE.value)
        self.assertEqual(result["snapshot"]["completed_count"], 0)
        self.assertEqual(result["snapshot"]["current_objective"]["objective_id"], "U1_O2")

    def test_duplicate_evaluation_is_not_queued_for_a_pending_audio_transcript(self):
        state = SessionState(
            user={},
            base_prompt="",
            learning_objectives=[objective("U1_O1", "Introduce yourself")],
        )
        state.audio_turn_in_progress = True
        evaluation = TurnEvaluation(verdict="correct").model_dump()

        self.assertEqual(state.queue_turn_evaluation(evaluation), [])
        with self.assertRaisesRegex(ValueError, "already queued"):
            state.queue_turn_evaluation(evaluation)


if __name__ == "__main__":
    unittest.main()
