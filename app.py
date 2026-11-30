import os
from datetime import datetime, timezone
from decimal import Decimal
from functools import wraps

import pymysql
from dotenv import load_dotenv
from flask import Flask, g, jsonify, request, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash

load_dotenv()

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
app = Flask(__name__, static_folder=None)
app.config.update(
    SECRET_KEY=os.environ["SECRET_KEY"],
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.getenv("COOKIE_SECURE", "false").lower() == "true",
)

MAX_QTY = 20
TINTS = {"butter", "pistachio", "rose", "lilac"}
ORDER_STATUSES = {"New", "Preparing", "Ready", "Delivered", "Cancelled"}


# ---------- Database ----------
def get_db():
    if "db" not in g:
        g.db = pymysql.connect(
            host=os.getenv("DB_HOST", "localhost"),
            user=os.environ["DB_USER"],
            password=os.environ["DB_PASSWORD"],
            database=os.getenv("DB_NAME", "bitha"),
            charset="utf8mb4",
            cursorclass=pymysql.cursors.DictCursor,
        )
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def query(sql, args=(), one=False):
    with get_db().cursor() as cur:
        cur.execute(sql, args)
        rows = cur.fetchall()
    if one:
        return rows[0] if rows else None
    return rows


def execute(sql, args=()):
    db = get_db()
    with db.cursor() as cur:
        cur.execute(sql, args)
        last_id = cur.lastrowid
    db.commit()
    return last_id


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


# ---------- Helpers ----------
def fail(message, status=400):
    return jsonify(error=message), status


def json_body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else None


def digits(value):
    return "".join(ch for ch in value if ch.isdigit())


def current_user():
    user_id = session.get("user_id")
    if not user_id:
        return None
    return query("SELECT id, name, email, phone, role FROM users WHERE id = %s", (user_id,), one=True)


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = current_user()
        if not user:
            return fail("Log in to continue.", 401)
        g.user = user
        return fn(*args, **kwargs)

    return wrapper


def owner_required(fn):
    @wraps(fn)
    @login_required
    def wrapper(*args, **kwargs):
        if g.user["role"] != "owner":
            return fail("Only the shop owner can do that.", 403)
        return fn(*args, **kwargs)

    return wrapper


def product_json(row):
    return {
        "id": row["id"],
        "name": row["name"],
        "category": row["category"],
        "price": float(row["price"]),
        "description": row["description"],
        "emoji": row["emoji"],
        "tint": row["tint"],
        "image": row["image"],
        "available": bool(row["available"]),
    }


def clean_product(data):
    """Validate owner input. Returns (values, error)."""
    name = (data.get("name") or "").strip()
    category = (data.get("category") or "").strip()
    description = (data.get("description") or "").strip()
    image = (data.get("image") or "").strip()
    emoji = (data.get("emoji") or "🍞").strip()[:8]
    tint = data.get("tint") if data.get("tint") in TINTS else "butter"
    available = 1 if data.get("available", True) else 0

    try:
        price = Decimal(str(data.get("price"))).quantize(Decimal("0.01"))
    except Exception:
        price = None

    if not name:
        return None, "Enter a product name."
    if not category:
        return None, "Enter a category."
    if price is None or price <= 0 or price > 100000:
        return None, "Enter a price above 0."
    if image and not image.startswith(("images/", "/images/", "https://")):
        return None, "Image must be a path like images/bread.jpg or an https link."

    values = (name[:120], category[:60], price, description[:500], emoji, tint, image[:255], available)
    return values, None


def fetch_orders(where="1 = 1", args=(), limit=200):
    # `where` is always built from constants in this file, never from user input
    rows = query(
        "SELECT o.id, o.contact_name, o.contact_phone, o.fulfilment, o.address, o.note, "
        "o.total, o.status, o.created_at "
        f"FROM orders o WHERE {where} ORDER BY o.created_at DESC, o.id DESC LIMIT %s",
        (*args, limit),
    )
    if not rows:
        return []

    ids = [r["id"] for r in rows]
    placeholders = ",".join(["%s"] * len(ids))
    items = query(
        "SELECT order_id, product_name, qty, unit_price FROM order_items "
        f"WHERE order_id IN ({placeholders})",
        ids,
    )
    by_order = {}
    for item in items:
        by_order.setdefault(item["order_id"], []).append(
            {"name": item["product_name"], "qty": item["qty"], "unit_price": float(item["unit_price"])}
        )

    return [
        {
            "id": r["id"],
            "number": f"BTH-{r['id']:04d}",
            "contact_name": r["contact_name"],
            "contact_phone": r["contact_phone"],
            "fulfilment": r["fulfilment"],
            "address": r["address"],
            "note": r["note"],
            "total": float(r["total"]),
            "status": r["status"],
            "created_at": r["created_at"].isoformat() + "Z",
            "items": by_order.get(r["id"], []),
        }
        for r in rows
    ]


