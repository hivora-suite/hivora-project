from fastapi.testclient import TestClient

from tests.test_member import error
from tests.test_projects import P, setup_project, sign_in
from tests.test_tasks import new_task


def add(client: TestClient, route: str, headers: dict[str, str], **body: object) -> int:
    response = client.post(f"{route}/items", json=body, headers=headers)
    assert response.status_code == 201, response.text
    item: int = response.json()["id"]
    return item


def test_a_wbs_has_phases_steps_people_and_hours(client: TestClient) -> None:
    project_id, alice, _ = setup_project(client)
    headers = sign_in(client, "alice")
    route = f"{P}/{project_id}/plan"
    assert client.get(route).json() == {
        "hours_per_day": 7.0,
        "people": [],
        "items": [],
        "links": [],
    }
    phase = add(client, route, headers, kind="phase", title="Cadrage")
    step = add(client, route, headers, kind="step", title="Note de cadrage", parent_id=phase)
    lost = client.post(f"{route}/items", json={"kind": "step", "title": "x"}, headers=headers)
    assert (lost.status_code, error(lost)) == (422, "plan_parent")

    member = client.post(f"{route}/people", json={"user_id": alice}, headers=headers).json()["id"]
    twice = client.post(f"{route}/people", json={"user_id": alice}, headers=headers)
    assert (twice.status_code, error(twice)) == (409, "plan_person_taken")
    free = client.post(f"{route}/people", json={"name": "Consultant"}, headers=headers).json()["id"]
    client.put(f"{route}/items/{step}/hours/{member}", json={"hours": 30}, headers=headers)
    client.put(f"{route}/items/{step}/hours/{free}", json={"hours": 2.5}, headers=headers)
    client.patch(
        f"{route}/items/{step}",
        json={"frequency": 2, "hypotheses": "2 relectures"},
        headers=headers,
    )
    client.put(f"{route}/settings", json={"hours_per_day": 8}, headers=headers)

    plan = client.get(route).json()
    assert plan["hours_per_day"] == 8
    assert [(p["name"], p["user_id"]) for p in plan["people"]] == [
        ("alice", alice),
        ("Consultant", None),
    ]
    found = {i["id"]: i for i in plan["items"]}
    assert found[step]["hours"] == {str(member): 30, str(free): 2.5}
    assert (found[step]["frequency"], found[step]["hypotheses"]) == (2, "2 relectures")

    # A person's column takes its hours with it; a phase takes its steps.
    client.delete(f"{route}/people/{free}", headers=headers)
    assert client.get(route).json()["items"][1]["hours"] == {str(member): 30}
    client.delete(f"{route}/items/{phase}", headers=headers)
    assert client.get(route).json()["items"] == []


def test_dependencies_push_the_next_steps_and_never_loop(client: TestClient) -> None:
    project_id, _, _ = setup_project(client)
    headers = sign_in(client, "alice")
    route = f"{P}/{project_id}/plan"
    phase = add(client, route, headers, kind="phase", title="Déploiement")
    days = {"start_date": "2030-06-03", "end_date": "2030-06-05"}
    a = add(client, route, headers, kind="step", title="A", parent_id=phase, **days)
    b = add(client, route, headers, kind="step", title="B", parent_id=phase, **days)
    gate = add(client, route, headers, kind="milestone", title="Recette", start_date="2030-06-06")

    client.post(f"{route}/links", json={"from_id": a, "to_id": b}, headers=headers)
    client.post(f"{route}/links", json={"from_id": b, "to_id": gate}, headers=headers)

    def dates() -> dict[str, tuple[str, str]]:
        return {
            i["title"]: (i["start_date"], i["end_date"]) for i in client.get(route).json()["items"]
        }

    # Linking pushes B after A (same length), then the milestone after B.
    assert dates()["B"] == ("2030-06-06", "2030-06-08")
    assert dates()["Recette"] == ("2030-06-09", "2030-06-09")
    client.patch(f"{route}/items/{a}", json={"end_date": "2030-06-10"}, headers=headers)
    assert dates()["B"] == ("2030-06-11", "2030-06-13")
    assert dates()["Recette"] == ("2030-06-14", "2030-06-14")

    loop = client.post(f"{route}/links", json={"from_id": gate, "to_id": a}, headers=headers)
    assert (loop.status_code, error(loop)) == (409, "plan_cycle")
    to_phase = client.post(f"{route}/links", json={"from_id": a, "to_id": phase}, headers=headers)
    assert (to_phase.status_code, error(to_phase)) == (422, "plan_link")
    half = client.patch(f"{route}/items/{a}", json={"end_date": None}, headers=headers)
    assert (half.status_code, error(half)) == (422, "plan_dates")

    client.delete(f"{route}/links/{a}/{b}", headers=headers)
    assert client.get(route).json()["links"] == [{"from_id": b, "to_id": gate}]


