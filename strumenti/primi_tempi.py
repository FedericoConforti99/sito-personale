"""Strisce sui primi tempi, per squadra, in tutte le partite o solo in casa / in trasferta.

  python3 -I primi_tempi.py --fino AAAA-MM-GG --scrivi dati/primitempi-AAAA-MM-GG.json [--calendario partite.csv] [--quote quote.csv]
  python3 -I primi_tempi.py --verifica dati/primitempi-AAAA-MM-GG.json

Risultati all'intervallo: football-data.co.uk, 22 campionati, stagione in corso e scorsa (se la squadra era nello stesso
Paese). quote.csv: lega,casa,ospite,giocata,quota,bookmaker,url,rilevata_il (giocate come in GIOCATE). Mai stimare una quota.
"""
import argparse, csv, datetime as dt, io, json, os, sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import strisce as S

MINIMO = 10
# chiave: (quando conta la partita, cosa deve succedere, giocata in casa, giocata fuori, evento più severo che la rende superflua)
# f1,s1 = gol fatti e subiti nel primo tempo; f,s = finali. Senza giocata: si può puntare solo a partita iniziata.
sempre = lambda f1, s1: True
EVENTI = {
    "vince1t": (sempre, lambda f1, s1, f, s: f1 > s1, "1 1T", "2 1T", None),
    "nonperde1t": (sempre, lambda f1, s1, f, s: f1 >= s1, "1X 1T", "X2 1T", "vince1t"),
    "perde1t": (sempre, lambda f1, s1, f, s: f1 < s1, "2 1T", "1 1T", None),
    "nonvince1t": (sempre, lambda f1, s1, f, s: f1 <= s1, "X2 1T", "1X 1T", "perde1t"),
    "pari1t": (sempre, lambda f1, s1, f, s: f1 == s1, "X 1T", "X 1T", None),
    "nonpari1t": (sempre, lambda f1, s1, f, s: f1 != s1, "12 1T", "12 1T", None),
    "over15_1t": (sempre, lambda f1, s1, f, s: f1 + s1 > 1, "Over 1,5 1T", "Over 1,5 1T", None),
    "over05_1t": (sempre, lambda f1, s1, f, s: f1 + s1 > 0, "Over 0,5 1T", "Over 0,5 1T", "over15_1t"),
    "under05_1t": (sempre, lambda f1, s1, f, s: f1 + s1 == 0, "Under 0,5 1T", "Under 0,5 1T", None),
    "under15_1t": (sempre, lambda f1, s1, f, s: f1 + s1 < 2, "Under 1,5 1T", "Under 1,5 1T", "under05_1t"),
    "avanti_vince": (lambda f1, s1: f1 > s1, lambda f1, s1, f, s: f > s, None, None, None),
    "avanti_nonperde": (lambda f1, s1: f1 > s1, lambda f1, s1, f, s: f >= s, None, None, "avanti_vince"),
    "sotto_perde": (lambda f1, s1: f1 < s1, lambda f1, s1, f, s: f < s, None, None, None),
    "sotto_nonvince": (lambda f1, s1: f1 < s1, lambda f1, s1, f, s: f <= s, None, None, "sotto_perde"),
}


def leggi(st, lega):
    out = []
    for r in csv.DictReader(io.StringIO(S.testo(f"mmz4281/{st}/{lega}.csv"))):
        try:
            g = [int(r[k]) for k in ("HTHG", "HTAG", "FTHG", "FTAG")]
        except (KeyError, ValueError, TypeError):
            continue
        out.append([lega, S.giorno(r["Date"]), r["HomeTeam"].strip(), r["AwayTeam"].strip(), *g])
    return out


def scarica(stagioni, leghe):
    with ThreadPoolExecutor(6) as ex:
        return [p for pp in ex.map(lambda x: leggi(*x), [(s, lg) for s in stagioni for lg in leghe]) for p in pp]


paese = lambda lg: lg.rstrip("0123456789") if lg != "EC" else "E"
visto = lambda p, sq: (p[4], p[5], p[6], p[7]) if p[2] == sq else (p[5], p[4], p[7], p[6])


def striscia(pp, sq, ev):
    """Partite di fila (dalla più recente) in cui l'evento è successo, tra quelle che soddisfano la condizione."""
    conta, ok = EVENTI[ev][:2]
    dentro, ultima = [], None
    for p in reversed(pp):
        v = visto(p, sq)
        if not conta(*v[:2]):
            continue
        if not ok(*v):
            ultima = p[1]
            break
        dentro.append(p)
    return dentro, ultima


