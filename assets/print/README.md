# Printables

Everything here is event-agnostic, so the same set works for every party.

| File | Print as | Notes |
|---|---|---|
| `cvs_prints/01–11-character-*.jpg` | 4x6 glossy photo prints | The core set. Shuffle and deal one per guest at the door: identity, faction, Civil War side and White Elephant power. Blank "Agent" line for a Sharpie. |
| `cvs_prints/12–13-character-*-EXTRA.jpg` | 4x6 | Invisible Woman and Gambit. Hand these out only after the core set is gone, so the factions stay even. |
| `cvs_prints/27–28-civil-war-slips.jpg` | 4x6 | Civil War (Salad Bowl): five Doom slips and the gold slip, three per print. Cut on the dashed lines. |
| `cvs_prints/14–26-contract.jpg` | 4x6 | Assassin contracts: one Say It and one Do It option each. Seal in A6 envelopes, blank on the outside. |
| `Doom_Contracts_Poster_24x36.jpg` | 24x36 poster | Assassin house rules |
| `White_Elephant_Poster_24x36.jpg` | 24x36 poster | Gift exchange rules, all 13 superpowers and the power rulings. No dollar amount, so it works for every group. |
| `Civil_War_Poster_24x36.jpg` | 24x36 poster | Avengers: Civil War as Salad Bowl: Team Cap vs. Team Iron Man, the six rounds, sip rules, Doom slips and the Infinity Stone powers |

At CVS: upload the 28 JPGs as 4x6 glossy (same-day pickup), turn off auto-crop/enhance; the three posters as 24x36 (they are 2:3, so nothing gets cropped).

## Regenerating

`build_prints.py` renders every file with Playwright (Chromium) and the fonts in `fonts/` (Anton,
Space Mono; SIL Open Font License). Character powers, contract options and poster copy are plain
lists at the top of the script.

```bash
pip install playwright && python -m playwright install chromium
python build_prints.py     # writes cvs_prints/ and the poster next to the script
```
