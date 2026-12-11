"""OMM player generator, Option D.
Usage:
  python3 generate.py --count 12000 --seed 7 --out seed            # launch pool
  python3 generate.py --count 600 --rookies --class-week 2027-01-04 --taken handles.txt --out rookies_0104
  (handles.txt = `psql -Atc "select handle from players"`, so new names never clash)
Writes <out>.sql (inserts for schema.sql) and <out>.json, and prints a band check.
Champion ids default to placeholders; pass --champions champions.json
([{"id": "...", "role": "Mid"}, ...]) once the sim's roster is final.
"""
import argparse, json, random, uuid, math

ROLES = ["Top", "Jungle", "Mid", "Carry", "Support"]
STATS = ["mec", "lan", "tf", "mac", "con", "com"]
ROLE_W = {"Top": [.20,.25,.20,.15,.10,.10], "Jungle": [.15,.05,.20,.30,.10,.20],
          "Mid": [.25,.25,.20,.15,.10,.05], "Carry": [.30,.20,.25,.05,.15,.05],
          "Support": [.10,.15,.20,.20,.10,.25]}
ARCH = [("All-rounder",.24,[0,0,0,0,0,0]), ("Lane bully",.18,[4,8,-3,-4,-2,-3]),
        ("Teamfighter",.18,[2,-4,8,0,0,-6]), ("Shotcaller",.14,[-5,-3,0,6,0,8]),
        ("Rock",.14,[-3,0,0,2,8,-1]), ("Mechanical prodigy",.12,[10,2,2,-6,-6,-2])]
TRAITS = {"Top": ["Split-pusher","Tank player","Duelist"], "Jungle": ["Early ganker","Farm-first","Objective hunter"],
          "Mid": ["Roamer","Assassin main","Control mage"], "Carry": ["Late-game hero","Lane aggressor","Safe positioner"],
          "Support": ["Engage caller","Peel specialist","Vision expert"], "any": ["Shot-caller","Aggressive","Calm under pressure","Streaky"]}
BANDS = [("B1", .01), ("B2", .04), ("B3", .15), ("B4", .30), ("B5", .50)]  # top to bottom, internal only
POT_GAP = {17:(8,30),18:(6,25),19:(5,20),20:(3,15),21:(2,10),22:(0,6)}
SYL_A = ["ka","ze","ro","vi","lu","mar","tek","nyx","sol","dra","fen","qui","zo","ash","bry","cor","eli","jun","rav","sy"]
SYL_B = ["n","x","ra","lo","ko","th","vy","ze","mi","rok","dus","nar","is","ek","or","yn"]

def clamp(v, lo=1, hi=99): return max(lo, min(hi, int(round(v))))

def handle(rng, used):
    while True:
        h = (rng.choice(SYL_A) + rng.choice(SYL_B) + (rng.choice(SYL_A) if rng.random() < .35 else "")).capitalize()
        if rng.random() < .15: h += str(rng.randint(1, 99))
        if h not in used: used.add(h); return h

