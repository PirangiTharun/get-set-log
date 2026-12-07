"""Offline regression tests for the Lambda shipped in the Pages template."""
import datetime as dt
import json
import sys
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import Mock, patch


def response(text):
    return {"stopReason":"end_turn","output":{"message":{"content":[{"text":text}]}}}


class ReportTests(unittest.TestCase):
    def setUp(self):
        root = Path(__file__).resolve().parents[1]
        stack = json.loads((root/"dist/setform-stack.json").read_text(encoding="utf-8"))
        code = stack["Resources"]["ReportFunction"]["Properties"]["Code"]["ZipFile"]
        self.assertEqual(code, "\n\n".join((root/"aws"/name).read_text(encoding="utf-8")
                                         for name in ("report_format.py","reports.py")))
        self.fn = {}
        with patch.dict(sys.modules, {"boto3":Mock(),"botocore.exceptions":Mock(ClientError=Exception)}):
            exec(compile(code,"index.py","exec"),self.fn)
        self.model = Mock()
        self.bounds = self.fn["periods"](dt.date(2026,12,6),"week")
        self.workouts = [{"date":date,"exercises":[{"name":"Bench press","mode":"load",
                          "sets":[{"weight":Decimal(kg),"reps":Decimal(5)}]}]}
                         for date,kg in [("2026-11-29",50),("2026-12-04",55)]]
        self.data,self.charts = self.fn["build_payload"](self.workouts,[],{"goal":"Strength"},"week",self.bounds)

    def test_normalize(self):
        raw = {"summary":"A heavier bench press.","highlights":[{"text":"New best","evidence_ids":"pr.1"},
               {"text":"Unsupported","evidence_ids":["unknown"]}],"recommended_charts":["volume","volume","unknown"],
               "goal_progress":{"status":"mixed","assessment":"Limited data."}}
        self.model.converse.return_value = response("```json\n"+json.dumps(raw)+"\n```")
        report = self.fn["request_report"](self.model,self.data,self.charts)
        self.assertEqual(self.model.converse.call_count,1)
        self.assertEqual(report["recommended_charts"],["volume"])
        self.assertEqual([c["evidence_ids"] for c in report["highlights"]],[["pr.1"]])
        self.assertEqual(report["goal_progress"]["status"],"mixed")

    def test_second_attempt_recovers(self):
        self.model.converse.side_effect = [response('{"summary":{"text":"bad","evidence_ids":["fake"]}}'),
                                           response('{"summary":"Recovered"}')]
        report = self.fn["request_report"](self.model,self.data,self.charts)
        self.assertEqual(report["summary"]["text"],"Recovered")
        self.assertEqual(report["goal_progress"]["status"],"insufficient_data")

    def test_save_after_two_rejections(self):
        table = Mock()
        table.get_item.return_value = {}
        table.query.side_effect = [{"Items":self.workouts},{"Items":[]}]
        self.model.converse.side_effect = [response("{}"),response('{"summary":null}')]
        self.fn["generate"](table,self.model,"user","week",self.bounds)
        saved = table.put_item.call_args.kwargs["Item"]
        self.assertEqual(saved["start"],"2026-11-30")
        self.assertEqual(saved["date"],"2026-12-06")
        self.assertEqual(self.model.converse.call_count,2)
        self.assertIn("AI review unavailable",saved["report"]["summary"]["text"])
        self.assertIn("55 kg",saved["report"]["highlights"][0]["text"])
        self.assertEqual(saved["report"]["goal_progress"]["status"],"no_goal_set")
        table.delete_item.assert_not_called()
        table.get_item.return_value = {"Item":saved}
        self.fn["generate"](table,self.model,"user","week",self.bounds)
        self.assertEqual(self.model.converse.call_count,2)


if __name__ == "__main__":
    unittest.main()
