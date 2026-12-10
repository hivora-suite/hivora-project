import base64

from fastapi.testclient import TestClient

from tests.test_member import error
from tests.test_projects import P, setup_project, sign_in

PNG = "data:image/png;base64," + base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0" * 32).decode()


def test_managers_price_the_wbs_and_lines(client: TestClient) -> None:
    project_id, _, bob = setup_project(client)
    headers = sign_in(client, "alice")
    route = f"{P}/{project_id}/budget"
    budget = client.get(route).json()
    assert budget["setting"]["vat"] == 20 and budget["lines"] == []

    client.patch(
        route, json={"default_rate": 90, "ceiling": 70000, "client": "ACME"}, headers=headers
    )
    person = client.post(
        f"{P}/{project_id}/plan/people", json={"name": "Chef de projet"}, headers=headers
    ).json()["id"]
    client.put(f"{route}/rates/{person}", json={"rate": 105}, headers=headers)
    body = {"category": "Matériel", "label": "Laptop", "quantity": 5, "unit_price": 650}
    line = client.post(f"{route}/lines", json=body, headers=headers).json()["id"]
    client.patch(
        f"{route}/lines/{line}", json={"included": False, "cadence": "year"}, headers=headers
    )

    budget = client.get(route).json()
    assert (budget["setting"]["default_rate"], budget["setting"]["client"]) == (90, "ACME")
    assert budget["rates"] == {str(person): 105}
    assert [(l["label"], l["included"], l["cadence"]) for l in budget["lines"]] == [  # noqa: E741
        ("Laptop", False, "year")
    ]

    # Back to the default rate; no ceiling.
    client.put(f"{route}/rates/{person}", json={"rate": None}, headers=headers)
    client.patch(route, json={"ceiling": None}, headers=headers)
    budget = client.get(route).json()
    assert (budget["rates"], budget["setting"]["ceiling"]) == ({}, None)
    client.delete(f"{route}/lines/{line}", headers=headers)
    assert client.get(route).json()["lines"] == []

    # A contributor sees no budget: rates and prices stay with the managers.
    client.put(f"{P}/{project_id}/members/{bob}", json={"role": "contributor"}, headers=headers)
    refused = client.get(route, headers=sign_in(client, "bob"))
    assert (refused.status_code, error(refused)) == (403, "insufficient_role")


def test_the_admin_sets_the_company_on_every_quote(client: TestClient) -> None:
    setup_project(client)
    alice = sign_in(client, "alice")
    refused = client.put("/api/v1/company", json={"name": "Hivora"}, headers=alice)
    assert refused.status_code == 403
    admin = sign_in(client, "admin")
    bad = client.put(
        "/api/v1/company",
        json={"name": "x", "logo": "data:image/svg+xml;base64,AA=="},
        headers=admin,
    )
    assert (bad.status_code, error(bad)) == (422, "logo")
    body = {"name": "Hivora", "address": "1 rue", "legal": "SIRET 1", "logo": PNG}
    assert client.put("/api/v1/company", json=body, headers=admin).status_code == 204
    sign_in(client, "alice")
    assert client.get("/api/v1/company").json() == body
