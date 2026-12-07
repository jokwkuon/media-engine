# Resource registry

`registry.json` lists every framework, agent skill, asset library, character and motion-capture resource, editing, image and audio tool, and reusable creative example that Media Engine has used, installed or considered. It replaces `creative/asset-sources.json` (same 60 candidates, now with the full field set) and adds the tools.

Listing something here does not install it, download it or clear its files. Read `rules` in the JSON first.

## For creative agents

```bash
# What can I use for the V0 FitWithJim ad?
node production/resources/find.mjs --horizon v0
# What exists for an arcade-style piece (any horizon)?
node production/resources/find.mjs --style arcade-pixel
# Everything about captions
node production/resources/find.mjs --text caption
# Check the file after editing it
node production/resources/find.mjs --validate
```

Pick `v0` entries for V0 work. A `long-term` entry needs the owner's approval before it is installed, downloaded or paid for. `rejected` entries say why.

## Adding or changing an entry

Fill every field in `fields`. Use `unrecorded` rather than guessing a version, and the weakest true `verification` value. Link evidence (a path or commit) when you mark something `verified-run`. Individual assets used in a render keep creator, source URL and license in that production's own sources file, not here.
