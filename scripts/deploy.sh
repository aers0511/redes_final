
#!/bin/bash
set -Eeuo pipefail

APP_DIR="/opt/netsuite"
APP_NAME="netsuite"
HEALTH_URL="http://127.0.0.1:3000/api/health"

export HOME="/home/azureuser"

# Cargar NVM si Node.js fue instalado mediante NVM
if [ -s "$HOME/.nvm/nvm.sh" ]; then
  source "$HOME/.nvm/nvm.sh"
fi

cd "$APP_DIR"

# Evitar despliegues simultáneos
exec 9>/tmp/netsuite-deploy.lock
flock -n 9 || {
  echo "Ya existe un despliegue en ejecución."
  exit 1
}

echo "===== INICIANDO DESPLIEGUE ====="

# No sobrescribir cambios locales
if [ -n "$(git status --porcelain)" ]; then
  echo "ERROR: Hay modificaciones locales en el repositorio."
  git status --short
  exit 1
fi

echo "===== DESCARGANDO CAMBIOS ====="
git fetch origin main
git merge --ff-only origin/main

echo "===== INSTALANDO DEPENDENCIAS ====="
if [ -f package-lock.json ]; then
  npm ci
else
  npm install
fi

echo "===== REINICIANDO NETSUITE ====="
pm2 restart "$APP_NAME" --update-env

echo "===== COMPROBANDO API ====="
for i in $(seq 1 15); do
  if curl -fsS "$HEALTH_URL"; then
    echo
    echo "===== DESPLIEGUE COMPLETADO ====="
    git log -1 --oneline
    exit 0
  fi
  sleep 2
done

echo "ERROR: NetSuite no respondió correctamente."
pm2 logs "$APP_NAME" --lines 60 --nostream
exit 1
