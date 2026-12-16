"""The dashboard's overdue/today task list shows each role only the tasks it may open."""
from datetime import datetime, timedelta

from app.models.core.enums import TaskPriority, TaskStatus
from app.models.sales.task import Task
from tests.helpers.auth import create_active_user, login_user
from tests.helpers.factories import create_company


def _task(db, company_id, title, assigned_to_id, assigned_by_id=None):
    task = Task(
        company_id=company_id,
        title=title,
        status=TaskStatus.PENDING,
        priority=TaskPriority.MEDIUM,
        due_date=datetime.utcnow() - timedelta(days=1),
        assigned_to_id=assigned_to_id,
        assigned_by_id=assigned_by_id,
    )
    db.add(task)
    db.commit()
    return task


def _titles(client):
    response = client.get("/api/tasks")
    assert response.status_code == 200
    return {row["title"] for row in response.json()}


def test_purchase_sees_only_own_priority_tasks(client, db):
    company = create_company(db, name="Priority Co", company_code="PRI")
    rep = create_active_user(db, email="rep@pri.co", role="sales", company_id=company.id)
    buyer = create_active_user(db, email="buyer@pri.co", role="purchase", company_id=company.id)
    admin = create_active_user(db, email="admin@pri.co", role="admin", company_id=company.id)
    _task(db, company.id, "Call Mehta about the loan", rep.id)
    _task(db, company.id, "Check vendor invoice", buyer.id)
    _task(db, company.id, "Chase the rep's paperwork", rep.id, assigned_by_id=buyer.id)

    login_user(client, buyer.email)
    assert _titles(client) == {"Check vendor invoice", "Chase the rep's paperwork"}

    login_user(client, admin.email)
    assert "Call Mehta about the loan" in _titles(client)
