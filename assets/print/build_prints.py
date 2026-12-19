"""Render Merry Doomsday cards as 4x6 (1800x1200 px @ 300 dpi) JPGs for CVS photo printing."""
import json, os, random, html, shutil
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "cvs_prints")
FONTS = os.path.join(HERE, "fonts")

# Popularity order, most to least.
CHARS = [
    ("Iron Man", "Tony Stark", "Avengers", "Iron Man", "The Snap", "After the final turn, swap your gift with anyone's, as long as it isn't frozen."),
    ("Spider-Man", "Peter Parker", "Avengers", "Iron Man", "Web-Sling", "Steal a gift. The person you took it from has to open a new gift instead of stealing."),
    ("Captain America", "Steve Rogers", "Avengers", "Cap", "Shield", "Block one steal of your gift. The thief has to pick a different move."),
    ("Thor", "Odinson", "Avengers", "Cap", "Bifrost", "Beam out of a bad gift: send yours back to the pile, opened, and unwrap a new one."),
    ("Hulk", "Bruce Banner", "Avengers", "Cap", "Smash", "Unwrap two gifts at once and keep one. The other goes back to the pile, opened."),
    ("Wolverine", "Logan", "X-Men", "Cap", "Healing Factor", "Steal your gift right back, ignoring the no-steal-back rule."),
    ("Mr. Fantastic", "Reed Richards", "Fantastic Four", "Iron Man", "Elastic Reach", "Steal a frozen gift."),
    ("Professor X", "Charles Xavier", "X-Men", "Iron Man", "Telepathy", "Peek inside up to two unopened gifts before choosing."),
    ("Phoenix", "Jean Grey", "X-Men", "Iron Man", "Dark Phoenix Rising", "Once your gift has been stolen, take any gift, frozen included."),
    ("Cyclops", "Scott Summers", "X-Men", "Cap", "Optic Blast", "Blast open two unopened gifts. Keep the one you want; the other goes back to the pile, opened."),
    ("The Thing", "Ben Grimm", "Fantastic Four", "Cap", "Clobberin' Time", "Make one steal nothing can block, and that gift can't be stolen from you until your next turn."),
    ("Gambit", "Remy LeBeau", "X-Men", "Cap", "Charged Card", "Challenge any player to a high-card draw. Win and you swap gifts; lose and you keep yours."),
    ("Human Torch", "Johnny Storm", "Fantastic Four", "Cap", "Flame On", "Make your gift too hot to touch: it freezes instantly, even with fewer than 3 steals."),
    ("Invisible Woman", "Sue Storm", "Fantastic Four", "Iron Man", "Vanish", "Your gift can't be stolen for the next 5 turns. Use it any time, even to cancel a steal of your gift."),
    ("Sentry", "Bob Reynolds", "Thunderbolts", "Floater", "The Void", "Erase any opened gift from its owner, who must open a new one. The erased gift sits in the center; the next player may take it instead of opening."),
    ("Black Widow", "Natasha Romanoff", "Avengers", "Iron Man", "Widow's Bite", "Cancel a power as it's announced, even The Snap or Clobberin' Time. Both cards are spent."),
    ("Rogue", "Anna Marie", "X-Men", "Iron Man", "Absorption", "Copy one power that already took effect. Follow its timing. No canceled powers or second Snap."),
    ("Storm", "Ororo Munroe", "X-Men", "Cap", "Lightning Strike", "Between moves before The Snap, swap any two players' unfrozen gifts. Neither has to be yours."),
    ("Ms. Marvel", "Kamala Khan", "Fantastic Four", "Cap", "Embiggen", "Open a wrapped gift on your turn. Keep it or swap for another player's unfrozen gift."),
    ("She-Hulk", "Jennifer Walters", "Fantastic Four", "Iron Man", "Hulk Smash", "Thaw one frozen gift before a steal. Set it to two steals. The next successful steal refreezes it."),
]
BYNAME = {c[0]: c for c in CHARS}

CONTRACTS = [
    # Say it: one word or a short phrase you can trick out of someone in conversation.
    ("say", "Kegel"), ("say", "Throuple"), ("say", "Thong"), ("say", "Spank"), ("say", "Cougar"),
    ("say", "Gremlin"), ("say", "Bootylicious"), ("say", "Pube"), ("say", "Toot"), ("say", "Juicy"),
    ("say", "Llama"), ("say", "Dumpster fire"), ("say", "Gonorrhea"),
    # Do it: you can ask once; each one costs the target a little dignity.
    ("do", "Fart on someone (a fake with sound effects counts)"), ("do", "Twerk for five full seconds"),
    ("do", "Propose to someone on one knee"), ("do", "Let you draw a mustache on them in washable marker"),
    ("do", "Eat a spoonful of mustard"), ("do", "Act out a dramatic death scene, collapse and all"),
    ("do", "Sniff someone's socked foot"), ("do", "Wear a gift bow on their head for 10 minutes"),
    ("do", "Give someone a piggyback ride across the room"), ("do", "Serenade someone on one knee for 10 seconds"),
    ("do", "Moo as loud as they can"), ("do", "Talk like a pirate for a full minute"),
    ("do", "Let you feed them a bite of food, airplane-style"),
]

# Deal the core cards first; add the extras only once every core card is out (keeps factions even).
CORE_SET = ["Iron Man", "Spider-Man", "Captain America", "Thor",
            "Wolverine", "Professor X", "Phoenix", "Cyclops",
            "The Thing", "Human Torch", "Mr. Fantastic",
            "Invisible Woman", "Gambit", "Black Widow", "Rogue", "Storm", "Ms. Marvel", "She-Hulk"]
EXTRA_SET = []

# 24x36 posters: 2:3 layout, rendered at 200 dpi (4800 x 7200 px).
POSTER_W, POSTER_H, POSTER_SCALE = 1440, 2160, 10 / 3