# ---------- Pages ----------
def serve_page(name):
    return send_from_directory(BASE_DIR, f"{name}.html")


@app.get("/css/<path:filename>")
def serve_css(filename):
    return send_from_directory(os.path.join(BASE_DIR, "css"), filename)


@app.get("/js/<path:filename>")
def serve_js(filename):
    return send_from_directory(os.path.join(BASE_DIR, "js"), filename)


@app.get("/images/<path:filename>")
def serve_images(filename):
    return send_from_directory(os.path.join(BASE_DIR, "images"), filename)


@app.get("/")
def page_home():
    return serve_page("index")


@app.get("/login")
def page_login():
    return serve_page("login")


@app.get("/orders")
def page_orders():
    return serve_page("orders")


@app.get("/owner")
def page_owner():
    return serve_page("owner")


@app.errorhandler(404)
def not_found(_e):
    if request.path.startswith("/api/"):
        return fail("Not found.", 404)
    return "Page not found", 404


# ---------- Accounts ----------
@app.post("/api/register")
def api_register():
    data = json_body()
    if data is None:
        return fail("Send the details as JSON.")

    name = (data.get("name") or "").strip()[:100]
    email = (data.get("email") or "").strip().lower()[:255]
    phone = (data.get("phone") or "").strip()[:30]
    password = data.get("password") or ""

    if not name:
        return fail("Enter your name.")
    if "@" not in email or "." not in email.split("@")[-1]:
        return fail("Enter a valid email address.")
    if len(digits(phone)) < 9:
        return fail("Enter a phone number with at least 9 digits.")
    if len(password) < 8:
        return fail("Choose a password with at least 8 characters.")

    try:
        user_id = execute(
            "INSERT INTO users (name, email, phone, password_hash, role, created_at) "
            "VALUES (%s, %s, %s, %s, 'customer', %s)",
            (name, email, phone, generate_password_hash(password), utc_now()),
        )
    except pymysql.err.IntegrityError:
        return fail("An account with that email already exists. Log in instead.", 409)

    session.clear()
    session["user_id"] = user_id
    return jsonify(user=current_user()), 201


@app.post("/api/login")
def api_login():
    data = json_body()
    if data is None:
        return fail("Send the details as JSON.")

    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    row = query("SELECT id, password_hash FROM users WHERE email = %s", (email,), one=True)

    if not row or not check_password_hash(row["password_hash"], password):
        return fail("Wrong email or password.", 401)

    session.clear()
    session["user_id"] = row["id"]
    return jsonify(user=current_user())


@app.post("/api/logout")
def api_logout():
    session.clear()
    return jsonify(ok=True)


@app.get("/api/me")
def api_me():
    return jsonify(user=current_user())


# ---------- Products ----------
@app.get("/api/products")
def api_products():
    rows = query("SELECT * FROM products ORDER BY category, name")
    return jsonify([product_json(r) for r in rows])


@app.post("/api/products")
@owner_required
def api_add_product():
    data = json_body()
    if data is None:
        return fail("Send the details as JSON.")
    values, error = clean_product(data)
    if error:
        return fail(error)

    new_id = execute(
        "INSERT INTO products (name, category, price, description, emoji, tint, image, available) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
        values,
    )
    return jsonify(product=product_json(query("SELECT * FROM products WHERE id = %s", (new_id,), one=True))), 201


