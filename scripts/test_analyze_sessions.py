import importlib.util
import pathlib
import unittest
from types import SimpleNamespace
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("analysis", pathlib.Path(__file__).with_name("analyze-sessions.py"))
analysis = importlib.util.module_from_spec(spec)
spec.loader.exec_module(analysis)


def call(model, name, call_id, **arguments):
    return {"role": "assistant", "model": model, "usage": {"totalTokens": 10},
            "content": [{"type": "toolCall", "id": call_id, "name": name, "arguments": arguments}]}


def result(name, call_id, error=False):
    return {"role": "toolResult", "toolCallId": call_id, "toolName": name, "isError": error,
            "content": [{"type": "text", "text": "écho"}, {"type": "image", "data": "not counted"}]}


def collect(*sessions, model=""):
    def entries(index):
        return [{"type": "message", "message": msg} for msg in sessions[int(index)]]

    args = SimpleNamespace(model=model, project=[], since="", until="")
    with patch.object(analysis, "iter_entries", entries):
        return analysis.collect(map(str, range(len(sessions))), args)


class ModelFilterTest(unittest.TestCase):
    def test_attributes_results_to_the_caller_not_the_last_model(self):
        session = [call("astra", "read", "a", path="secret.rs"),
                   call("luna", "read", "b", path="test.py"),
                   result("read", "b"), result("read", "a", error=True)]
        stats = collect(session, [call("astra", "bash", "c", command="ls")], model="luna")
        self.assertEqual(stats["sessions"], 1)
        self.assertEqual(stats["messages"], 2)
        self.assertEqual(stats["tool_calls"], {"read": 1})
        self.assertEqual(stats["tool_errors"], {})
        self.assertEqual(stats["reads_by_ext"], {".py": 1})
        self.assertEqual(stats["tool_chars"], {"read": 4})
        self.assertEqual(stats["per_session"][0]["calls"], 1)
        self.assertEqual(stats["bash"], {})

    def test_call_ids_are_local_to_each_session(self):
        stats = collect([call("astra", "bash", "1", command="ls")],
                        [result("bash", "1", error=True)], model="astra")
        self.assertEqual(stats["sessions"], 1)
        self.assertEqual(stats["tool_errors"], {})

    def test_nested_calls_belong_to_the_parent_and_are_not_extra_turns(self):
        batch = result("codemode", "1")
        batch["nestedCalls"] = {"complete": False, "calls": [
            {"name": "read", "status": "ok", "arguments": {"path": "file.rs"}},
            {"name": "code", "status": "error", "arguments": {"query": "foo"}},
            {"name": "bash", "status": "unfinished", "argumentsBytes": 9000},
        ]}
        session = [call("astra", "codemode", "1"), batch, call("luna", "read", "2", path="test.py")]
        stats = collect(session, model="astra")
        self.assertEqual(stats["tool_calls"], {"codemode": 1})
        self.assertEqual(stats["nested_calls"], {"read": 1, "code": 1, "bash": 1})
        self.assertEqual(stats["nested_errors"], {"code": 1})
        self.assertEqual(stats["nested_unfinished"], {"bash": 1})
        self.assertEqual(stats["incomplete_records"], 1)
        self.assertEqual(stats["reads_by_ext"], {".rs": 1})
        self.assertEqual(stats["bash"], {})
        self.assertEqual(collect(session, model="luna")["nested_calls"], {})

    def test_no_matching_model_does_not_count_as_a_session(self):
        self.assertEqual(collect([call("astra", "edit", "1")], model="luna")["sessions"], 0)

    def test_unfiltered_includes_all_messages_and_costs(self):
        stats = collect([{"role": "user", "content": "go"}, call("luna", "bash", "1", command="ls"),
                         result("bash", "1", True), call("astra", "read", "2", path="a.md")])
        self.assertEqual(stats["messages"], 4)
        self.assertEqual(stats["usage"]["total"], 20)
        self.assertEqual(stats["tool_errors"], {"bash": 1})
        self.assertEqual(stats["tool_calls"], {"bash": 1, "read": 1})
        self.assertEqual(stats["bash"], {"ls": 1})
