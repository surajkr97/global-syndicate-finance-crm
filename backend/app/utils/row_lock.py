from sqlalchemy.orm import Session


def lock_for_update(db: Session, row):
    """Wait for any other request changing this row, then reload it so status checks see the latest values.
    PostgreSQL only; SQLite ignores FOR UPDATE."""
    db.flush()
    model = type(row)
    db.query(model).filter(model.id == row.id).with_for_update().populate_existing().one()
    return row
