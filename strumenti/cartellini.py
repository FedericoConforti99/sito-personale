"""Strisce e statistiche sui cartellini, per squadra e per arbitro.

  python3 -I cartellini.py --fino AAAA-MM-GG --scrivi dati/cartellini-AAAA-MM-GG.json [--calendario partite.csv]
  python3 -I cartellini.py --verifica dati/cartellini-AAAA-MM-GG.json    aggiunge cartellini ed esito delle partite giocate

Cartellini: football-data.co.uk, 22 campionati. L'arbitro c'è solo nei campionati inglesi e scozzesi.
Per la Serie A gli arbitri stanno in arbitri-serie-a.csv (arbitro,data,casa,ospite,gialli; gialli vuoto = partita da
giocare, cioè designazione); i cartellini si riprendono comunque da football-data.
"""
import argparse, csv, datetime as dt, io, json, os, sys
from concurrent.futures import ThreadPoolExecutor

QUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, QUI)
sys.dont_write_bytecode = True
import strisce as S

MINIMO = 10
INGHILTERRA, SCOZIA = ["E0", "E1", "E2", "E3", "EC"], ["SC0", "SC1", "SC2", "SC3"]


def leggi(lega, t):
    out = []
    for r in csv.DictReader(io.StringIO(t)):
        try:
            hy, ay, hr, ar = (int(r[k]) for k in ("HY", "AY", "HR", "AR"))
        except (KeyError, ValueError, TypeError):
            continue
        out.append({"lega": lega, "data": S.giorno(r["Date"]), "casa": r["HomeTeam"].strip(), "ospite": r["AwayTeam"].strip(),
                    "gc": hy, "go": ay, "rc": hr, "ro": ar, "arbitro": (r.get("Referee") or "").strip() or None})
    return out


def scarica(stagioni_leghe):
    with ThreadPoolExecutor(6) as ex:
        return [p for pp in ex.map(lambda x: leggi(x[1], S.testo(f"mmz4281/{x[0]}/{x[1]}.csv")), stagioni_leghe) for p in pp]


def breve(p):  # data, casa, ospite, gialli casa, gialli ospite, rossi casa, rossi ospite
    return [p["data"], p["casa"], p["ospite"], p["gc"], p["go"], p["rc"], p["ro"]]


def quante(valori, ok):
    n = 0
    for v in reversed(valori):
        if not ok(v):
            break
        n += 1
    return n


def trova(pp, squadra=None):
    """Strisce in corso nelle partite pp (dalla più vecchia). Per ogni verso vale la linea più severa."""
    tot = [p["gc"] + p["go"] for p in pp]
    out = []

    def linee(cosa, valori, alte, basse):
        for n in alte:
            k = quante(valori, lambda v: v >= n)
            if k >= MINIMO:
                out.append({"cosa": cosa, "verso": "almeno", "linea": n, "partite": k})
                break
        for n in basse:
            k = quante(valori, lambda v: v <= n)
            if k >= MINIMO:
                out.append({"cosa": cosa, "verso": "massimo", "linea": n, "partite": k})
                break

    linee("gialli", tot, range(9, 2, -1), range(0, 6))
    if squadra:
        linee("gialli_squadra", [p["gc"] if p["casa"] == squadra else p["go"] for p in pp], range(6, 1, -1), range(0, 3))
    linee("rossi", [p["rc"] + p["ro"] for p in pp], [1], [0])
    return out


def regge(x, p):
    v = {"gialli": p["gc"] + p["go"], "rossi": p["rc"] + p["ro"],
         "gialli_squadra": p["gc"] if p["casa"] == x["nome"] else p["go"]}[x["cosa"]]
    return v >= x["linea"] if x["verso"] == "almeno" else v <= x["linea"]


media = lambda v: round(sum(v) / len(v), 2) if v else None


def storico_arbitri(partite, cal):
    """{(gruppo, nome): partite}. Nomi come 'L Smith' possono essere due persone: se risultano su due campi
    lo stesso giorno, si tengono separati per campionato."""
    out = {}
    for nome_g, leghe in (("Inghilterra", INGHILTERRA), ("Scozia", SCOZIA)):
        per = {}
        for p in partite:
            if p["lega"] in leghe and p["arbitro"]:
                per.setdefault(p["arbitro"], []).append(p)
        prossime = {(q["arbitro"], lg, q["inizio"][:10], q["casa"]) for (lg, _), qq in cal.items() if lg in leghe for q in qq if q.get("arbitro")}
        for n, pp in per.items():
            campi = {(p["data"], p["casa"]) for p in pp} | {(d, c) for a, _, d, c in prossime if a == n}
            doppio = len(campi) > len({d for d, _ in campi})
            for p in pp:
                out.setdefault((p["lega"] if doppio else nome_g, n), []).append(p)
    return out


def serie_a(partite):
    f = os.path.join(QUI, "arbitri-serie-a.csv")
    per, designate = {}, {}
    idx = {(p["casa"], p["ospite"], p["data"][:7]): p for p in partite if p["lega"] == "I1"}
    for r in csv.DictReader(open(f, encoding="utf-8")) if os.path.exists(f) else []:
        p = idx.get((r["casa"], r["ospite"], r["data"][:7]))
        if p:
            if r["gialli"] and int(r["gialli"]) != p["gc"] + p["go"]:
                print(f"Gialli diversi: {r} contro {p['gc'] + p['go']}", file=sys.stderr)
            per.setdefault(r["arbitro"], {})[(p["data"], p["casa"])] = p
        elif r["gialli"]:
            print(f"Partita non trovata: {r}", file=sys.stderr)
        else:
            designate[(r["casa"], r["ospite"])] = r["arbitro"]
    return {("I1", n): sorted(d.values(), key=lambda p: p["data"]) for n, d in per.items()}, designate


