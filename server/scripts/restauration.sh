#!/bin/sh
# Restaure une sauvegarde dans une base VIDE.
# Usage : DATABASE_URL=… BACKUP_PASSPHRASE=… sh scripts/restauration.sh <horodatage> [dossier]
set -eu
: "${DATABASE_URL:?}" "${BACKUP_PASSPHRASE:?}"
HORODATE=${1:?horodatage}
SOURCE=${2:-sauvegardes}
MEDIA_DIR=${MEDIA_DIR:-donnees/medias}
export BACKUP_PASSPHRASE
dechiffrer() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$1"; }
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
dechiffrer "$SOURCE/base-$HORODATE.dump.enc" > "$TMP/base.dump"
dechiffrer "$SOURCE/medias-$HORODATE.tar.enc" > "$TMP/medias.tar"
pg_restore --no-owner --exit-on-error --dbname="$DATABASE_URL" "$TMP/base.dump"
mkdir -p "$MEDIA_DIR"
tar -C "$MEDIA_DIR" -xf "$TMP/medias.tar"
echo "Restauration terminée."
