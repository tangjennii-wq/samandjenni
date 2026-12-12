# Guest list (Supabase)

The guest list lives in Supabase, never in this repo (the repo is public).
This folder holds schema only. No names, emails or households.

## Who sees which events

One number per household, in `wedding_households.tier`:

| tier | sees |
|---|---|
| 1 | Thursday dinner, rehearsal dinner, Friday welcome party, wedding, Sunday brunch |
| 2 | rehearsal dinner, Friday welcome party, wedding |
| 3 | Friday welcome party, wedding |
| 4 | wedding only |

To move someone, change that one number. Name and email sign-ins both read it.
The view `wedding_guest_tiers` lists every household with its tier and the
names it can sign in with.

## Names guests can type

`wedding_guest_names` has one row per spelling (`name`, `hid`). Names are
stored lowercase, letters and single spaces only, apostrophes dropped:
`daniel obrien`, `lopez de silanes`. Add a row to let someone in under
another name. Nicknames like Alex/Alexander and a one-letter typo are already
handled by `guest_find()`.
