import asyncio
import unittest
from unittest.mock import patch

from db import database
import server


class FakeConnection:
    def __init__(self, rows=None):
        self.rows = rows or []
        self.executions = []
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


class NotionChapterDateTests(unittest.TestCase):
    def test_notion_sync_persists_created_time_without_changing_last_edited_position(self):
        connection = FakeConnection()
        with patch.object(database, "get_connection", return_value=connection):
            database.save_notion_sync(
                "page-id",
                "Class note",
                "hash",
                "notes",
                "2026-12-01T10:00:00.000Z",
                created_time="2026-11-30T09:00:00.000Z",
            )

        query, params = connection.executions[0]
        self.assertIn("created_time", query)
        self.assertEqual(params, (
            "page-id",
            "Class note",
            "hash",
            "notes",
            "2026-11-30T09:00:00.000Z",
            "2026-12-01T10:00:00.000Z",
        ))
        self.assertTrue(connection.closed)

    def test_roadmap_query_includes_notion_dates_for_uncompleted_chapters(self):
        connection = FakeConnection(rows=[{
            "id": 3,
            "unit_number": 2,
            "unit_type": "DAILY",
            "title": "Unit 02",
            "created_at": "2026-11-30T09:00:00Z",
            "notion_created_time": "2026-11-20T09:00:00.000Z",
            "notion_last_edited_time": "2026-12-01T10:00:00.000Z",
            "is_completed": False,
            "best_accuracy": 0,
        }])
        database.CACHE.invalidate("roadmap:91")

        with patch.object(database, "get_connection", return_value=connection):
            roadmap = database.get_user_roadmap(91)

        query, params = connection.executions[0]
        self.assertIn("LEFT JOIN notion_sync_state", query)
        self.assertIn("ns.created_time AS notion_created_time", query)
        self.assertEqual(params, (91,))
        self.assertEqual(roadmap[0]["notion_created_time"], "2026-11-20T09:00:00.000Z")
        self.assertTrue(connection.closed)

    def test_roadmap_endpoint_leaves_every_chapter_unlocked(self):
        unit = {
            "id": 3,
            "unit_number": 2,
            "unit_type": "DAILY",
            "title": "Unit 02",
            "created_at": "2026-11-30T09:00:00Z",
            "notion_created_time": "2026-11-20T09:00:00.000Z",
            "notion_last_edited_time": None,
            "is_completed": False,
            "best_accuracy": 0,
        }

        with patch.object(server, "require_user", return_value={"id": 91}), patch.object(
            server, "get_user_roadmap", return_value=[unit]
        ):
            result = asyncio.run(server.get_roadmap(None))

        self.assertFalse(result["roadmap"][0]["is_locked"])
        self.assertEqual(result["roadmap"][0]["notion_created_time"], unit["notion_created_time"])


if __name__ == "__main__":
    unittest.main()
