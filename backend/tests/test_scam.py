import os

os.environ.setdefault("BHAROSA_LLM", "off")

import pytest

import app.config
from app.ai import llm
from app.rules.scam import SAMPLES, link_risk, scan_text


@pytest.fixture(autouse=True)
def _llm_off(monkeypatch):
    monkeypatch.setenv("BHAROSA_LLM", "off")
    monkeypatch.setattr(app.config, "LLM_MODE", "off")
    llm.reset_llm()
    yield
    llm.reset_llm()


def _sample(sid):
    return next(s for s in SAMPLES if s["id"] == sid)


def _scan(sid):
    s = _sample(sid)
    return scan_text(s["text"], s["kind"])


def _ids(res):
    return {f.id for f in res.flags}


def test_samples_shape():
    assert [s["id"] for s in SAMPLES] == ["s_pin_receive", "s_kyc_sms", "s_wrong_transfer", "s_safe"]
    for s in SAMPLES:
        assert set(s) == {"id", "label", "kind", "text"}


def test_pin_receive_danger():
    r = _scan("s_pin_receive")
    assert r.verdict == "danger"
    assert "pin_to_receive" in _ids(r)
    assert r.pattern == "Pay-to-receive collect request"
    assert r.confidence == "high"
    assert r.id.startswith("SCN-")


def test_kyc_sms_danger():
    r = _scan("s_kyc_sms")
    assert r.verdict == "danger"
    assert {"bad_link", "urgency", "kyc_update"} <= _ids(r)
    assert any("1930" in a for a in r.advice)
    assert any("sancharsaathi.gov.in" in a for a in r.advice)


def test_wrong_transfer():
    r = _scan("s_wrong_transfer")
    assert r.verdict in ("caution", "danger")
    assert "wrong_transfer" in _ids(r)
    assert r.pattern == "Wrong-transfer return trick"


def test_safe_sms():
    r = _scan("s_safe")
    assert r.verdict == "safe"
    assert r.flags == []
    assert r.pattern is None
    assert r.confidence == "medium"
    assert any("Paytm never asks for your PIN" in a for a in r.advice)


def test_spans_slice_to_keywords():
    for s in SAMPLES:
        r = scan_text(s["text"], s["kind"])
        for f in r.flags:
            for a, b in f.spans:
                assert 0 <= a < b <= len(s["text"])
    r = _scan("s_pin_receive")
    f = next(f for f in r.flags if f.id == "pin_to_receive")
    assert any("Enter UPI PIN to receive" in s["text"][a:b] for s in [_sample("s_pin_receive")] for a, b in f.spans)
    r = scan_text("Please install AnyDesk now")
    f = next(f for f in r.flags if f.id == "screen_share")
    assert [r.text[a:b] for a, b in f.spans] == ["AnyDesk"]


def test_spans_merged_no_overlap():
    r = scan_text("Account blocked within 24 hours, turant update karo, immediately!")
    for f in r.flags:
        for (a1, b1), (a2, b2) in zip(f.spans, f.spans[1:]):
            assert b1 < a2


def test_devanagari_otp_request():
    r = scan_text("आपका खाता बंद हो जाएगा, तुरंत ओटीपी बताएं")
    assert "pin_otp_request" in _ids(r)
    assert r.verdict == "danger"


def test_kannada_and_hindi_roman():
    assert "pin_otp_request" in _ids(scan_text("Sir nimma OTP heli, khate block aagutte"))
    assert "pin_otp_request" in _ids(scan_text("Madam jaldi OTP batao warna khata band"))
    assert "lottery" in _ids(scan_text("ನಿಮಗೆ ಬಹುಮಾನ ಬಂದಿದೆ"))


def test_never_share_otp_not_flagged():
    sms = ("482913 is your OTP for txn of Rs 1,200 at AMAZON. Never share your OTP or PIN with anyone. "
           "Bank never asks for it. -Bank")
    r = scan_text(sms, "sms")
    assert "pin_otp_request" not in _ids(r)
    assert r.verdict == "safe"
    assert "pin_otp_request" not in _ids(scan_text("OTP kisi ko mat batao"))
    assert "pin_otp_request" not in _ids(scan_text("किसी को अपना ओटीपी न बताएं"))


def test_anydesk_screen_share():
    r = scan_text("Sir please download AnyDesk and give me the code, I will fix your refund")
    assert "screen_share" in _ids(r)
    assert r.verdict == "danger"
    assert r.pattern == "Remote screen-share takeover"


def test_link_lookalikes():
    assert link_risk("paytrn.com")
    assert link_risk("payytm-kyc.in")
    assert link_risk("bit.ly")
    assert link_risk("rewards.top")
    assert link_risk("paytm.com") is None
    assert link_risk("onlinesbi.sbi") is None


def test_other_patterns():
    assert scan_text("Your bijli will be disconnected tonight at 9.30 pm, call electricity officer 9123456789").pattern \
        == "Electricity disconnection scam"
    assert scan_text("This is CBI officer, a parcel in your name has drugs. You are under digital arrest").pattern \
        == "Digital arrest scam"
    assert scan_text("Part time job: like and earn Rs 5000 daily").pattern == "Task/job scam"
    assert scan_text("Congratulations you have won KBC lottery of 25 lakh").pattern == "Lottery/prize bait"
    assert "qr_to_receive" in _ids(scan_text("Scan this QR code to receive your cashback"))


def test_receipt_and_ai_off():
    r = _scan("s_kyc_sms")
    assert r.ai_used is False and r.ai_summary is None
    assert r.receipt.ai_used is False
    assert r.receipt.title == "Scam X-Ray"
    assert any("\u201c" in o for o in r.receipt.observed)
    assert [s.ref for s in r.receipt.sources] == [
        "https://www.rbi.org.in/", "https://cybercrime.gov.in", "https://sancharsaathi.gov.in"]
    assert "We did not open the link" in r.not_checked
    assert r.score > 0 and r.text == _sample("s_kyc_sms")["text"]


def test_llm_never_changes_verdict(monkeypatch):
    class Fake:
        def sentence(self, system, user):
            return "This message pretends to be Paytm and asks for your PIN."

    monkeypatch.setattr(llm, "get_llm", lambda: Fake())
    r = _scan("s_safe")
    assert r.verdict == "safe" and r.flags == []
    r2 = _scan("s_pin_receive")
    assert r2.ai_used and r2.receipt.ai_used and r2.ai_summary
    assert r2.verdict == "danger"
