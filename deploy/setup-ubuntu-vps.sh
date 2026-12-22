#!/usr/bin/env bash
set -euo pipefail

# GNK EduSolution — Ubuntu VPS Setup Script (Hostinger / Ubuntu 22.04 / 24.04)
# Usage: sudo bash deploy/setup-ubuntu-vps.sh

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
echo ">>> Setting up GNK DriveVault in: $APP_DIR"

# 1. Install Node.js 22 if missing
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d 'v')" -lt 20 ]; then
  echo ">>> Installing Node.js 22..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

# 2. Install Nginx, Certbot, and PM2
apt-get update -y
apt-get install -y nginx certbot python3-certbot-nginx
if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2
fi

# 3. Install dependencies & build Vite production bundle
cd "$APP_DIR"
npm ci
npm run build

# 4. Prepare .env & persistent data folders
mkdir -p "$APP_DIR/data/demo-cache" "$APP_DIR/logs"
if [ ! -f "$APP_DIR/.env" ]; then
  cp "$APP_DIR/.env.vps.example" "$APP_DIR/.env"
  echo ">>> Created .env from .env.vps.example — PLEASE EDIT .env with ADMIN_USERNAME, ADMIN_PASSWORD, SESSION_SECRET & SHORTENER_API_KEY!"
fi

# 5. Start / Reload PM2
pm2 start deploy/ecosystem.config.cjs --update-env
pm2 save

# 6. Enable Nginx Virtual Host
cp "$APP_DIR/deploy/nginx-chat-notes.conf" /etc/nginx/sites-available/gnk-drivevault
ln -sf /etc/nginx/sites-available/gnk-drivevault /etc/nginx/sites-enabled/gnk-drivevault
nginx -t
systemctl reload nginx

echo ""
echo ">>> Setup complete!"
echo "Next steps:"
echo "  1) Edit $APP_DIR/.env (set ADMIN_USERNAME, ADMIN_PASSWORD, SESSION_SECRET, SHORTENER_API_KEY)"
echo "  2) Restart server: pm2 restart gnk-drivevault --update-env"
echo "  3) Point Hostinger DNS A-records for chat.gnkedu.online and notes.gnkedu.online to this VPS IP"
echo "  4) Enable free HTTPS SSL: certbot --nginx -d chat.gnkedu.online -d notes.gnkedu.online"