def test_viewers_read_the_plan_and_outsiders_get_a_404(client: TestClient) -> None:
    project_id, _, bob = setup_project(client)
    headers = sign_in(client, "alice")
    route = f"{P}/{project_id}/plan"
    add(client, route, headers, kind="phase", title="Cadrage")
    client.put(f"{P}/{project_id}/members/{bob}", json={"role": "viewer"}, headers=headers)

    headers = sign_in(client, "bob")
    assert [i["title"] for i in client.get(route).json()["items"]] == ["Cadrage"]
    refused = client.post(f"{route}/items", json={"kind": "phase", "title": "x"}, headers=headers)
    assert (refused.status_code, error(refused)) == (403, "insufficient_role")

    client.delete(f"{P}/{project_id}/members/{bob}", headers=sign_in(client, "alice"))
    sign_in(client, "bob")
    assert client.get(route).status_code == 404


def test_nothing_is_dated_before_the_project_start(client: TestClient) -> None:
    project_id, _, _ = setup_project(client)
    headers = sign_in(client, "alice")
    route = f"{P}/{project_id}"
    early = add(
        client, f"{route}/plan", headers, kind="milestone", title="Kick", start_date="2030-01-02"
    )
    moved = client.patch(route, json={"start_date": "2030-03-01"}, headers=headers).json()
    assert moved["start_date"] == "2030-03-01"

    before = {"kind": "milestone", "title": "x", "start_date": "2030-02-28"}
    for response in (
        client.post(f"{route}/plan/items", json=before, headers=headers),
        client.patch(
            f"{route}/plan/items/{early}", json={"start_date": "2030-02-01"}, headers=headers
        ),
        client.post(
            f"{route}/events",
            json={"title": "x", "start_date": "2030-02-28", "end_date": "2030-03-02"},
            headers=headers,
        ),
        client.patch(
            f"{route}/tasks/{new_task(client, project_id, headers, 'a')}",
            json={"due_date": "2030-02-28"},
            headers=headers,
        ),
    ):
        assert (response.status_code, error(response)) == (422, "before_project_start")
    # A line dated before stays, and changes as long as its dates do not.
    kept = client.patch(f"{route}/plan/items/{early}", json={"title": "Kick-off"}, headers=headers)
    assert kept.status_code == 204, kept.text
    add(
        client, f"{route}/plan", headers, kind="milestone", title="On time", start_date="2030-03-01"
    )


def test_nothing_is_dated_after_the_project_end(client: TestClient) -> None:
    project_id, _, _ = setup_project(client)
    headers = sign_in(client, "alice")
    route = f"{P}/{project_id}"
    assert client.get(route).json()["end_date"] is None
    period = {"start_date": "2030-03-01", "end_date": "2030-06-30"}
    assert client.patch(route, json=period, headers=headers).json()["end_date"] == "2030-06-30"
    backwards = client.patch(route, json={"end_date": "2030-02-01"}, headers=headers)
    assert (backwards.status_code, error(backwards)) == (422, "project_period")

    late = {"kind": "milestone", "title": "x", "start_date": "2030-07-01"}
    task = new_task(client, project_id, headers, "a")
    for response in (
        client.post(f"{route}/plan/items", json=late, headers=headers),
        client.post(
            f"{route}/events",
            json={"title": "x", "start_date": "2030-06-30", "end_date": "2030-07-01"},
            headers=headers,
        ),
        client.patch(f"{route}/tasks/{task}", json={"due_date": "2030-07-01"}, headers=headers),
    ):
        assert (response.status_code, error(response)) == (422, "after_project_end")
    add(client, f"{route}/plan", headers, kind="milestone", title="Last", start_date="2030-06-30")
    # Renaming keeps the period; null clears the end only.
    kept = client.patch(route, json={"name": "Site", "end_date": None}, headers=headers).json()
    assert (kept["start_date"], kept["end_date"]) == ("2030-03-01", None)
    add(client, f"{route}/plan", headers, kind="milestone", title="Later", start_date="2031-01-01")
