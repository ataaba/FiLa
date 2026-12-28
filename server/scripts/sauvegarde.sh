#!/bin/sh
# Sauvegarde chiffrée de la base et des médias (cahier des charges, 10.2).
# Usage : DATABASE_URL=… BACKUP_PASSPHRASE=… sh scripts/sauvegarde.sh [dossier]
set -eu
: "${DATABASE_URL:?}" "${BACKUP_PASSPHRASE:?}"
DEST=${1:-sauvegardes}
MEDIA_DIR=${MEDIA_DIR:-donnees/medias}
HORODATE=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$DEST" "$MEDIA_DIR"
chiffrer() { openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "$1"; }
export BACKUP_PASSPHRASE
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
pg_dump --format=custom --no-owner "$DATABASE_URL" > "$TMP/base.dump"
tar -C "$MEDIA_DIR" -cf "$TMP/medias.tar" .
chiffrer "$DEST/base-$HORODATE.dump.enc" < "$TMP/base.dump"
chiffrer "$DEST/medias-$HORODATE.tar.enc" < "$TMP/medias.tar"
echo "$HORODATE"
