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


def tool_response(review):
    return {"stopReason":"tool_use","output":{"message":{"content":[
        {"text":"Ignored preamble"},{"toolUse":{"name":"submit_review","input":review}}]}}}


class ClientError(Exception):
    def __init__(self,code):
        self.response = {"Error":{"Code":code}}


class ReportTests(unittest.TestCase):
    def setUp(self):
        root = Path(__file__).resolve().parents[1]
        stack = json.loads((root/"dist/setform-stack.json").read_text(encoding="utf-8"))
        code = stack["Resources"]["ReportFunction"]["Properties"]["Code"]["ZipFile"]
        self.assertEqual(code, "\n\n".join((root/"aws"/name).read_text(encoding="utf-8")
                                         for name in ("report_format.py","reports.py")))
        self.fn = {}
        with patch.dict(sys.modules, {"boto3":Mock(),"botocore.exceptions":Mock(ClientError=ClientError)}):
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
        self.assertNotIn("toolConfig",self.model.converse.call_args.kwargs)

    def test_tool_input_and_allowed_ids(self):
        self.model.converse.return_value = tool_response({"summary":"New best.","summary_evidence_ids":["pr.1"],
            "goal_progress":{"status":"mixed","assessment":{"text":"Limited data.","evidence_ids":["coverage"]}},
            "recommended_charts":["volume"],"highlights":[{"title":"Bench","text":"55 kg","evidence_ids":["pr.1"]}]})
        report = self.fn["request_report"](self.model,self.data,self.charts)
        self.assertEqual(report["summary"],{"text":"New best.","evidence_ids":["pr.1"]})
        config = self.model.converse.call_args.kwargs["toolConfig"]
        self.assertEqual(config["toolChoice"]["tool"]["name"],"submit_review")
        fields = config["tools"][0]["toolSpec"]["inputSchema"]["json"]["properties"]
        self.assertEqual(fields["summary_evidence_ids"]["items"]["enum"], list(self.data["evidence"]))
        self.assertEqual(fields["recommended_charts"]["items"]["enum"],list(self.charts))
        self.assertNotIn("no_goal_set",fields["goal_progress"]["properties"]["status"]["enum"])
        self.assertEqual(self.model.converse.call_count,1)

    def test_validated_paths_and_unknown_fields(self):
        raw = {"summary":{"text":"One session.","evidence_ids":["evidence.coverage.current.workout","coverage"]}}
        parsed = self.fn["parse_report"](raw,self.data,self.charts)
        self.assertEqual(parsed["summary"]["evidence_ids"],["coverage"])
        raw["summary"]["evidence_ids"] = ["coverage.current.missing"]
        with self.assertRaisesRegex(ValueError,"Invalid summary evidence"):
            self.fn["parse_report"](raw,self.data,self.charts)

    def test_recover_cited_insight_after_two_bad_summaries(self):
        first = {"summary":"Bad claim","summary_evidence_ids":["invented"],
                 "highlights":[{"text":"Bench press improved to 55 kg.","evidence_ids":["pr.1"]}]}
        self.model.converse.side_effect = [tool_response(first),response("{}")]
        report = self.fn["request_report"](self.model,self.data,self.charts)
        self.assertEqual(report["summary"]["text"],"Bench press improved to 55 kg.")
        self.assertNotIn("Bad claim",json.dumps(report))

    def test_tool_unavailable_uses_text(self):
        self.model.converse.side_effect = [ClientError("ValidationException"),response('{"summary":"Recovered"}')]
        report = self.fn["request_report"](self.model,self.data,self.charts)
        self.assertEqual(report["summary"]["text"],"Recovered")
        self.assertNotIn("toolConfig",self.model.converse.call_args.kwargs)

    def december_retry(self):
        table = Mock()
        old = {"date":"2026-12-13","start":"2026-12-07","period":"week","kind":"report",
               "id":"existing","owner":"journal#user","report":self.fn["metrics_fallback"](self.data,self.charts)}
        table.get_item.side_effect = [{"Item":old},{}]
        table.query.side_effect = [{"Items":[]},{"Items":[{"date":"2026-12-09","kind":"water","value":500}]}]
        return table,old,self.fn["periods"](dt.date(2026,12,13),"week")

    def test_december_13_handler_replaces_fallback_only(self):
        table,old,bounds = self.december_retry()
        self.model.converse.return_value = tool_response({"summary":"One water entry.","summary_evidence_ids":["water"]})
        aws = self.fn["boto3"]
        aws.resource.return_value.Table.return_value = table
        users = Mock()
        users.get_paginator.return_value.paginate.return_value = [{"Users":[
            {"Enabled":True,"UserStatus":"CONFIRMED","Attributes":[{"Name":"sub","Value":"user"}]}]}]
        aws.client.side_effect = [self.model,users]
        event = {"scheduled":"2026-12-13T15:30:00Z","period":"week","retryFallback":True}
        with patch.dict(self.fn["os"].environ,{"TABLE_NAME":"test","POOL_ID":"test"}), \
             patch.dict(self.fn,{"ZoneInfo":lambda _:dt.timezone(dt.timedelta(hours=5,minutes=30))}):
            self.assertEqual(self.fn["handler"](event,None),{"ai":1})
        lock,saved = [call.kwargs["Item"] for call in table.put_item.call_args_list]
        self.assertEqual(lock["report"],old["report"])
        self.assertIn("#report = :old",table.put_item.call_args_list[0].kwargs["ConditionExpression"])
        self.assertEqual(saved["report"]["summary"]["text"],"One water entry.")
        self.assertEqual((saved["start"],saved["date"]),bounds[1:])
        table.get_item.side_effect = [{"Item":saved},{}]
        for _ in range(2):
            self.assertEqual(self.fn["generate"](table,self.model,"user","week",bounds,True),"skipped")
        self.assertEqual(self.model.converse.call_count,1)

    def test_failed_retries_keep_existing_totals(self):
        for answers in ([response("{}"),response("{}")],[ClientError("AccessDeniedException")]):
            table,old,bounds = self.december_retry()
            self.model.converse.side_effect = answers
            if len(answers)==1:
                with self.assertRaises(ClientError):
                    self.fn["generate"](table,self.model,"user","week",bounds,True)
            else:
                self.assertEqual(self.fn["generate"](table,self.model,"user","week",bounds,True),"fallback")
            self.assertEqual(table.put_item.call_args.kwargs["Item"],old)
            table.delete_item.assert_not_called()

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
