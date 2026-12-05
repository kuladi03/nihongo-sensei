import json
import unittest
from unittest.mock import patch

from db import database


class FakeConnection:
    def __init__(self, rows=None):
        self.rows = rows or []
        self.executions = []
        self.rowcount = 1
        self.closed = False

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def cursor(self):
        return self

    def execute(self, query, params=None):
        self.executions.append((query, params))

    def fetchall(self):
        return self.rows

    def close(self):
        self.closed = True


class LiveEvaluationPersistenceTests(unittest.TestCase):
    def test_evaluations_are_inserted_idempotently_without_audio(self):
        connection = FakeConnection()
        record = {
            "session_id": "session-a",
            "turn_id": "turn-a",
            "unit_number": 2,
            "objective_id": "U02_O1",
            "objective_title": "Ask a name",
            "learner_expression": "なまえはなんですか。",
            "evaluation": {
                "verdict": "correct",
                "mistake_category": None,
                "corrected_expression": "",
                "explanation": "",
            },
            "retry_outcome": "objective_completed",
            "objective_completed": True,
            "snapshot": {"state": "NEXT_OBJECTIVE"},
        }

        with patch.object(database, "get_connection", return_value=connection):
            inserted = database.save_live_session_turn_evaluations(
                session_id=14,
                user_id=9,
                unit_number=2,
                evaluations=[record],
            )

        self.assertEqual(inserted, 1)
        query, params = connection.executions[0]
        self.assertIn("ON CONFLICT (session_id, turn_id) DO NOTHING", query)
        self.assertEqual(params[0:5], (14, 9, 2, "U02_O1", "turn-a"))
        self.assertEqual(json.loads(params[-1])["learner_expression"], "なまえはなんですか。")
        self.assertNotIn("audio", params[-1].lower())
        self.assertTrue(connection.closed)

    def test_completed_objective_lookup_is_user_and_unit_scoped(self):
        connection = FakeConnection(rows=[{"objective_id": "U02_O1"}])

        with patch.object(database, "get_connection", return_value=connection):
            completed = database.get_user_completed_objective_ids(user_id=9, unit_number=2)

        self.assertEqual(completed, ["U02_O1"])
        query, params = connection.executions[0]
        self.assertIn("objective_completed = TRUE", query)
        self.assertEqual(params, (9, 2))
        self.assertTrue(connection.closed)

    def test_recent_evaluations_support_an_unfiltered_unit_query(self):
        connection = FakeConnection()

        with patch.object(database, "get_connection", return_value=connection):
            evaluations = database.get_user_recent_live_evaluations(user_id=9)

        self.assertEqual(evaluations, [])
        query, params = connection.executions[0]
        self.assertIn("%s::INTEGER IS NULL OR unit_number = %s", query)
        self.assertEqual(params, (9, None, None, 20))
        self.assertTrue(connection.closed)

    def test_exact_vocabulary_evaluation_reuses_sm2_and_other_errors_do_not_grade_items(self):
        connection = FakeConnection(rows=[{
            "id": 31,
            "ease_factor": 2.5,
            "interval_days": 1,
            "repetitions": 0,
            "wrong_count": 0,
        }])

        with patch.object(database, "get_connection", return_value=connection):
            updated = database.update_live_vocab_mastery_from_evaluation(
                user_id=9,
                unit_number=2,
                learner_expression="こんにちは",
                verdict="correct",
                mistake_category=None,
            )

        self.assertEqual(updated, 1)
        self.assertIn("m.japanese = %s OR m.kana_only = %s", connection.executions[0][0])
        self.assertIn("user_mastery", connection.executions[1][0])
        self.assertEqual(connection.executions[1][1][0:2], (9, 31))
        self.assertTrue(connection.closed)

        with patch.object(database, "get_connection") as get_connection:
            ignored = database.update_live_vocab_mastery_from_evaluation(
                user_id=9,
                unit_number=2,
                learner_expression="私は学生です。",
                verdict="incorrect",
                mistake_category="grammar",
            )

        self.assertEqual(ignored, 0)
        get_connection.assert_not_called()


if __name__ == "__main__":
    unittest.main()
