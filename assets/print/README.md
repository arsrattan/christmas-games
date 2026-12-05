# Printables

Everything here is event-agnostic, so the same set works for every party.

| File | Print as | Notes |
|---|---|---|
| `cvs_prints/01–11-character-*.jpg` | 4x6 glossy photo prints | Shuffle and deal at the door. Identity, faction, Civil War side and White Elephant power. Blank "Agent" line for a Sharpie. |
| `cvs_prints/12–13-character-*-EXTRA.jpg` | 4x6 | Invisible Woman and Gambit: hold back for late arrivals so factions stay even (4/4/3 → 4/4/4 → 4/5/4) |
| `cvs_prints/14–26-contract.jpg` | 4x6 | Assassin contracts: one Say It and one Do It option each. Seal in A6 envelopes, blank on the outside. |
| `Doom_Contracts_Poster_16x20.jpg` | 16x20 poster | Assassin house rules |

At CVS: upload the 26 JPGs as 4x6 glossy (same-day pickup), turn off auto-crop/enhance; the poster as 16x20.

## Regenerating

`build_prints.py` renders every file with Playwright (Chromium) and the fonts in `fonts/` (Anton,
Space Mono; SIL Open Font License). Character powers, contract options and poster copy are plain
lists at the top of the script.

```bash
pip install playwright && python -m playwright install chromium
python build_prints.py     # writes cvs_prints/ and the poster next to the script
```
