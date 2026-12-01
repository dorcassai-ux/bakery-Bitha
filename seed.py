"""Create the owner account and load the starter products.

Run once after applying schema.sql:  python seed.py
Safe to run again: it skips anything that already exists.
"""
import json
import os
from pathlib import Path

from werkzeug.security import generate_password_hash

from app import app, execute, query, utc_now


def seed_owner():
    email = os.environ["OWNER_EMAIL"].strip().lower()
    password = os.environ["OWNER_PASSWORD"]
    if len(password) < 8:
        raise n("OWNER_PASSWORD must be at least 8 characters.")

    if query("SELECT id FROM users WHERE email = %s", (email,), one=True):
        print(f"Owner {email} already exists, skipped.")
        return

    execute(
        "INSERT INTO users (name, email, phone, password_hash, role, created_at) "
        "VALUES (%s, %s, %s, %s, 'owner', %s)",
        (
            os.getenv("OWNER_NAME", "Owner"),
            email,
            os.getenv("OWNER_PHONE", "000000000"),
            generate_password_hash(password),
            utc_now(),
        ),
    )
    print(f"Owner {email} created.")


def seed_products():
    if query("SELECT id FROM products LIMIT 1", one=True):
        print("Products already exist, skipped.")
        return

    items = json.loads(Path("data/products.json").read_text(encoding="utf-8"))
    for p in items:
        execute(
            "INSERT INTO products (name, category, price, description, emoji, tint, image, available) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
            (
                p["name"],
                p["category"],
                p["price"],
                p["description"],
                p.get("emoji", "🍞"),
                p.get("tint", "butter"),
                p.get("image", ""),
                1 if p.get("available", True) else 0,
            ),
        )
    print(f"Loaded {len(items)} products.")


if __name__ == "__main__":
    with app.app_context():
        seed_owner()
        seed_products()
