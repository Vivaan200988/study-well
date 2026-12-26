import json
import unittest
from unittest.mock import patch, AsyncMock, MagicMock
from backend.model import model_questions, validate


class ModelTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.source = "Mitochondria produce energy through aerobic respiration."
        self.q = {
            "prompt": "Which organelle produces energy through aerobic respiration?",
            "options": ["Nucleus", "Mitochondria", "Lysosome", "Ribosome"],
            "correct": 1,
            "explanation": self.source,
        }

    async def test_configured_model_and_schema(self):
        payload = json.dumps({"questions": [self.q]})
        mock = MagicMock()
        mock.json.return_value = {"message": {"content": payload}}
        with patch.dict(
            "os.environ",
            {
                "STUDYWELL_OLLAMA_URL": "http://localhost:11434",
                "STUDYWELL_OLLAMA_MODEL": "test",
            },
        ), patch("httpx.AsyncClient.post", new=AsyncMock(return_value=mock)) as send:
            result = await model_questions(self.source, 3, "Foundational")
            self.assertEqual(result, [self.q])
            self.assertEqual(send.await_args.kwargs["json"]["stream"], False)

    async def test_unavailable_generator_uses_default(self):
        with patch.dict(
            "os.environ", {"STUDYWELL_OLLAMA_URL": "", "STUDYWELL_OLLAMA_MODEL": ""}
        ):
            self.assertIsNone(await model_questions(self.source, 3, "Advanced"))

    def test_unsupported_answer_and_citation_rejected(self):
        for changes in [
            {"correct": 4},
            {"options": ["a"] * 4},
            {"explanation": "This sentence is absent."},
        ]:
            with self.assertRaises(ValueError):
                validate(
                    json.dumps({"questions": [{**self.q, **changes}]}), self.source, 3
                )