FACTION = {"Avengers": "#C0392F", "Fantastic Four": "#5AA9E6", "X-Men": "#E7B93C"}
e = html.escape

import math
def _lights():
    bulbs = []
    cols = ["#D0504B", "#D2A949", "#4FA36B", "#5AA9E6", "#F1EBDA"]
    pts = []
    for i in range(0, 41):
        x = 20 + i * 41.5
        y = 30 + 26 * (1 - math.cos((i % 8) / 8 * 2 * math.pi)) / 2
        pts.append((x, y))
    path = "M" + " L".join(f"{x:.1f},{y:.1f}" for x, y in pts)
    for i, (x, y) in enumerate(pts):
        if i % 2: continue
        c = cols[(i // 2) % len(cols)]
        bulbs.append(f'<rect x="{x-5:.1f}" y="{y-2:.1f}" width="10" height="9" fill="#556B5C"/>'
                     f'<ellipse cx="{x:.1f}" cy="{y+20:.1f}" rx="10" ry="15" fill="{c}"/>'
                     f'<ellipse cx="{x:.1f}" cy="{y+20:.1f}" rx="22" ry="26" fill="{c}" opacity=".18"/>')
    return (f'<svg class="lights" viewBox="0 0 1700 110" width="1700" height="110">'
            f'<path d="{path}" stroke="#556B5C" stroke-width="3" fill="none"/>{"".join(bulbs)}</svg>')

def _holly(rot=0):
    leaf = "M0,0 C20,-18 40,-14 52,-34 C58,-18 74,-16 86,-24 C80,-6 92,4 104,2 C88,16 70,12 60,24 C48,14 26,18 0,0 Z"
    return (f'<svg class="holly" viewBox="-110 -110 220 220" width="230" height="230" style="transform:rotate({rot}deg)">'
            f'<path d="{leaf}" fill="#2F7A4B" stroke="#1E5233" stroke-width="3" transform="rotate(-20)"/>'
            f'<path d="{leaf}" fill="#3B8F58" stroke="#1E5233" stroke-width="3" transform="rotate(200) scale(1,-1)"/>'
            f'<path d="{leaf}" fill="#2F7A4B" stroke="#1E5233" stroke-width="3" transform="rotate(95)"/>'
            f'<circle cx="-6" cy="-8" r="14" fill="#C8423F"/><circle cx="14" cy="4" r="14" fill="#D0504B"/>'
            f'<circle cx="-4" cy="16" r="14" fill="#B83A37"/>'
            f'<circle cx="-10" cy="-12" r="4" fill="#fff" opacity=".6"/></svg>')

def _flake(x, y, size, op):
    arms = "".join(f'<g transform="rotate({a})"><line x1="0" y1="0" x2="0" y2="-40" />'
                   f'<line x1="0" y1="-24" x2="-10" y2="-34"/><line x1="0" y1="-24" x2="10" y2="-34"/></g>'
                   for a in range(0, 360, 60))
    return (f'<svg class="flake" style="left:{x}px;top:{y}px;opacity:{op}" viewBox="-45 -45 90 90" '
            f'width="{size}" height="{size}"><g stroke="#F1EBDA" stroke-width="4" stroke-linecap="round">{arms}</g></svg>')

DECOR = (_lights()
         + '<div class="holly-a">' + _holly(0) + '</div>'
         + '<div class="holly-b">' + _holly(180) + '</div>'
         + _flake(1420, 860, 70, .16) + _flake(1560, 980, 46, .12) + _flake(760, 900, 54, .10)
         + _flake(1640, 760, 38, .14) + _flake(230, 990, 40, .08))
DECOR_CSS = """
.lights { position:absolute; left:50px; top:22px; z-index:3; }
.holly-a { position:absolute; right:22px; bottom:20px; z-index:3; }
.holly-b { position:absolute; left:14px; bottom:24px; z-index:3; transform:scale(.62); transform-origin:bottom left; }
.flake { position:absolute; z-index:1; }
"""

import base64
def _b64(f): return base64.b64encode(open(os.path.join(FONTS, f), "rb").read()).decode()
A, SM, SMB = _b64("Anton-Regular.ttf"), _b64("SpaceMono-Regular.ttf"), _b64("SpaceMono-Bold.ttf")
BASE_CSS = f"""
@font-face {{ font-family: Anton; src: url(data:font/ttf;base64,{A}); }}
@font-face {{ font-family: SpaceMono; src: url(data:font/ttf;base64,{SM}); }}
@font-face {{ font-family: SpaceMono; font-weight: 700; src: url(data:font/ttf;base64,{SMB}); }}
:root {{ --ground:#0F1E18; --plate:#172B22; --edge:#35503F; --brass:#D2A949; --holly:#D0504B; --ink:#F1EBDA; --dim:#AEB6A8; }}
* {{ box-sizing: border-box; margin: 0; }}
html, body {{ width: 1800px; height: 1200px; overflow: hidden; }}
body {{ background: var(--ground); color: var(--ink); font-family: Inter, sans-serif;
  background-image: radial-gradient(circle at 50% -20%, rgba(210,169,73,.18), transparent 60%),
  repeating-linear-gradient(135deg, rgba(255,255,255,.025) 0 3px, transparent 3px 14px); }}
.mono {{ font-family: SpaceMono, monospace; letter-spacing: .14em; text-transform: uppercase; }}
.display {{ font-family: Anton, Impact, sans-serif; text-transform: uppercase; line-height: .95; }}
"""


def char_html(guest, ch):
    name, real, fac, side, pname, ptext = ch
    acc = FACTION[fac]
    side_txt = "Floater" if side == "Floater" else f"Team {side}"
    extra = " In Civil War you join whichever side is short." if side == "Floater" else ""
    nsize = 190 if len(name) <= 9 else (150 if len(name) <= 12 else 125)
    psize = 110 if len(pname) <= 12 else (88 if len(pname) <= 17 else 74)
    return f"""<style>{BASE_CSS}
.card {{ position:absolute; inset:70px; border:5px solid {acc}; outline:2px solid var(--brass); outline-offset:-20px;
  display:grid; grid-template-columns: minmax(0,1.12fr) minmax(0,1fr); }}
.left, .right {{ min-width:0; }}
.left {{ padding:70px 60px 60px 70px; display:flex; flex-direction:column; border-right:3px dashed var(--edge); }}
.right {{ padding:70px 70px 60px 60px; display:flex; flex-direction:column; background:rgba(0,0,0,.18); }}
.top {{ display:flex; justify-content:space-between; font-size:30px; color:var(--brass); }}
.lbl {{ font-size:28px; color:var(--dim); margin-top:44px; }}
.blank {{ height:72px; border-bottom:3px solid var(--edge); width:78%; margin-top:6px; }}
{DECOR_CSS}
.name {{ font-size:{nsize}px; color:{acc}; margin-top:24px; filter:brightness(1.12); }}
.real {{ font-size:40px; color:var(--dim); margin-top:14px; }}
.chips {{ margin-top:auto; margin-left:40px; display:flex; gap:40px; white-space:nowrap; border-top:2px solid var(--brass); padding-top:26px; }}
.chip b {{ display:block; font-size:44px; font-weight:700; margin-top:4px; }}
.chip span {{ font-size:24px; color:var(--dim); }}
.pname {{ font-size:{psize}px; color:var(--brass); margin-top:40px; }}
.ptext {{ font-size:46px; line-height:1.3; margin-top:30px; }}
.foot {{ margin-top:auto; margin-right:150px; font-size:31px; line-height:1.4; color:var(--dim); border-top:2px solid var(--edge); padding-top:22px; }}
</style>
<div class="card" style="z-index:2">
 <div class="left">
  <div class="top mono"><span>Merry Doomsday</span><span>Holiday 2026</span></div>
  <div class="lbl mono">Agent</div><div class="blank"></div>
  <div class="name display">{e(name)}</div><div class="real">{e(real)}</div>
  <div class="chips">
   <div class="chip"><span class="mono">Faction</span><b>{fac}</b></div>
   <div class="chip"><span class="mono">Civil War</span><b>{side_txt}</b></div>
  </div>
 </div>
 <div class="right">
  <div class="top mono"><span>Superpower</span><span style="color:var(--holly)">Once per game</span></div>
  <div class="pname display">{e(pname)}</div>
  <div class="ptext">{e(ptext)}</div>
  <div class="foot">White Elephant only. Announce it out loud, then hand this card to the host.{extra}</div>
 </div>
</div>{DECOR}"""


def contract_half(kind, text):
    verb = "Get your target to say" if kind == "say" else "Get your target to"
    tag = "Say it" if kind == "say" else "Do it"
    shown = f"&ldquo;{e(text)}&rdquo;" if kind == "say" else e(text)
    n = len(text)
    size = 150 if n <= 8 else (118 if n <= 14 else (96 if n <= 22 else 80))
    rule = ("You can't ask them to say it or make them read it. Trick them."
            if kind == "say" else
            "You can ask once. If they say no, that door is closed: find another way. Never reveal the contract. It has to happen in front of you.")
    return f"""<div class="half">
  <div class="top mono"><span>Latverian Contract</span><span class="tag">{tag}</span></div>
  <div class="who">Your target is the name on the envelope.</div>
  <div class="lbl mono">{verb}</div>
  <div class="word display">{shown}</div>
  <div class="rule">{rule}</div>
  <div class="steps">When it happens: <b>&ldquo;Doom sends his regards.&rdquo;</b> Show this card. They drink and hand you their envelope. Their contract is now yours.</div>
</div>"""


def contract_html(a, b):
    return f"""<style>{BASE_CSS}
.wrap {{ position:absolute; inset:0; display:grid; grid-template-columns:1fr 1fr; }}
.half {{ margin:60px; border:5px solid var(--brass); outline:2px solid var(--edge); outline-offset:-18px;
  padding:56px 50px 48px; display:flex; flex-direction:column; }}
.cut {{ position:absolute; left:900px; top:0; bottom:0; border-left:3px dashed #5E7466; }}
.top {{ display:flex; justify-content:space-between; font-size:24px; color:var(--brass); }}
.tag {{ color:var(--ground); background:var(--holly); padding:2px 12px; letter-spacing:.12em; }}
.who {{ font-size:32px; color:var(--dim); margin-top:36px; line-height:1.3; }}
.lbl {{ font-size:24px; color:var(--dim); margin-top:36px; }}
.word {{ color:var(--holly); margin-top:14px; font-size:VAR; }}
.rule {{ font-size:30px; line-height:1.35; margin-top:28px; }}
.steps {{ margin-top:auto; font-size:27px; line-height:1.4; color:var(--dim); border-top:2px solid var(--edge); padding-top:20px; }}
.steps b {{ color:var(--ink); }}
</style><div class="wrap">{a}{b}</div><div class="cut"></div>"""


def sized(half_html, text):
    n = len(text)
    size = 150 if n <= 8 else (118 if n <= 14 else (92 if n <= 22 else 76))
    return half_html.replace('class="word display"', f'class="word display" style="font-size:{size}px"')


def rules_html():
    items = [
        ("The draw", "Once everyone has arrived, write your name on a sealed envelope and drop it in the bowl. Everyone draws one. Draw yourself? Draw again."),
        ("Your contract", "The name on the envelope is your target. Say it: you can't ask them to say it. Do it: you can ask once."),
        ("The kill", "When it happens, say \"Doom sends his regards\" within 10 seconds and show the card. They drink and hand you their envelope."),
        ("The fallen", "Add your name to Doom's Ledger. You still play every other game."),
        ("False alarm", "Call a kill that didn't happen? You drink."),
        ("Full circle", "Inherit your own name? You've cleared your corner of the multiverse. You're safe."),
        ("Late arrival", "Take any living player's envelope. They get a fresh one with your name on it."),
        ("Endgame", "Hunting stops at Ornament Judging. +1 per kill, +5 to everyone still alive."),
    ]
    rows = "".join(f"<div class='r'><b>{h}</b><span>{e(t)}</span></div>" for h, t in items)
    return f"""<style>{BASE_CSS}
.card {{ position:absolute; inset:70px; border:5px solid var(--holly); outline:2px solid var(--brass); outline-offset:-20px; padding:60px 80px; }}
.top {{ display:flex; justify-content:space-between; font-size:28px; color:var(--brass); }}
h1 {{ font-size:110px; margin-top:20px; }}
.grid {{ display:grid; grid-template-columns:1fr 1fr; gap:26px 70px; margin-top:30px; }}
.r b {{ display:block; font-size:34px; color:var(--brass); }}
.r span {{ display:block; font-size:28px; line-height:1.35; color:var(--ink); margin-top:4px; }}
.note {{ position:absolute; left:80px; right:80px; bottom:52px; font-size:26px; color:var(--dim); }}
</style>
<div class="card">
 <div class="top mono"><span>Assassin · House rules</span><span>Merry Doomsday</span></div>
 <h1 class="display">Doom's Contracts</h1>
 <div class="grid">{rows}</div>
 <div class="note">Nobody has to do anything they're not into. A no just means find another way.</div>
</div>"""


def pair_html(say, do):
    def side(kind, text):
        tag = "Say it" if kind == "say" else "Do it"
        verb = "Get them to say" if kind == "say" else "Get them to"
        shown = f"&ldquo;{e(text)}&rdquo;" if kind == "say" else e(text)
        n = len(text)
        size = 170 if n <= 8 else (124 if n <= 14 else (100 if n <= 22 else 86))
        rule = ("You can't ask them to say it or make them read it."
                if kind == "say" else
                "You can ask once. If they say no, find another way.")
        return f"""<div class="opt"><div class="tag mono">{tag}</div><div class="lbl mono">{verb}</div>
        <div class="word display" style="font-size:{size}px">{shown}</div><div class="rule">{rule}</div></div>"""
    return f"""<style>{BASE_CSS}
.card {{ position:absolute; inset:60px; border:5px solid var(--brass); outline:2px solid var(--edge); outline-offset:-18px;
  padding:56px 64px 46px; display:flex; flex-direction:column; z-index:2; }}
.top {{ display:flex; justify-content:space-between; font-size:26px; color:var(--brass); }}
.who {{ font-size:36px; margin-top:24px; }}
.who b {{ color:var(--brass); }}
.opts {{ display:grid; grid-template-columns:1fr auto 1fr; gap:40px; margin-top:26px; flex:1; }}
.or {{ align-self:center; font-family:Anton, sans-serif; font-size:56px; color:var(--dim); }}
.opt {{ min-width:0; border-top:3px solid var(--holly); padding-top:20px; }}
.tag {{ display:inline-block; font-size:22px; color:var(--ground); background:var(--holly); padding:2px 12px; }}
.lbl {{ font-size:22px; color:var(--dim); margin-top:20px; }}
.word {{ color:var(--holly); margin-top:10px; }}
.rule {{ font-size:32px; line-height:1.35; color:var(--dim); margin-top:22px; }}
.steps {{ font-size:28px; line-height:1.4; color:var(--dim); border-top:2px solid var(--edge); padding-top:18px; }}
.steps b {{ color:var(--ink); }}
{DECOR_CSS}
.lights {{ left:50px; top:12px; }}
</style>
<div class="card">
 <div class="top mono"><span>Latverian Contract</span><span>Eyes only · Merry Doomsday</span></div>
 <div class="who">Your target is the name on the envelope. Pull off <b>either one</b>.</div>
 <div class="opts">{side("say", say)}<div class="or">OR</div>{side("do", do)}</div>
 <div class="steps">When it happens: <b>&ldquo;Doom sends his regards.&rdquo;</b> Show this card. They drink and hand you their envelope. Their contract is now yours.</div>
</div>{DECOR.replace('<div class="holly-b">', '<div class="holly-b" hidden>')}"""


def poster_html():
    steps = [
        ("01", "The draw", "Once everyone has arrived, write your name on a sealed envelope and drop it in the bowl. Draw one. Draw yourself? Draw again."),
        ("02", "Your contract", "The name on the envelope is your target. Inside are two ways to take them out: something to make them SAY, or something to make them DO. Pull off either one."),
        ("03", "Say it", "You can't ask them to say it, and you can't make them read it. Trick them."),
        ("04", "Do it", "You can ask once. If they say no, that door is closed. It has to happen in front of you."),
        ("05", "The kill", "The moment it happens, say “Doom sends his regards” and show your card. Miss the 10-second window and it doesn't count."),
        ("06", "The fallen", "Drink. Hand over your envelope: your target is now theirs. Sign Doom's Ledger. You still play every other game."),
    ]
    more = [
        ("False alarm", "Call a kill that didn't happen? You drink."),
        ("Full circle", "Inherit your own name? Your corner of the multiverse is clear. You're safe."),
        ("Late arrival", "Take any living player's envelope. They get a fresh one with your name on it."),
        ("Endgame", "Hunting stops at Ornament Judging. +1 per kill. +5 to everyone still standing."),
    ]
    rows = "".join(f"<div class='st'><div class='n display'>{n}</div><div><h3>{h}</h3><p>{e(t)}</p></div></div>" for n, h, t in steps)
    side = "".join(f"<div class='m'><h4 class='mono'>{h}</h4><p>{e(t)}</p></div>" for h, t in more)
    return f"""<style>{BASE_CSS}
html, body {{ width:{POSTER_W}px; height:{POSTER_H}px; }}
.p {{ position:absolute; inset:60px; border:6px solid var(--holly); outline:2px solid var(--brass); outline-offset:-22px; padding:96px 90px 64px; z-index:2; display:flex; flex-direction:column; }}
.kick {{ font-size:30px; color:var(--brass); display:flex; justify-content:space-between; }}
h1 {{ font-size:160px; margin-top:16px; }}
h1 span {{ color:var(--brass); display:block; }}
.sub {{ font-size:36px; color:var(--dim); margin-top:24px; max-width:1200px; line-height:1.35; }}
.grid {{ display:grid; grid-template-columns:1.6fr 1fr; gap:64px; margin-top:44px; }}
.st {{ display:grid; grid-template-columns:100px 1fr; gap:20px; padding:16px 0; border-top:2px solid var(--edge); }}
.n {{ font-size:72px; color:var(--holly); }}
h3 {{ font-size:38px; color:var(--ink); }}
.st p {{ font-size:28px; line-height:1.38; color:var(--dim); margin-top:6px; }}
.rail {{ border-left:3px dashed var(--edge); padding-left:56px; display:flex; flex-direction:column; gap:40px; }}
.m h4 {{ font-size:28px; color:var(--brass); }}
.m p {{ font-size:29px; line-height:1.4; margin-top:8px; }}
.quote {{ margin-top:auto; border:3px solid var(--brass); padding:30px; text-align:center; }}
.quote .display {{ font-size:72px; color:var(--brass); }}
.quote .mono {{ font-size:22px; color:var(--dim); margin-top:10px; }}
.foot {{ margin-top:auto; font-size:26px; color:var(--dim); border-top:2px solid var(--edge); padding-top:22px; }}
.lights {{ left:-50px; top:28px; }}
.holly-a {{ right:20px; bottom:20px; transform:scale(1.4); transform-origin:bottom right; }}
.holly-b, .flake {{ display:none; }}
</style>
<div class="p">
 <div class="kick mono"><span>Assassin · House rules</span><span>Merry Doomsday</span></div>
 <h1 class="display">Doom's <span>Contracts</span></h1>
 <div class="sub">Everyone is hunting someone. Someone is hunting you. Watch what you say, and watch what you do.</div>
 <div class="grid"><div>{rows}</div>
  <div class="rail">{side}<div class="quote"><div class="display">&ldquo;Doom sends his regards.&rdquo;</div><div class="mono">Say it. Show it. Collect.</div></div></div></div>
 <div class="foot">Nobody has to do anything they're not into. A no just means find another way.</div>
</div>{DECOR}"""


CW_STONES = [
    ("Space", "#3b82f6", "Send one slip the other team guessed this round back into the bowl."),
    ("Mind", "#f5c542", "Borrow one opponent as an extra guesser for your team's next turn."),
    ("Reality", "#e0413a", "The other team's next clue-giver must use an accent of your choice."),
    ("Power", "#9b5cf6", "Your team's next correct slip counts triple."),
    ("Time", "#2fbf71", "Add 20 seconds to your team's turn."),
    ("Soul", "#f2913d", "Name a player you love on the other team. They take two shots."),
]


GEM_CUTS = {
    # Plain gemstone cuts (not any film prop design): emerald, marquise, pear, round, hexagon, oval.
    "Space": ("M8,4 H32 L38,10 V30 L32,36 H8 L2,30 V10 Z", "M12,9 H28 L33,14 V26 L28,31 H12 L7,26 V14 Z"),
    "Mind": ("M20,1 C33,10 33,30 20,39 C7,30 7,10 20,1 Z", "M20,8 C27,14 27,26 20,32 C13,26 13,14 20,8 Z"),
    "Reality": ("M20,2 C28,14 35,20 35,27 A15,15 0 0 1 5,27 C5,20 12,14 20,2 Z", "M20,12 C25,19 29,23 29,28 A9,9 0 0 1 11,28 C11,23 15,19 20,12 Z"),
    "Power": ("M20,2 A18,18 0 1 1 19.9,2 Z", "M20,10 L29,16 L29,25 L20,31 L11,25 L11,16 Z"),
    "Time": ("M20,2 L36,11 V29 L20,38 L4,29 V11 Z", "M20,10 L28,15 V25 L20,30 L12,25 V15 Z"),
    "Soul": ("M20,2 A14,18 0 1 1 19.9,2 Z", "M20,9 A8,11 0 1 1 19.9,9 Z"),
}


def gem_svg(color, size=64, stone="Power"):
    outer, inner = GEM_CUTS.get(stone, GEM_CUTS["Power"])
    gid = f"g{stone}"
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 40 40"><defs><radialGradient id="{gid}" cx="35%" cy="30%" r="75%">'
            f'<stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".4" stop-color="{color}"/>'
            f'<stop offset="1" stop-color="{color}" stop-opacity=".6"/></radialGradient></defs>'
            f'<path d="{outer}" fill="url(#{gid})" stroke="{color}" stroke-width="1.4"/>'
            f'<path d="{inner}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.1"/>'
            f'<ellipse cx="14" cy="12" rx="4" ry="2.4" fill="#fff" opacity=".55" transform="rotate(-30 14 12)"/></svg>')


SB_ROUNDS = [
    ("1", "Talk", "Say anything except the name or any word in it.", "60s"),
    ("2", "One Word", "Exactly one word per slip. Choose wisely.", "60s"),
    ("3", "Charades", "Act it out. No sounds at all.", "60s"),
    ("4", "Sound Effects", "Noises only. No words, no gestures.", "75s"),
    ("5", "Statues", "One frozen pose per slip. Change poses, but don't move in one.", "75s"),
    ("6", "Endgame", "Your whole team acts it out together. One guesser, rotating.", "75s"),
]
SB_SIPS = [
    ("The clue-giver says the name, or part of it", "Clue-giver sips. That slip is dead for the turn."),
    ("Each skip after your one free skip", "Clue-giver sips."),
    ("The other team steals your last slip", "Clue-giver sips."),
    ("Your team loses a round", "Everyone on the losing team sips."),
    ("The gold slip is guessed", "The other team sips, a toast to whoever wrote it."),
    ("Tie after the last round", "Sudden-death charades. The losers finish their drinks."),
]
DOOM_SLIPS = [
    ("Doom demands tribute", "Your whole team drinks."),
    ("Confiscated", "Your last correct slip this turn goes back in the bowl."),
    ("Doom voice", "Finish this turn in your best Doom voice."),
    ("Treason", "A player from the other team gives your clues for the rest of this turn. You still score."),
    ("The Snap", "Half your team's slips from this round go back in the bowl (round down)."),
]


def civil_war_poster_html():
    stones = "".join(
        f"<div class='st'><div class='g'>{gem_svg(c, 46, n)}</div><div><h4 style='color:{c}'>{n} Stone</h4><p>{e(t)}</p></div></div>"
        for n, c, t in CW_STONES)
    rounds = "".join(f"<div class='rd'><div class='n display'>{n}</div><div><h4>{h} <span class='mono'>{t}</span></h4><p>{e(d)}</p></div></div>" for n, h, d, t in SB_ROUNDS)
    sips = "".join(f"<div class='sp'><b>{e(w)}</b><span>{e(x)}</span></div>" for w, x in SB_SIPS)
    dooms = "".join(f"<div class='dm'><b>{e(h)}</b> {e(t)}</div>" for h, t in DOOM_SLIPS)
    return f"""<style>{BASE_CSS}
html, body {{ width:{POSTER_W}px; height:{POSTER_H}px; }}
.p {{ position:absolute; inset:56px; border:6px solid var(--brass); outline:2px solid var(--holly); outline-offset:-22px;
  padding:84px 70px 44px; z-index:2; display:flex; flex-direction:column; gap:18px; }}
.kick {{ font-size:22px; color:var(--brass); display:flex; justify-content:space-between; }}
h1 {{ font-size:100px; line-height:.86; }}
h1 span {{ color:var(--holly); display:block; }}
.story {{ font-size:23px; line-height:1.42; }}
.story em {{ color:var(--brass); font-style:normal; font-weight:700; }}
.teams {{ display:grid; grid-template-columns:1fr auto 1fr; gap:22px; align-items:center; }}
.tm {{ border:3px solid var(--edge); padding:14px 20px; background:rgba(0,0,0,.2); }}
.tm h3 {{ font-family:Anton, sans-serif; text-transform:uppercase; font-size:42px; line-height:1; font-weight:400; }}
.tm p {{ font-size:19px; color:var(--dim); margin-top:6px; line-height:1.35; }}
.cap h3 {{ color:#5aa9e6; }} .cap {{ border-color:#2f5f86; }}
.im h3 {{ color:var(--holly); }} .im {{ border-color:#7d2b29; }}
.vs {{ font-family:Anton, sans-serif; font-size:44px; color:var(--brass); }}
.h2 {{ font-size:21px; color:var(--brass); }}
.how {{ display:grid; grid-template-columns:1fr 1fr; gap:8px 34px; font-size:20px; line-height:1.36; }}
.how b {{ color:var(--ink); }} .how span {{ color:var(--dim); }}
.rounds {{ display:grid; grid-template-columns:1fr 1fr; gap:10px 34px; }}
.rd {{ display:grid; grid-template-columns:44px 1fr; gap:12px; }}
.rd .n {{ font-size:44px; color:var(--holly); line-height:1; }}
.rd h4 {{ font-family:Anton, sans-serif; text-transform:uppercase; font-weight:400; font-size:27px; line-height:1; }}
.rd h4 .mono {{ font-size:16px; color:var(--brass); margin-left:8px; }}
.rd p {{ font-size:19px; line-height:1.32; margin-top:4px; color:var(--dim); }}
.cols {{ display:grid; grid-template-columns:1.15fr 1fr; gap:34px; }}
.sp {{ display:grid; grid-template-columns:1fr; padding:6px 0; border-top:1px dashed var(--edge); }}
.sp b {{ font-size:19px; color:var(--ink); }} .sp span {{ font-size:18px; color:var(--dim); }}
.dm {{ font-size:18px; line-height:1.34; padding:6px 0; border-top:1px dashed var(--edge); color:var(--dim); }}
.dm b {{ color:var(--holly); }}
.stones {{ display:grid; grid-template-columns:1fr 1fr; gap:10px 34px; }}
.st {{ display:grid; grid-template-columns:46px 1fr; gap:12px; align-items:start; }}
.st h4 {{ font-family:Anton, sans-serif; text-transform:uppercase; font-size:24px; line-height:1; font-weight:400; }}
.st p {{ font-size:18px; line-height:1.3; margin-top:3px; }}
.cup {{ display:flex; align-items:baseline; gap:18px; flex-wrap:wrap; border:3px solid var(--brass); padding:10px 20px; background:rgba(214,173,76,.08); }}
.cup .mono {{ font-size:18px; color:var(--brass); }}
.cup b {{ font-size:24px; }} .cup .sub {{ font-size:18px; color:var(--dim); }}
.foot {{ margin-top:auto; font-size:18px; color:var(--dim); border-top:2px solid var(--edge); padding-top:12px; }}
.lights {{ left:-50px; top:24px; }}
.holly-a {{ right:16px; bottom:16px; transform:scale(1.2); transform-origin:bottom right; }}
.holly-b, .flake {{ display:none; }}
</style>
<div class="p">
 <div class="kick mono"><span>Spotlight game · The great divide</span><span>Merry Doomsday</span></div>
 <h1 class="display">Avengers: <span>Civil War</span></h1>
 <div class="story">Doom didn't need an army to break the heroes. He just asked one question in the group chat:
 <em>Cap or Iron Man?</em> The room split down the middle. No shields, no repulsors: the war is fought with
 <em>one bowl of names, a 60-second clock, and terrible acting</em>. Your character card already chose your side.</div>
 <div class="teams">
  <div class="tm cap"><h3>Team Cap</h3><p>Led by whoever holds the Captain America card.</p></div>
  <div class="vs">VS</div>
  <div class="tm im"><h3>Team Iron Man</h3><p>Led by whoever holds the Iron Man card.</p></div>
 </div>
 <div class="h2 mono">How it works</div>
 <div class="how">
  <div><b>Fill the bowl.</b> <span>Everyone writes 4 slips: a Marvel character, something Christmas, someone in this room, and something from this year. Add the Doom slips and the gold slip.</span></div>
  <div><b>Take turns.</b> <span>One clue-giver pulls slips and gets their own team to guess as many as they can before time's up. Teams alternate. Everyone gives clues before anyone goes twice.</span></div>
  <div><b>One free skip a turn.</b> <span>Skipped slips go back in the bowl.</span></div>
  <div><b>Steal.</b> <span>Time runs out mid-slip? The other team gets 5 seconds to shout it.</span></div>
  <div><b>Same bowl, six rounds.</b> <span>When the bowl empties, count each team's slips, refill it with every slip, and play the next round.</span></div>
  <div><b>Stones:</b> <span>each one works once, any time, called out loud.</span></div>
 </div>
 <div class="h2 mono">The six rounds</div>
 <div class="rounds">{rounds}</div>
 <div class="cols">
  <div><div class="h2 mono" style="margin-bottom:6px">Sip rules · seltzer counts</div>{sips}</div>
  <div><div class="h2 mono" style="margin-bottom:6px">Doom slips · obey on the spot</div>{dooms}<div class="dm"><b style="color:var(--brass)">Gold slip</b> Worth 3 slips.</div></div>
 </div>
 <div class="h2 mono">The Infinity Stones</div>
 <div class="stones">{stones}</div>
 <div class="cup"><span class="mono">Santa Cup</span><b>Most slips after six rounds wins: +10 every player.</b><span class="sub">Losing side +2 each.</span></div>
 <div class="foot">Running long? Drop Statues, then Sound Effects. Nobody drives home.</div>
</div>{DECOR}"""


def slip_html(kind, title, text):
    gold = kind == "gold"
    acc = "var(--brass)" if gold else "var(--holly)"
    return f"""<div class="slip" style="--acc:{acc}">
  <div class="top mono">{'Gold slip' if gold else 'Doom slip'}</div>
  <div class="t display">{e(title)}</div>
  <p>{e(text)}</p>
  <div class="b mono">Civil War · Merry Doomsday</div>
</div>"""


def slips_html(items):
    cards = "".join(slip_html(*it) for it in items)
    return f"""<style>{BASE_CSS}
.wrap {{ position:absolute; inset:0; display:grid; grid-template-columns:repeat(3,1fr); }}
.slip {{ margin:44px 36px; border:5px solid var(--acc); outline:2px solid var(--edge); outline-offset:-16px;
  padding:44px 34px 32px; display:flex; flex-direction:column; gap:22px; text-align:center; }}
.slip .top {{ font-size:22px; color:var(--acc); }}
.slip .t {{ font-size:74px; color:var(--acc); line-height:.95; margin-top:20px; }}
.slip p {{ font-size:32px; line-height:1.3; }}
.slip .b {{ margin-top:auto; font-size:16px; color:var(--dim); }}
.cut {{ position:absolute; top:0; bottom:0; border-left:3px dashed #5E7466; }}
</style><div class="wrap">{cards}</div><div class="cut" style="left:600px"></div><div class="cut" style="left:1200px"></div>"""


def white_elephant_poster_html():
    order = CORE_SET + EXTRA_SET
    powers = "".join(
        f"<div class='pw'><div class='who'><b style='color:{FACTION[BYNAME[n][2]]}'>{e(n)}</b><span>{e(BYNAME[n][4])}</span></div><p>{e(BYNAME[n][5])}</p></div>"
        for n in order)
    rulings = [
        ("The Thing vs. Captain America", "Clobberin' Time can't be blocked. The Thing wins."),
        ("Phoenix vs. the Snap", "Phoenix can take a frozen gift. The Snap can't, so freeze what you want to keep."),
        ("Web-Sling", "The person Spider-Man stole from opens a new gift. That's their whole turn."),
        ("Gifts sent back to the tree", "From Thor or Cyclops: they sit opened. On your turn you may take one instead of opening a new gift."),
        ("Vanish", "Lasts for the next 5 turns by anyone. Using it to cancel a steal still counts as using it."),
        ("Two powers at once", "First to announce goes first. Shield, Vanish, Healing Factor and Dark Phoenix can answer a steal right after it happens."),
    ]
    rows = "".join(f"<div class='rl'><b>{h}</b><span>{e(t)}</span></div>" for h, t in rulings)
    return f"""<style>{BASE_CSS}
html, body {{ width:{POSTER_W}px; height:{POSTER_H}px; }}
.p {{ position:absolute; inset:60px; border:6px solid var(--holly); outline:2px solid var(--brass); outline-offset:-22px;
  padding:90px 80px 52px; z-index:2; display:flex; flex-direction:column; gap:20px; }}
.kick {{ font-size:26px; color:var(--brass); display:flex; justify-content:space-between; }}
h1 {{ font-size:112px; line-height:.86; }}
h1 span {{ color:var(--brass); display:block; }}
.story {{ font-size:26px; line-height:1.42; max-width:1340px; }}
.story em {{ color:var(--brass); font-style:normal; font-weight:700; }}
.how {{ display:grid; grid-template-columns:repeat(3, 1fr); gap:12px 36px; }}
.how div {{ font-size:22px; line-height:1.36; color:var(--dim); }}
.how b {{ display:block; font-family:Anton, sans-serif; text-transform:uppercase; font-size:28px; color:var(--ink); font-weight:400; }}
.h2 {{ font-size:24px; color:var(--brass); }}
.powers {{ display:grid; grid-template-columns:1fr 1fr; gap:10px 40px; }}
.pw .who {{ display:flex; gap:12px; align-items:baseline; }}
.pw .who b {{ font-family:Anton, sans-serif; text-transform:uppercase; font-size:26px; font-weight:400; }}
.pw .who span {{ font-family:SpaceMono, monospace; font-size:17px; letter-spacing:.1em; text-transform:uppercase; color:var(--brass); }}
.pw p {{ font-size:20px; line-height:1.32; margin-top:2px; }}
.rulings {{ display:grid; grid-template-columns:1fr 1fr; gap:8px 40px; border-top:2px dashed var(--edge); padding-top:14px; }}
.rl b {{ display:block; font-size:21px; color:var(--brass); }}
.rl span {{ font-size:20px; line-height:1.32; color:var(--dim); }}
.cup {{ display:flex; align-items:baseline; gap:20px; flex-wrap:wrap; border:3px solid var(--brass); padding:12px 22px; background:rgba(214,173,76,.08); }}
.cup .mono {{ font-size:20px; color:var(--brass); }}
.cup b {{ font-size:26px; }}
.lights {{ left:-50px; top:28px; }}
.holly-a {{ right:20px; bottom:20px; transform:scale(1.4); transform-origin:bottom right; }}
.holly-b, .flake {{ display:none; }}
</style>
<div class="p">
 <div class="kick mono"><span>Spotlight game · Gift exchange</span><span>Merry Doomsday</span></div>
 <h1 class="display">White Elephant <span>with Superpowers</span></h1>
 <div class="story">Doom has seized every present in the multiverse and piled them under one tree. The heroes have
 one chance to take them back, and they don't intend to share. <em>Open, steal, and use your power at exactly the
 wrong moment for everyone else.</em></div>
 <div class="how">
  <div><b>Bring</b>One wrapped gift for under the tree. Your invite has the budget.</div>
  <div><b>Draw a number</b>From the hat when the game starts. Sit around the tree in order.</div>
  <div><b>Your turn</b>Open a new gift, or steal one that's already open.</div>
  <div><b>Stolen from?</b>Open a new gift or steal a different one. No stealing straight back.</div>
  <div><b>Frozen</b>A gift's 3rd steal locks it to its owner. Only powers can move it.</div>
  <div><b>No final swap</b>Player #1 doesn't get one. Iron Man's Snap is the last move.</div>
 </div>
 <div class="h2 mono">Superpowers · once per game · on the back of your character card</div>
 <div class="powers">{powers}</div>
 <div class="rulings">{rows}</div>
 <div class="cup"><span class="mono">Santa Cup</span><b>No points. The gift is the prize.</b><span class="muted" style="font-size:20px;color:var(--dim)">Announce your power out loud, then hand your card to the host.</span></div>
</div>{DECOR}"""


def main():
    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    jobs = []
    used = CORE_SET + EXTRA_SET
    people = used
    for i, name in enumerate(used, 1):
        slug = name.lower().replace(".", "").replace(" ", "-")
        tagm = "-EXTRA" if name in EXTRA_SET else ""
        jobs.append((f"{i:02d}-character-{slug}{tagm}.jpg", char_html("", BYNAME[name])))
    says = [t for k, t in CONTRACTS if k == "say"]
    dos = [t for k, t in CONTRACTS if k == "do"]
    rng = random.Random(1205); rng.shuffle(says); rng.shuffle(dos)
    for k, (sy, do) in enumerate(zip(says, dos), 1):
        jobs.append((f"{len(people) + k:02d}-contract.jpg", pair_html(sy, do)))
    slips = [("doom",) + d for d in DOOM_SLIPS] + [("gold", "Worth 3", "Write one name on the back. Whoever's team guesses it scores 3 slips.")]
    n = len(jobs)
    for k in range(0, len(slips), 3):
        jobs.append((f"{n + k // 3 + 1:02d}-civil-war-slips.jpg", slips_html(slips[k:k + 3])))
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1800, "height": 1200})
        for fn, doc in jobs:
            pg.set_content(doc)
            pg.evaluate("document.fonts.ready.then(()=>1)")
            pg.wait_for_timeout(150)
            pg.screenshot(path=os.path.join(OUT, fn), type="jpeg", quality=95)
        pp = b.new_page(viewport={"width": POSTER_W, "height": POSTER_H}, device_scale_factor=POSTER_SCALE)
        for name, make in [("Doom_Contracts", poster_html), ("Civil_War", civil_war_poster_html),
                           ("White_Elephant", white_elephant_poster_html)]:
            pp.set_content(make())
            pp.evaluate("document.fonts.ready.then(()=>1)"); pp.wait_for_timeout(200)
            over = pp.evaluate("(() => { const p = document.querySelector('.p'); return p.scrollHeight - p.clientHeight })()")
            if over > 0:
                print(f"WARNING: {name} poster overflows by {over}px")
            pp.screenshot(path=os.path.join(HERE, f"{name}_Poster_24x36.jpg"), type="jpeg", quality=88)
        b.close()
    print(len(jobs), "prints")


main()