def scrivi(a):
    oggi = dt.date.today()
    ora_st, prima = S.stagione(oggi), S.stagione(oggi.replace(year=oggi.year - 1, day=1))
    con_arbitro = INGHILTERRA + SCOZIA + ["I1"]
    attuali = scarica([(ora_st, lg) for lg in S.LEGHE])
    vecchie = scarica([(prima, lg) for lg in con_arbitro])
    cal, adesso = S.calendario(a.calendario), dt.datetime.now(dt.timezone.utc)
    chiave = lambda p: p["data"]

    def prossima(lg, sq):
        q = next((q for q in cal.get((lg, sq), []) if dt.datetime.fromisoformat(q["inizio"]) > adesso), None)
        return q if q and q["inizio"][:10] <= a.fino else None

    strisce, squadre, arbitri = [], [], []
    per = {}
    for p in sorted(attuali, key=chiave):
        for sq in (p["casa"], p["ospite"]):
            per.setdefault((p["lega"], sq), []).append(p)
    for (lg, sq), pp in per.items():
        mie = [(p["gc"], p["rc"]) if p["casa"] == sq else (p["go"], p["ro"]) for p in pp]
        squadre.append({"lega": lg, "nome": sq, "partite": len(pp), "gialli": media([g for g, _ in mie]), "rossi": sum(r for _, r in mie),
                        "totale": media([p["gc"] + p["go"] for p in pp])})
        q = prossima(lg, sq)
        for x in trova(pp, sq) if q else []:
            strisce.append({"chi": "squadra", "lega": lg, "nome": sq, **x, "partita": {k: q[k] for k in ("casa", "ospite", "inizio")},
                            "ultime": [breve(p) for p in pp[-10:][::-1]]})

    storico = storico_arbitri(sorted(attuali + vecchie, key=chiave), cal)
    sa, designate = serie_a(attuali + vecchie)
    viste = set()
    for (lg, _), qq in cal.items():
        for q in qq:
            k = (lg, q["casa"], q["ospite"])
            if k in viste or dt.datetime.fromisoformat(q["inizio"]) <= adesso or q["inizio"][:10] > a.fino:
                continue
            viste.add(k)
            nome = designate.get((q["casa"], q["ospite"])) if lg == "I1" else q.get("arbitro")
            if not nome:
                continue
            g = "Inghilterra" if lg in INGHILTERRA else "Scozia"
            pp = sa.get(("I1", nome), []) if lg == "I1" else storico.get((g, nome)) or storico.get((lg, nome)) or []
            part = {"casa": q["casa"], "ospite": q["ospite"], "inizio": q["inizio"]}
            dieci = pp[-10:]
            arbitri.append({"lega": lg, "nome": nome, "partita": part, "note": len(dieci), "gialli": media([p["gc"] + p["go"] for p in dieci]),
                            "rossi": sum(p["rc"] + p["ro"] for p in dieci), "ultime": [breve(p) for p in dieci[::-1]]})
            for x in trova(pp):
                strisce.append({"chi": "arbitro", "lega": lg, "nome": nome, **x, "partita": part, "ultime": [breve(p) for p in dieci[::-1]]})
    strisce.sort(key=lambda x: (x["chi"] != "arbitro", -x["partite"]))
    arbitri.sort(key=lambda x: -(x["gialli"] or 0))
    squadre.sort(key=lambda x: -x["totale"])
    json.dump({"ricerca": oggi.isoformat(), "strisce": strisce, "arbitri": arbitri, "squadre": squadre},
              open(a.scrivi, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    # elenco delle ricerche, letto dalla pagina
    indice = os.path.join(os.path.dirname(os.path.abspath(a.scrivi)), "cartellini-indice.json")
    date = json.load(open(indice, encoding="utf-8")) if os.path.exists(indice) else []
    json.dump(sorted({*date, oggi.isoformat()}, reverse=True), open(indice, "w", encoding="utf-8"))
    print(len(strisce), "strisce,", len(arbitri), "arbitri,", len(squadre), "squadre")


def verifica(f):
    d = json.load(open(f, encoding="utf-8"))
    leghe = sorted({x["lega"] for x in d["strisce"]})
    idx = {(p["lega"], p["casa"], p["ospite"]): p for p in scarica([(S.stagione(dt.date.today()), lg) for lg in leghe]) if p["data"] >= d["ricerca"]}
    for x in d["strisce"]:
        p = idx.get((x["lega"], x["partita"]["casa"], x["partita"]["ospite"]))
        if p:
            x["finale"], x["esito"] = breve(p)[3:], "continua" if regge(x, p) else "interrotta"
    json.dump(d, open(f, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    e = [x.get("esito") for x in d["strisce"]]
    print("continua", e.count("continua"), "interrotta", e.count("interrotta"), "da verificare", e.count(None))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--fino")
    ap.add_argument("--scrivi")
    ap.add_argument("--calendario")
    ap.add_argument("--verifica")
    a = ap.parse_args()
    if a.verifica:
        verifica(a.verifica)
    elif a.fino and a.scrivi:
        scrivi(a)
    else:
        ap.error("serve --verifica, oppure --fino e --scrivi")
