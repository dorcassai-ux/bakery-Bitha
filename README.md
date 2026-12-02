# BITHA Bakery: Cloud Deployment on AWS

A Flask web app for an online bakery, deployed on AWS with an EC2 server, an RDS MySQL database, nginx and gunicorn.
Built for the Codomax Digital internship, Module 03 (Cloud Services & Web App Deployment).

**Live demo:** http://51.20.131.99 (no Elastic IP, so the address changes if the instance is stopped and started)

## Architecture

```
Browser -> nginx (port 80) -> gunicorn (127.0.0.1:5000) -> Flask app -> RDS MySQL
                              EC2 (Amazon Linux 2023, eu-north-1)
```

## Features
- Menu with category filters and search
- Tray, account login and pickup or delivery orders
- Owner dashboard to manage orders and products

## AWS resources

| Service | Resource | Purpose |
|---|---|---|
| EC2 | `bakery`, t3.micro, eu-north-1a | Runs nginx, gunicorn and the app |
| RDS | `bitha-database`, MySQL, db.t4g.micro | Stores menu, accounts and orders |
| S3 | `bitha-bakery-storage-2026`, eu-north-1 | Object storage |
| IAM | `BithaBakeryEC2Role`, `BithaBakeryS3AccessPolicy` | S3 access through an instance role |
| CloudWatch | `BithaBakery-High-CPU` alarm, `/bitha/nginx/*` log groups | Monitoring and logs |

## Setup

On the EC2 instance:

```bash
# 1. Tools and code
sudo dnf update -y
sudo dnf install git python3 python3-pip nginx -y
git clone https://github.com/dorcassai-ux/bakery-Bitha.git
cd bakery-Bitha

# 2. Python environment
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# 3. Configuration (see the Configuration section below)
nano .env            # create it from the example file in the repo
chmod 600 .env       # readable by the owner only
```

4. **Check the database connection:**
   ```bash
   sudo dnf install mariadb105 -y
   mysql -h <rds-endpoint> -P 3306 -u admin -p
   ```
5. **Create the owner login (once):** `python seed.py`
6. **Run gunicorn as a service:** create `/etc/systemd/system/bakery.service`, then
   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now bakery
   ```
7. **Put nginx in front:** create `/etc/nginx/conf.d/bakery.conf` to proxy requests to `127.0.0.1:5000`, then
   ```bash
   sudo nginx -t
   sudo systemctl enable --now nginx
   ```

## Configuration

Settings are read from `.env` (an example with placeholders is in the repo):

| Variable | Purpose |
|---|---|
| `SECRET_KEY` | Signs login sessions |
| `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Database connection (on AWS, `DB_HOST` is the RDS endpoint) |
| `MYSQL_ROOT_PASSWORD` | Root password for a local MySQL setup |
| `COOKIE_SECURE` | Set to `true` once the site uses HTTPS |
| `OWNER_NAME`, `OWNER_EMAIL`, `OWNER_PASSWORD` | Used once by `seed.py` to create the owner login |

## Security
- The RDS database is created with the "Connect to an EC2 compute resource" option, which adds security groups so only the EC2 instance can reach it.
- Secrets live in `.env` with `chmod 600`, not in the code.
- The instance reaches S3 through an IAM role, with no keys stored on the server.

## Verification
- `systemctl status bakery` and `systemctl status nginx` show active (running)
- The `mysql` command connects to RDS and lists the databases
- The live URL shows the menu and the owner dashboard

![Live site](screenshots/20-live-site-menu.png)
![RDS available](screenshots/06-rds-database-available.png)
![EC2 running](screenshots/12-ec2-instance-running.png)
![CloudWatch alarm](screenshots/18-cloudwatch-cpu-alarm.png)

## Documentation
Full write-up with all screenshots: [docs/Bakery_Cloud_Deployment_Documentation.docx](docs/Bakery_Cloud_Deployment_Documentation.docx)
