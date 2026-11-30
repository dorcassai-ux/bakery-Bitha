# BITHA Bakery

A small ordering app for a bakery. Customers browse the menu, add items to a tray and place an order. The owner manages products and order status.

## Features

- Menu loaded from the database, with category filter and search
- Tray with quantity controls and a server-calculated total
- Customer sign-up, login and order history
- Owner dashboard: update order status, add and edit products

## Stack

HTML, CSS and JavaScript frontend, Flask API, MySQL database.

## Setup

1. Install dependencies:

   ```bash
   python3 -m venv venv && source venv/bin/activate
   pip install -r requirements.txt
   ```

2. Create the database and an app user:

   ```bash
   mysql -u root -p < schema.sql
   mysql -u root -p -e "CREATE USER 'bitha_app'@'localhost' IDENTIFIED BY 'your-password'; GRANT ALL ON bitha.* TO 'bitha_app'@'localhost';"
   ```

3. Copy `.env.example` to `.env` and fill in the values (`SECRET_KEY`, database details, owner login).

4. Load the owner account and starter products:

   ```bash
   python seed.py
   ```

5. Run the app:

   ```bash
   python app.py                                # development, http://127.0.0.1:5000
   gunicorn -w 2 -b 127.0.0.1:5000 app:app      # server
   ```

## Verify

- Open the site and confirm the products appear.
- Create a customer account, add items and place an order.
- Log in with the owner email from `.env`, open **Owner dashboard**, and change the order status.
- Log in as the customer again and confirm **My orders** shows the new status.

## Deployment notes

- Put nginx in front of gunicorn: `proxy_pass http://127.0.0.1:5000;` for `/`, with `Host` and `X-Forwarded-Proto` headers.
- Set `COOKIE_SECURE=true` once the site is served over HTTPS.
- Keep `.env` out of Git. On AWS, use RDS MySQL and set `DB_HOST` to its endpoint.
