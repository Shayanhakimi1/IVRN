#!/bin/sh
# Nightly backup of webphysio (installed as /usr/local/sbin/webphysio-backup, run by
# /etc/cron.d/webphysio-backup at 03:30):
#   - the database: a full compressed dump every night, kept 14 days;
#   - uploads: an incremental snapshot. Each night is a complete-looking folder, but files that did
#     not change are hard links to the previous night's copy, so only new or changed files take
#     space. Snapshots are kept 14 days.
set -eu
DIR=/var/backups/webphysio
STAMP=$(date +%Y%m%d-%H%M)
mkdir -p "$DIR/db" "$DIR/uploads"
chmod 700 "$DIR"

sudo -u postgres pg_dump -Fc webphysio > "$DIR/db/db-$STAMP.dump"

LATEST="$DIR/uploads/latest"
if [ -d "$LATEST" ]; then
  rsync -a --delete --link-dest="$LATEST" /var/lib/webphysio/uploads/ "$DIR/uploads/$STAMP/"
else
  rsync -a --delete /var/lib/webphysio/uploads/ "$DIR/uploads/$STAMP/"
fi
# rsync copies the source folder's date; the snapshot's own date must be today for pruning.
touch "$DIR/uploads/$STAMP"
ln -sfn "$DIR/uploads/$STAMP" "$LATEST"

find "$DIR/db" -type f -name 'db-*.dump' -mtime +14 -delete
find "$DIR/uploads" -mindepth 1 -maxdepth 1 -type d -mtime +14 ! -name latest -exec rm -rf {} +
# Backups made by the earlier full-archive script.
find "$DIR" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'uploads-*.tar.gz' \) -mtime +14 -delete
