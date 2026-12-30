from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

pytestmark = pytest.mark.asyncio


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "sqlite://")
    from app import routes_ai

    app = FastAPI()
    app.include_router(routes_ai.router)
    session = MagicMock()
    application = routes_ai.Application(id=3, title="Engineer", company="Example", column_id=2)
    rows = {
        routes_ai.Board: [routes_ai.Board(id=1, name="My board")],
        routes_ai.Column: [routes_ai.Column(id=2, name="Applied", position=1)],
        routes_ai.Application: [application],
    }

    def query(model):
        result = MagicMock()
        result.filter.return_value.first.return_value = rows[model][0]
        result.filter.return_value.order_by.return_value.all.return_value = rows[model]
        return result

    session.query.side_effect = query
    llm = MagicMock()
    monkeypatch.setattr(routes_ai, "SessionLocal", lambda: session)
    monkeypatch.setattr(routes_ai, "get_llm", lambda: llm)
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test"), llm, session


@pytest.mark.parametrize("route, body, answer, expected", [
    ("generate-resume", {"application_id": 3, "job_description": "Write SQL"}, "# CV",
     {"markdown": "# CV", "warnings": []}),
    ("tag-application", {"application_id": 3, "max_tags": 2}, "Python, SQL, Go",
     {"tags": ["Python", "SQL"]}),
    ("next-steps", {"application_id": 3}, "1. Prepare\n- Review\n• Send\nLater",
     {"steps": ["Prepare", "Review", "Send"]}),
    ("summarize-board", {"board_id": 1}, "One application", {"summary": "One application"}),
])
async def test_ai_response(api, route, body, answer, expected):
    client, llm, session = api
    llm.invoke.return_value = SimpleNamespace(content=answer)
    async with client:
        response = await client.post(f"/ai/{route}", json=body)
    assert response.status_code == 200
    assert response.json() == expected
    assert "Engineer" in llm.invoke.call_args.args[0]
    session.close.assert_called_once()


@pytest.mark.parametrize("text, warning", [
    ("a\u200bb", "zero-width"), ("a" + " " * 15 + "b", "whitespace"), ("a\x01b", "non-printable"),
])
async def test_hidden_text_returns_warning_with_resume(api, text, warning):
    client, llm, _ = api
    llm.invoke.return_value = SimpleNamespace(content="A draft")
    async with client:
        response = await client.post("/ai/generate-resume", json={"application_id": 3, "job_description": text})
    assert response.json()["markdown"] == "A draft"
    assert any(warning in message for message in response.json()["warnings"])


@pytest.mark.parametrize("route, fields", [
    ("generate-resume", {"job_description": ""}),
    ("generate-resume", {"job_description": " "}),
    ("generate-resume", {"job_description": "x" * 20_001}),
    ("tag-application", {"max_tags": 0}),
    ("tag-application", {"max_tags": 21}),
])
async def test_invalid_input_never_calls_model(api, route, fields):
    client, llm, session = api
    async with client:
        response = await client.post(f"/ai/{route}", json={"application_id": 3, **fields})
    assert response.status_code == 422
    session.query.assert_not_called()
    llm.invoke.assert_not_called()