def make(rng, used, champs, rookie, class_week):
    z = rng.gauss(0, 1)
    if rookie: z -= 0.6                          # rookies start lower, grow via potential
    base = min(92, max(30, 58 + 10*z + 1.2*max(z-1.5, 0)**2))  # cap keeps 99s near-impossible
    role = rng.choice(ROLES)
    arch = rng.choices(ARCH, weights=[a[1] for a in ARCH])[0]
    s = {k: clamp(base + arch[2][i] + rng.gauss(0, 5)) for i, k in enumerate(STATS)}
    ovr = round(sum(s[k]*w for k, w in zip(STATS, ROLE_W[role])))
    age = rng.randint(17, 19) if rookie else rng.choices(range(17, 29), weights=[3,4,5,6,7,7,7,6,5,4,3,2])[0]
    lo, hi = POT_GAP.get(age, (0, 3))
    true_pot = min(99, ovr + rng.randint(lo, hi))
    spread = max(2, (true_pot - ovr)//2 + 2)      # visible range, unscouted
    pot_low = max(ovr, true_pot - rng.randint(0, spread)); pot_high = min(99, pot_low + spread)
    traits = rng.sample(TRAITS[role], 1) + (rng.sample(TRAITS["any"], 1) if rng.random() < .5 else [])
    pool = [c for c in champs if c["role"] == role] or champs
    mastery = {c["id"]: clamp(rng.gauss(55 + (ovr-58)*0.6, 15), 10, 100) for c in rng.sample(pool, min(len(pool), rng.randint(5, 8)))}
    wage = int(200 * math.exp((ovr - 50) / 10)) // 10 * 10
    return {"id": str(uuid.UUID(int=rng.getrandbits(128))), "handle": handle(rng, used), "role": role, "archetype": arch[0],
            "age": age, **s, "ovr": ovr, "pot_low": pot_low, "pot_high": pot_high, "traits": traits, "wage": wage,
            "class_week": class_week,
            "hidden": {"true_pot": true_pot, "dev_rate": round(min(1.4, max(0.6, rng.gauss(1, .2))), 2),
                       "temperament": max(-5, min(5, round(rng.gauss(0, 2)))), "talent_z": round(z, 3)},
            "mastery": mastery}

BAND_CUTS = [("B1", 83), ("B2", 76), ("B3", 67), ("B4", 59)]  # OVR floors from the launch pool

def assign_bands_fixed(players):
    for p in players:
        p["hidden"]["band"] = next((n for n, c in BAND_CUTS if p["ovr"] >= c), "B5")

def assign_bands(players):
    ranked = sorted(players, key=lambda p: -p["ovr"]); i = 0
    for name, share in BANDS:
        n = round(share * len(ranked))
        for p in ranked[i:i+n]: p["hidden"]["band"] = name
        i += n
    for p in ranked[i:]: p["hidden"]["band"] = BANDS[-1][0]

def q(v):
    if v is None: return "null"
    if isinstance(v, list): return "array[" + ",".join(q(x) for x in v) + "]::text[]" if v else "'{}'"
    if isinstance(v, str): return "'" + v.replace("'", "''") + "'"
    return str(v)

def to_sql(players):
    out = ["begin;"]
    for p in players:
        cols = ["id","handle","role","archetype","age",*STATS,"ovr","pot_low","pot_high","traits","wage","class_week"]
        out.append(f"insert into players ({','.join(cols)}) values ({','.join(q(p[c]) for c in cols)});")
        h = p["hidden"]
        out.append(f"insert into player_hidden values ({q(p['id'])},{h['true_pot']},{h['dev_rate']},{h['temperament']},{q(h['band'])},{h['talent_z']});")
        out.append("insert into player_mastery values " + ",".join(f"({q(p['id'])},{q(c)},{m})" for c, m in p["mastery"].items()) + ";")
    out.append("commit;")
    return "\n".join(out)

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--count", type=int, default=12000); ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--rookies", action="store_true"); ap.add_argument("--class-week")
    ap.add_argument("--champions"); ap.add_argument("--taken", help="file of handles already in the DB, one per line (or a previous .json)"); ap.add_argument("--out", default="seed")
    a = ap.parse_args()
    rng = random.Random(a.seed)
    champs = json.load(open(a.champions)) if a.champions else [{"id": f"champ_{r.lower()}_{i}", "role": r} for r in ROLES for i in range(1, 9)]
    used = set()
    if a.taken:
        txt = open(a.taken).read()
        used = {p["handle"] for p in json.loads(txt)} if a.taken.endswith(".json") else {l.strip() for l in txt.splitlines() if l.strip()}
    players = [make(rng, used, champs, a.rookies, a.class_week) for _ in range(a.count)]
    (assign_bands_fixed if a.rookies else assign_bands)(players)
    open(a.out + ".sql", "w").write(to_sql(players))
    json.dump(players, open(a.out + ".json", "w"), indent=1)
    ovrs = sorted(p["ovr"] for p in players)
    pct = lambda x: ovrs[min(len(ovrs)-1, int(x*len(ovrs)))]
    print(f"{len(players)} players  median OVR {pct(.5)}  p90 {pct(.9)}  p99 {pct(.99)}  max {ovrs[-1]}")
    for name, _ in BANDS:
        b = [p["ovr"] for p in players if p["hidden"]["band"] == name]
        print(f"  {name}: {len(b):5d} players" + (f"  OVR {min(b)}-{max(b)}" if b else ""))
    print("roles:", {r: sum(p["role"] == r for p in players) for r in ROLES})
