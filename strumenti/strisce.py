"""Trova le strisce di almeno 10 partite nei campionati con risultati completi su football-data.

Scarica i risultati della stagione da football-data.co.uk e stampa in JSON gli eventi
che a una squadra non capitano da N partite, con la giocata che la striscia continui.

  python3 -I strisce.py                      strisce in corso
  python3 -I strisce.py --extra altri.csv    aggiunge risultati non ancora nel CSV
                                             (righe: lega,AAAA-MM-GG,casa,ospite,gol_casa,gol_ospite)
  python3 -I strisce.py --risultati AAAA-MM-GG   risultati da quella data in poi
  python3 -I strisce.py --fino AAAA-MM-GG    solo le squadre che giocano da adesso a quella data
                                             secondo il calendario di football-data, con la partita
I nomi delle squadre sono quelli di football-data.
"""
import argparse, csv, datetime as dt, io, json, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo

LEGHE = ["I1", "I2", "E0", "E1", "E2", "E3", "EC", "SC0", "SC1", "SC2", "SC3", "SP1", "SP2", "D1", "D2", "F1", "F2",
         "N1", "B1", "P1", "T1", "G1"]
# campionati nell'altro formato del sito (un file unico con tutte le stagioni)
ALTRE = ["AUT", "SWZ", "DNK", "NOR", "SWE", "IRL", "JPN", "MEX", "ARG", "BRA"]
PAESI = {"Austria": "AUT", "Switzerland": "SWZ", "Denmark": "DNK", "Norway": "NOR", "Sweden": "SWE", "Ireland": "IRL",
         "Japan": "JPN", "Mexico": "MEX", "Argentina": "ARG", "Brazil": "BRA"}
SITO = "https://www.football-data.co.uk/"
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


# Multigol: gol totali sempre dentro l'intervallo. Si punta che continui.
MULTIGOL = [(1, 2), (1, 3), (1, 4), (1, 5), (2, 3), (2, 4), (2, 5), (3, 4), (3, 5)]


def stagione(oggi):
    a = oggi.year % 100 if oggi.month >= 7 else oggi.year % 100 - 1
    return f"{a:02d}{a + 1:02d}"


def giorno(d):
    g, m, a = d.split("/")
    return dt.date(int(a) + 2000 if len(a) == 2 else int(a), int(m), int(g)).isoformat()


def leggi_csv(lega, testo):
    for r in csv.DictReader(io.StringIO(testo)):
        if not r.get("HomeTeam") or not (r.get("FTHG") or "").strip() or not (r.get("FTAG") or "").strip():
            continue
        yield lega, giorno(r["Date"]), r["HomeTeam"].strip(), r["AwayTeam"].strip(), int(r["FTHG"]), int(r["FTAG"])


def leggi_altre(lega, testo):
    """Solo l'ultima stagione del file, se è ancora in corso (ultima partita da meno di 60 giorni)."""
    righe = [r for r in csv.DictReader(io.StringIO(testo)) if (r.get("HG") or "").strip() and (r.get("AG") or "").strip()]
    if not righe:
        return []
    st = max(righe, key=lambda r: giorno(r["Date"]))["Season"]
    out = [(lega, giorno(r["Date"]), r["Home"].strip(), r["Away"].strip(), int(r["HG"]), int(r["AG"])) for r in righe if r["Season"] == st]
    fine = dt.date.fromisoformat(max(r[1] for r in out))
    return out if (dt.date.today() - fine).days < 60 else []


def testo(percorso):
    req = urllib.request.Request(SITO + percorso, headers={"User-Agent": "Mozilla/5.0"})
    b = urllib.request.urlopen(req, timeout=60).read()
    try:
        return b.decode("utf-8-sig")
    except UnicodeDecodeError:
        return b.decode("latin1").removeprefix("\u00ef\u00bb\u00bf")


def scarica(lega, st):
    if lega in ALTRE:
        return list(leggi_altre(lega, testo(f"new/{lega}.csv")))
    return list(leggi_csv(lega, testo(f"mmz4281/{st}/{lega}.csv")))


def calendario(extra=None):
    """Prossime partite: {(lega, squadra): [partite in ordine]}. Gli orari del sito sono inglesi."""
    out = {}
    for percorso, lega, casa, ospite in (("fixtures.csv", "Div", "HomeTeam", "AwayTeam"), ("new_league_fixtures.csv", "Country", "Home", "Away")):
        for r in csv.DictReader(io.StringIO(testo(percorso))):
            lg = PAESI.get(r[lega], r[lega])
            if lg not in LEGHE + ALTRE or not r.get(casa):
                continue
            q = dt.datetime.fromisoformat(f"{giorno(r['Date'])}T{(r.get('Time') or '12:00').strip()}").replace(tzinfo=ZoneInfo("Europe/London"))
            p = {"casa": r[casa].strip(), "ospite": r[ospite].strip(), "inizio": q.astimezone(ZoneInfo("Europe/Rome")).isoformat(), "arbitro": (r.get("Referee") or "").strip() or None}
            for sq in (p["casa"], p["ospite"]):
                out.setdefault((lg, sq), []).append(p)
    if extra:
        for r in csv.reader(open(extra, encoding="utf-8")):
            if r:
                lg, inizio, casa, ospite = [x.strip() for x in r]
                p = {"casa": casa, "ospite": ospite, "inizio": dt.datetime.fromisoformat(inizio).replace(tzinfo=ZoneInfo("Europe/Rome")).isoformat()}
                for sq in (casa, ospite):
                    if not any((q["casa"], q["ospite"]) == (casa, ospite) for q in out.get((lg, sq), [])):
                        out.setdefault((lg, sq), []).append(p)
    for pp in out.values():
        pp.sort(key=lambda p: p["inizio"])
    return out