def trova(pp, sq, in_casa):
    ambiti = {"tutte": pp, "casa" if in_casa else "trasferta": [p for p in pp if (p[2] == sq) == in_casa]}
    fatte = {(a, ev): striscia(qq, sq, ev) for a, qq in ambiti.items() for ev in EVENTI}
    out = []
    for (a, ev), (d, ultima) in fatte.items():
        severo = EVENTI[ev][4]
        if len(d) < MINIMO or severo and len(fatte[(a, severo)][0]) >= len(d):
            continue
        # la striscia in casa (o fuori) si aggiunge solo se va più indietro di quella su tutte le partite
        if a != "tutte" and len(fatte[("tutte", ev)][0]) >= MINIMO and \
                len(d) <= sum((p[2] == sq) == in_casa for p in fatte[("tutte", ev)][0]):
            continue
        out.append({"evento": ev, "ambito": a, "partite": len(d), "ultima": ultima, "ultime": [p[1:] for p in d[:10]]})
    return out


def scrivi(a):
    oggi = dt.date.today()
    st, prima = S.stagione(oggi), S.stagione(oggi.replace(year=oggi.year - 1, day=1))
    partite = sorted(scarica([st, prima], S.LEGHE), key=lambda p: p[1])
    per = {}
    for p in partite:
        for sq in p[2:4]:
            per.setdefault((paese(p[0]), sq), []).append(p)
    quote = {}
    if a.quote:
        for r in csv.DictReader(open(a.quote, encoding="utf-8")):
            quote[(r["lega"], r["casa"], r["ospite"], r["giocata"])] = {"quota": float(r["quota"]), "bookmaker": r["bookmaker"], "url": r["url"], "rilevata": r["rilevata_il"]}
    cal, adesso, out, usate = S.calendario(a.calendario), dt.datetime.now(dt.timezone.utc), [], set()
    for (lg, sq), qq in cal.items():
        q = next((q for q in qq if dt.datetime.fromisoformat(q["inizio"]) > adesso), None)
        if lg not in S.LEGHE or not q or q["inizio"][:10] > a.fino:
            continue
        in_casa = q["casa"] == sq
        for x in trova(per.get((paese(lg), sq), []), sq, in_casa):
            giocata = EVENTI[x["evento"]][2 if in_casa else 3]
            k = (lg, q["casa"], q["ospite"], giocata)
            usate.add(k)
            out.append({"lega": lg, "nome": sq, **x, "giocata": giocata, **({"quota": quote[k]} if k in quote else {}),
                        "partita": {c: q[c] for c in ("casa", "ospite", "inizio")}})
    for k in quote.keys() - usate:
        print("Quota senza striscia:", k, file=sys.stderr)
    out.sort(key=lambda x: -x["partite"])
    # quanto spesso l'evento succede in generale: (evento, ambito) su tutte le squadre
    medie = {}
    for ev, (conta, ok, *_) in EVENTI.items():
        casa = [ok(*p[4:]) for p in partite if conta(*p[4:6])]
        fuori = [ok(p[5], p[4], p[7], p[6]) for p in partite if conta(p[5], p[4])]
        medie[ev] = {k: round(100 * sum(v) / len(v)) for k, v in (("casa", casa), ("trasferta", fuori), ("tutte", casa + fuori))}
    json.dump({"ricerca": oggi.isoformat(), "medie": medie, "strisce": out}, open(a.scrivi, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    indice = os.path.join(os.path.dirname(os.path.abspath(a.scrivi)), "primitempi-indice.json")
    date = json.load(open(indice, encoding="utf-8")) if os.path.exists(indice) else []
    json.dump(sorted({*date, oggi.isoformat()}, reverse=True), open(indice, "w", encoding="utf-8"))
    print(len(out), "strisce,", sum("quota" in x for x in out), "con quota")


def verifica(f):
    """esito: continua, interrotta, oppure non_vale se la condizione (avanti o sotto all'intervallo) non si è presentata."""
    d = json.load(open(f, encoding="utf-8"))
    idx = {(p[0], p[2], p[3]): p for p in scarica([S.stagione(dt.date.today())], sorted({x["lega"] for x in d["strisce"]})) if p[1] >= d["ricerca"]}
    for x in d["strisce"]:
        p = idx.get((x["lega"], x["partita"]["casa"], x["partita"]["ospite"]))
        if p:
            conta, ok = EVENTI[x["evento"]][:2]
            v = visto(p, x["nome"])
            x["finale"] = p[4:]
            x["esito"] = "non_vale" if not conta(*v[:2]) else "continua" if ok(*v) else "interrotta"
    json.dump(d, open(f, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    e = [x.get("esito") for x in d["strisce"]]
    print({k or "da verificare": e.count(k) for k in ("continua", "interrotta", "non_vale", None)})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    for o in ("--fino", "--scrivi", "--calendario", "--quote", "--verifica"):
        ap.add_argument(o)
    a = ap.parse_args()
    if a.verifica:
        verifica(a.verifica)
    elif a.fino and a.scrivi:
        scrivi(a)
    else:
        ap.error("serve --verifica, oppure --fino e --scrivi")
