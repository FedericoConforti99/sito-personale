"""Trova le strisce di almeno 10 partite nei cinque campionati principali.

Scarica i risultati della stagione da football-data.co.uk e stampa in JSON gli eventi
che a una squadra non capitano da N partite, con la giocata che la striscia continui.

  python3 -I strisce.py                      strisce in corso
  python3 -I strisce.py --extra altri.csv    aggiunge risultati non ancora nel CSV
                                             (righe: lega,AAAA-MM-GG,casa,ospite,gol_casa,gol_ospite)
  python3 -I strisce.py --risultati AAAA-MM-GG   risultati da quella data in poi
I nomi delle squadre sono quelli di football-data.
"""
import argparse, csv, datetime as dt, io, json, sys, urllib.request

LEGHE = ["I1", "E0", "SP1", "D1", "F1"]
# evento: (si è verificato?, giocata opposta in casa, giocata opposta fuori)
EVENTI = {
    "vittoria": (lambda f, s: f > s, "X2", "1X"),
    "pareggio": (lambda f, s: f == s, "12", "12"),
    "sconfitta": (lambda f, s: f < s, "1X", "X2"),
    "over15": (lambda f, s: f + s > 1, "under15", "under15"),
    "under15": (lambda f, s: f + s < 2, "over15", "over15"),
    "over25": (lambda f, s: f + s > 2, "under25", "under25"),
    "under25": (lambda f, s: f + s < 3, "over25", "over25"),
    "over35": (lambda f, s: f + s > 3, "under35", "under35"),
    "under35": (lambda f, s: f + s < 4, "over35", "over35"),
    "gg": (lambda f, s: f > 0 and s > 0, "ng", "ng"),
    "ng": (lambda f, s: f == 0 or s == 0, "gg", "gg"),
}


def stagione(oggi):
    a = oggi.year % 100 if oggi.month >= 7 else oggi.year % 100 - 1
    return f"{a:02d}{a + 1:02d}"


def leggi_csv(lega, testo):
    for r in csv.DictReader(io.StringIO(testo)):
        if not r.get("HomeTeam") or not (r.get("FTHG") or "").strip() or not (r.get("FTAG") or "").strip():
            continue
        g, m, a = r["Date"].split("/")
        a = int(a) + 2000 if len(a) == 2 else int(a)
        yield lega, dt.date(a, int(m), int(g)).isoformat(), r["HomeTeam"].strip(), r["AwayTeam"].strip(), int(r["FTHG"]), int(r["FTAG"])


def scarica(lega, st):
    url = f"https://www.football-data.co.uk/mmz4281/{st}/{lega}.csv"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    b = urllib.request.urlopen(req, timeout=60).read()
    try:
        t = b.decode("utf-8-sig")
    except UnicodeDecodeError:
        t = b.decode("latin1")
    return list(leggi_csv(lega, t))


def strisce(partite, minimo):
    squadre = {}
    for lega, data, casa, ospite, gc, go in sorted(partite, key=lambda p: p[1]):
        squadre.setdefault((lega, casa), []).append((data, gc, go))
        squadre.setdefault((lega, ospite), []).append((data, go, gc))
    out = []
    for (lega, sq), pp in squadre.items():
        for ev, (ok, in_casa, fuori) in EVENTI.items():
            n, ultima = 0, None
            for data, f, s in reversed(pp):
                if ok(f, s):
                    ultima = data
                    break
                n += 1
            if n >= minimo:
                out.append({"lega": lega, "squadra": sq, "evento": ev, "partite": n, "ultima": ultima,
                            "se_in_casa": in_casa, "se_fuori": fuori, "ultima_partita_contata": pp[-1][0]})
    return sorted(out, key=lambda x: (x["lega"], x["squadra"], x["evento"]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--extra")
    ap.add_argument("--risultati")
    ap.add_argument("--min", type=int, default=10)
    a = ap.parse_args()
    partite = {}
    for lega in LEGHE:
        righe = scarica(lega, stagione(dt.date.today()))
        print(f"{lega}: {len(righe)} partite, ultima {max((r[1] for r in righe), default='nessuna')}", file=sys.stderr)
        for r in righe:
            partite[(r[0], r[2], r[3])] = r  # in un campionato ogni coppia casa/ospite si gioca una volta
    if a.extra:
        noti = {(k[0], n) for k in partite for n in k[1:]}
        for r in csv.reader(open(a.extra, encoding="utf-8")):
            if not r:
                continue
            lega, data, casa, ospite, gc, go = [x.strip() for x in r]
            for n in (casa, ospite):
                if (lega, n) not in noti:
                    sys.exit(f"Squadra sconosciuta in {lega}: {n}. Usa il nome di football-data.")
            partite.setdefault((lega, casa, ospite), (lega, data, casa, ospite, int(gc), int(go)))
    if a.risultati:
        out = [r for r in sorted(partite.values(), key=lambda r: r[1]) if r[1] >= a.risultati]
    else:
        out = strisce(partite.values(), a.min)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
