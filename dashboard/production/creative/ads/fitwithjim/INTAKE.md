# FitWithJim raw footage intake

Large media never enters Git. FitWithJim functionality checks and filming are **PENDING** the owner's confirmation. Until the owner confirms the home test (and reports whether the edit control and history screen exist), leave this directory empty. Do not commit, copy, or attach raw files to a pull request.

This is the agreed upload folder from `FILMING_CHECKLIST.md`. Codex reads it when conforming. It does not create a Supabase bucket and it does not touch the hosted project.

## Local directory

From the repo root:

```text
dashboard/production-intake/fitwithjim/<shoot-date>/
```

`<shoot-date>` is the gym session date, `YYYY-MM-DD` (example: `dashboard/production-intake/fitwithjim/2026-12-07/`).

Drop files **directly** in that directory, using the exact filenames in `FILMING_CHECKLIST.md`. Examples:

- `fwj-raw-01-noisy-cam-t1.mov` … `t5.mov` and matching `fwj-raw-01-noisy-screen-t1.mp4` … `t5.mp4`
- `fwj-raw-07-vo-ad1.m4a`, `fwj-raw-07-vo-ad2.m4a`, `fwj-raw-07-vo-ad3.m4a`
- permission screenshot `fwj-raw-00-gym-permission.png` and any `fwj-raw-00-consent-NAME.mov`

`.gitignore` ignores `dashboard/production-intake/` and, under it, `.mov`, `.mp4`, `.m4a`, and `.wav`. `git check-ignore -v` on a new file must point at that directory before you treat the drop as safe. Do not force-add these paths.

Conformed clips and renders stay in git-ignored `dashboard/production-output/`. The intake directory is the only place for the untouched camera, screen, and voice-memo files.

## Checksum manifest

Before conform, write `intake-manifest.json` in the same shoot directory (it is git-ignored with the media). One object per media file: `filename`, `bytes`, `sha256`, `duration` (seconds, from ffprobe).

From `dashboard/`, with the files already in place:

```bash
export SHOOT_DATE=YYYY-MM-DD
export INTAKE="production-intake/fitwithjim/$SHOOT_DATE"
export MEDIA_FFPROBE="${MEDIA_FFPROBE:-ffprobe}"
python3 - << 'PY'
import hashlib, json, os, subprocess
intake = os.environ["INTAKE"]
ffprobe = os.environ["MEDIA_FFPROBE"]
suffixes = (".mov", ".mp4", ".m4a", ".wav", ".png")
files = []
for name in sorted(os.listdir(intake)):
    if name == "intake-manifest.json" or not name.lower().endswith(suffixes):
        continue
    path = os.path.join(intake, name)
    if not os.path.isfile(path):
        continue
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    probe = subprocess.run(
        [ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
        check=True, capture_output=True, text=True)
    files.append({
        "filename": name,
        "bytes": os.path.getsize(path),
        "sha256": digest.hexdigest(),
        "duration": round(float(probe.stdout.strip()), 3),
    })
document = {"shoot_date": os.environ["SHOOT_DATE"], "files": files}
with open(os.path.join(intake, "intake-manifest.json"), "w", encoding="utf-8") as handle:
    json.dump(document, handle, indent=2)
    handle.write("\n")
print(f"wrote {len(files)} entries to {intake}/intake-manifest.json")
PY
```

Confirm every checklist keeper is listed, then leave the manifest next to the files. Do not copy it into the repo.

## Conform reads this directory

`scripts/conform.sh` reads `$ASSET_ROOT/raw`. Point that path at the intake directory with a symlink so the bytes stay in `production-intake/` and are not duplicated into a tracked tree. Still from `dashboard/`:

```bash
export ROOT=production-output/asset-vault/fwj-ads
export OUT=production-output/fwj-ads
export HF=production/creative/ads/fitwithjim
mkdir -p "$INTAKE" "$ROOT/compositions" "$OUT/final"
if [ -d "$ROOT/raw" ] && [ ! -L "$ROOT/raw" ]; then
  echo "refusing to replace a real $ROOT/raw directory; move those files into $INTAKE first" >&2
  exit 1
fi
ln -sfn "$PWD/$INTAKE" "$ROOT/raw"
cp "$HF/compositions/"*.html "$ROOT/compositions/"
bash "$HF/scripts/conform.sh" "$ROOT"
```

`$ROOT/raw` must resolve to `production-intake/fitwithjim/$SHOOT_DATE`. Conform writes engine-ready files to `$ROOT/conformed/` (git-ignored `production-output/`). The rest of the run order in `README.md` is unchanged.

## Optional private Storage backup (UNRUN)

A private Supabase Storage bucket can hold an owner-scoped backup of one shoot. **Do not create it. Do not run the SQL or CLI below. Do not link or modify the hosted project from this handoff.** These commands are for a later, separate change after the owner asks for a backup.

This is not `media-engine-assets` (private brand images, 6 MB cap) and not `media-engine-production` (render artifacts). Raw gym footage does not belong in either bucket.

| | |
| --- | --- |
| Bucket id and name | `fwj-raw-intake` |
| Public | `false` (no public URL, no anon policy) |
| Object path | `{owner_uuid}/fitwithjim/{shoot-date}/{filename}` |
| Access | authenticated owner only: the first folder must equal `auth.uid()` |

`supabase storage cp` can create a bucket when the destination is missing, and that bucket would not have the policies below. Do not upload until this SQL has been reviewed and applied on purpose.

```sql
-- UNRUN. Do not apply. Not a migration in this repo.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'fwj-raw-intake',
  'fwj-raw-intake',
  false,
  2147483648,
  array['video/quicktime', 'video/mp4', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav', 'image/png', 'application/json']
)
on conflict (id) do nothing;

create policy fwj_raw_intake_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'fwj-raw-intake'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy fwj_raw_intake_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'fwj-raw-intake'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] = 'fitwithjim'
    and array_length(storage.foldername(name), 1) = 3
  );

create policy fwj_raw_intake_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'fwj-raw-intake'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
```

There is no policy for `anon` or `public`, and no policy that allows listing another owner's prefix. The 2 GiB `file_size_limit` is the bucket cap to review later; the hosted project's upload limit has to allow the real files before any upload.

```bash
# UNRUN. Do not execute. Requires the private bucket and owner policies above to already exist.
# OWNER_ID is the auth.users id of the person who may read the shoot. Do not use the service role to share the prefix.
supabase storage cp --experimental --remote \
  "dashboard/production-intake/fitwithjim/$SHOOT_DATE/fwj-raw-01-noisy-cam-t1.mov" \
  "ss:///fwj-raw-intake/${OWNER_ID}/fitwithjim/${SHOOT_DATE}/fwj-raw-01-noisy-cam-t1.mov"
# Repeat for each filename in intake-manifest.json, including intake-manifest.json itself.
# Do not pass -r until the destination prefix is the owner uuid above.
```