@app.put("/api/products/<int:product_id>")
@owner_required
def api_update_product(product_id):
    data = json_body()
    if data is None:
        return fail("Send the details as JSON.")
    if not query("SELECT id FROM products WHERE id = %s", (product_id,), one=True):
        return fail("Product not found.", 404)
    values, error = clean_product(data)
    if error:
        return fail(error)

    execute(
        "UPDATE products SET name = %s, category = %s, price = %s, description = %s, "
        "emoji = %s, tint = %s, image = %s, available = %s WHERE id = %s",
        (*values, product_id),
    )
    return jsonify(product=product_json(query("SELECT * FROM products WHERE id = %s", (product_id,), one=True)))


# ---------- Orders ----------
@app.post("/api/orders")
@login_required
def api_create_order():
    data = json_body()
    if data is None:
        return fail("Send the details as JSON.")

    fulfilment = data.get("fulfilment")
    if fulfilment not in ("Pickup", "Delivery"):
        return fail("Choose pickup or delivery.")

    address = (data.get("address") or "").strip()[:255] if fulfilment == "Delivery" else ""
    if fulfilment == "Delivery" and not address:
        return fail("Enter a delivery address.")

    name = (data.get("name") or g.user["name"]).strip()[:100]
    phone = (data.get("phone") or g.user["phone"]).strip()[:30]
    note = (data.get("note") or "").strip()[:500]
    if not name:
        return fail("Enter your name.")
    if len(digits(phone)) < 9:
        return fail("Enter a phone number with at least 9 digits.")

    raw_items = data.get("items")
    if not isinstance(raw_items, list) or not raw_items:
        return fail("Your tray is empty.")

    wanted = {}
    for item in raw_items:
        try:
            product_id = int(item["id"])
            qty = int(item["qty"])
        except (KeyError, TypeError, ValueError):
            return fail("Something is wrong with your tray. Refresh the page and try again.")
        if qty < 1:
            return fail("Quantities must be at least 1.")
        wanted[product_id] = wanted.get(product_id, 0) + qty
    if any(qty > MAX_QTY for qty in wanted.values()):
        return fail(f"You can order up to {MAX_QTY} of each item. Call us for bigger orders.")

    ids = list(wanted)
    placeholders = ",".join(["%s"] * len(ids))
    rows = query(f"SELECT id, name, price, available FROM products WHERE id IN ({placeholders})", ids)
    found = {r["id"]: r for r in rows}
    for product_id in ids:
        row = found.get(product_id)
        if not row or not row["available"]:
            label = row["name"] if row else "An item in your tray"
            return fail(f"{label} is no longer available. Remove it and try again.", 409)

    # Prices always come from the database, never from the browser
    total = sum((found[pid]["price"] * qty for pid, qty in wanted.items()), Decimal("0"))

    db = get_db()
    try:
        with db.cursor() as cur:
            cur.execute(
                "INSERT INTO orders (user_id, contact_name, contact_phone, fulfilment, address, note, "
                "total, status, created_at) VALUES (%s, %s, %s, %s, %s, %s, %s, 'New', %s)",
                (g.user["id"], name, phone, fulfilment, address, note, total, utc_now()),
            )
            order_id = cur.lastrowid
            cur.executemany(
                "INSERT INTO order_items (order_id, product_id, product_name, qty, unit_price) "
                "VALUES (%s, %s, %s, %s, %s)",
                [(order_id, pid, found[pid]["name"], qty, found[pid]["price"]) for pid, qty in wanted.items()],
            )
        db.commit()
    except Exception:
        db.rollback()
        raise

    return jsonify(order=fetch_orders("o.id = %s", (order_id,))[0]), 201


@app.get("/api/orders")
@login_required
def api_list_orders():
    if g.user["role"] == "owner":
        orders = fetch_orders()
    else:
        orders = fetch_orders("o.user_id = %s", (g.user["id"],))
    return jsonify(orders=orders)


@app.patch("/api/orders/<int:order_id>")
@owner_required
def api_update_order(order_id):
    data = json_body()
    status = data.get("status") if data else None
    if status not in ORDER_STATUSES:
        return fail("Choose a valid status.")
    if not query("SELECT id FROM orders WHERE id = %s", (order_id,), one=True):
        return fail("Order not found.", 404)

    execute("UPDATE orders SET status = %s WHERE id = %s", (status, order_id))
    return jsonify(order=fetch_orders("o.id = %s", (order_id,))[0])


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)