def strisce(partite, minimo):
    squadre, squadre_det = {}, {}
    for lega, data, casa, ospite, gc, go in sorted(partite, key=lambda p: p[1]):
        for q in (casa, ospite):
            squadre_det.setdefault((lega, q), []).append({"data": data, "casa": casa, "ospite": ospite, "gol": [gc, go]})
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
        trovati = []
        for lo, hi in MULTIGOL:
            n, ultima = 0, None
            for data, f, s in reversed(pp):
                if not lo <= f + s <= hi:
                    ultima = data
                    break
                n += 1
            if n >= minimo:
                trovati.append((lo, hi, n, ultima))
        for lo, hi, n, ultima in trovati:
            # se vale già un intervallo più stretto, quello largo non aggiunge nulla
            if any((a, b) != (lo, hi) and lo <= a and b <= hi for a, b, _, _ in trovati):
                continue
            m = f"mg{lo}{hi}"
            out.append({"lega": lega, "squadra": sq, "evento": m, "partite": n, "ultima": ultima,
                        "se_in_casa": m, "se_fuori": m, "ultima_partita_contata": pp[-1][0]})
    return sorted(out, key=lambda x: (x["lega"], x["squadra"], x["evento"]))


def e_successo(evento, f, s):
    if evento.startswith("mg"):
        return not int(evento[2]) <= f + s <= int(evento[3])  # fuori dall'intervallo: la striscia si ferma
    return EVENTI[evento][0](f, s)


def dettaglio(x, partite):
    """Numeri di contorno: stagione della squadra, partita che precede la striscia, ultime 10, avversaria."""
    def di(sq):
        return sorted((p for p in partite if p[0] == x["lega"] and sq in p[2:4]), key=lambda p: p[1])

    def visto(p, sq):
        return (p[4], p[5]) if p[2] == sq else (p[5], p[4])

    breve = lambda p: list(p[1:])  # data, casa, ospite, gol casa, gol ospite
    sq, mie = x["squadra"], di(x["squadra"])
    si = [p for p in mie if e_successo(x["evento"], *visto(p, sq))]
    avv = x["partita"]["ospite"] if x["partita"]["casa"] == sq else x["partita"]["casa"]
    sue = di(avv)
    # per l'avversaria conta quante volte sarebbe passata la stessa giocata (gol visti dall'altra parte)
    ok = sum(not e_successo(x["evento"], *visto(p, avv)[::-1]) for p in sue)
    return {"volte": len(si), "giocate": len(mie), "ultima_partita": breve(si[-1]) if si else None,
            "ultime": [breve(p) for p in mie[-10:][::-1]], "avversaria": {"squadra": avv, "prese": ok, "giocate": len(sue)}}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--extra")
    ap.add_argument("--risultati")
    ap.add_argument("--fino")
    ap.add_argument("--calendario", help="con --fino: partite in più, righe lega,AAAA-MM-GGTHH:MM (ora italiana),casa,ospite")
    ap.add_argument("--dati", help="con --fino: salva i dettagli per la pagina (dati/strisce-AAAA-MM-GG.json)")
    ap.add_argument("--min", type=int, default=10)
    a = ap.parse_args()
    partite = {}
    tutte = LEGHE + ALTRE
    st = stagione(dt.date.today())
    with ThreadPoolExecutor(6) as ex:
        scaricate = list(ex.map(lambda lg: scarica(lg, st), tutte))
    for lega, righe in zip(tutte, scaricate):
        print(f"{lega}: {len(righe)} partite, ultima {max((r[1] for r in righe), default='nessuna')}", file=sys.stderr)
        for r in righe:
            partite[(r[0], r[1], r[2], r[3])] = r
    if a.extra:
        noti = {(k[0], n) for k in partite for n in k[2:]}
        for r in csv.reader(open(a.extra, encoding="utf-8")):
            if not r:
                continue
            lega, data, casa, ospite, gc, go = [x.strip() for x in r]
            for n in (casa, ospite):
                if (lega, n) not in noti:
                    sys.exit(f"Squadra sconosciuta in {lega}: {n}. Usa il nome di football-data.")
            # stessa partita già nel CSV, anche con la data spostata di un giorno
            vicine = [(dt.date.fromisoformat(data) + dt.timedelta(d)).isoformat() for d in (-1, 0, 1)]
            if any((lega, v, casa, ospite) in partite for v in vicine):
                continue
            partite[(lega, data, casa, ospite)] = (lega, data, casa, ospite, int(gc), int(go))
    if a.risultati:
        out = [r for r in sorted(partite.values(), key=lambda r: r[1]) if r[1] >= a.risultati]
    else:
        out = strisce(partite.values(), a.min)
        if a.fino:
            cal, adesso, scelte = calendario(a.calendario), dt.datetime.now(dt.timezone.utc), []
            for x in out:
                prossime = [p for p in cal.get((x["lega"], x["squadra"]), []) if dt.datetime.fromisoformat(p["inizio"]) > adesso]
                if prossime and prossime[0]["inizio"][:10] <= a.fino:
                    p = prossime[0]
                    in_casa = p["casa"] == x["squadra"]
                    scelte.append({**x, "partita": p, "mercato": x["se_in_casa"] if in_casa else x["se_fuori"]})
            out = [{**x, "dettaglio": dettaglio(x, list(partite.values()))} for x in scelte]
            if a.dati:
                # file letto dalla pagina: {lega|squadra|evento: dettaglio}
                with open(a.dati, "w", encoding="utf-8") as fh:
                    json.dump({f"{x['lega']}|{x['squadra']}|{x['evento']}": x["dettaglio"] for x in out}, fh, ensure_ascii=False, separators=(",", ":"))
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
