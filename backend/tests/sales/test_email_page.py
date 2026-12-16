"""The Email page: anyone can write to any address and sees the mail they sent, but not other people's."""
from unittest.mock import patch


def _send(api, who, to, subject):
    with patch("app.services.sales.crm_email.send_email", return_value=True):
        return api.call(who, "POST", "/api/emails", json={"to_email": to, "subject": subject, "body": "Hello"})


def test_back_office_sends_and_sees_only_its_own_mail(api, org):
    assert _send(api, "purchase", "vendor@example.com", "From the back office").status_code == 201
    assert _send(api, "owner", "someone@example.com", "From a rep").status_code == 201

    mine = [row["subject"] for row in api.call("purchase", "GET", "/api/emails").json()["items"]]
    assert mine == ["From the back office"]
    rep = [row["subject"] for row in api.call("rep_other_team", "GET", "/api/emails").json()["items"]]
    assert rep == []
    md = {row["subject"] for row in api.call("md", "GET", "/api/emails").json()["items"]}
    assert md == {"From the back office", "From a rep"}


def test_a_bad_address_is_refused(api, org):
    assert _send(api, "owner", "not-an-email", "x").status_code == 422
