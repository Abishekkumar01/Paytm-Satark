import re

import pytest

from app import config
from app.ai import llm
from app.rules import insurance
from app.rules.insurance import CLAUSE_TAGS, PRODUCTS, ask


@pytest.fixture(autouse=True)
def _llm_off(monkeypatch):
    monkeypatch.setattr(config, "LLM_MODE", "off")
    llm.reset_llm()
    yield
    llm.reset_llm()


def test_products_shape():
    assert {p.id for p in PRODUCTS} == {"ins_shop", "ins_health", "ins_kamai"}
    for p in PRODUCTS:
        assert p.illustrative is True
        assert 6 <= len(p.clauses) <= 8
        assert 3 <= len(p.highlights) <= 4 and 3 <= len(p.exclusions) <= 4
        for c in p.clauses:
            assert CLAUSE_TAGS.get(c.id), c.id


def test_fire_shop_yes():
    a = ask("ins_shop", "Is fire in my shop covered?")
    assert a.covered == "yes"
    assert a.citations[0].clause_id.startswith("SS-")
    assert "fire" in a.citations[0].quote.lower()
    assert "SS-2" in a.answer
    assert a.ai_used is False and a.lang == "en" and a.display == a.answer


@pytest.mark.parametrize("q", ["Is theft covered?", "chori ho gaya toh?", "maal kallatana aadre?"])
def test_theft(q):
    a = ask("ins_shop", q)
    assert a.covered in {"yes", "partly"}
    assert a.citations[0].clause_id == "SS-3"


def test_war_no():
    a = ask("ins_shop", "war damage")
    assert a.covered == "no"
    assert a.citations[0].clause_id == "SS-7"


def test_riot_covered():
    assert ask("ins_shop", "riot damage to my dukaan").covered in {"yes", "partly"}


def test_maternity_no():
    a = ask("ins_health", "Is maternity covered?")
    assert a.covered == "no"
    assert a.citations[0].clause_id == "SM-6"


def test_hospital_cash_partly():
    a = ask("ins_kamai", "hospital cash for 2 days")
    assert a.covered == "partly"
    assert a.citations[0].clause_id == "KK-3"
    assert "24 hours" in a.answer


def test_unclear():
    a = ask("ins_shop", "what is the colour of the sky")
    assert a.covered == "unclear"
    assert a.citations == []


def test_hindi_display():
    a = ask("ins_shop", "Is fire in my shop covered?", lang="hi")
    assert a.lang == "hi"
    assert re.search(r"[\u0900-\u097F]", a.display)
    assert "SS-2" in a.display


def test_kannada_display_and_script_query():
    a = ask("ins_shop", "ಅಂಗಡಿಯಲ್ಲಿ ಬೆಂಕಿ")
    assert a.lang == "kn" and a.covered == "yes"
    assert re.search(r"[\u0C80-\u0CFF]", a.display)


def test_unknown_product():
    with pytest.raises(KeyError):
        ask("ins_nope", "fire?")


def test_llm_rewrite_never_changes_verdict(monkeypatch):
    class Fake:
        def sentence(self, system, user, **kw):
            return "Good news: clause SS-2 covers fire."

    monkeypatch.setattr(llm, "get_llm", lambda: Fake())
    a = ask("ins_shop", "Is fire in my shop covered?")
    assert a.ai_used is True and a.covered == "yes"
    assert a.citations[0].clause_id == "SS-2"


def test_stemmer_and_synonyms():
    assert insurance.tokenize("stolen goods") == ["theft", "stock"]
    assert "hospital" in insurance.tokenize("admitted to aspatre")
