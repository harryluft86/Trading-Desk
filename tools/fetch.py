"""Trading Desk – Datenabruf.
Schreibt <out>/d.json (Tageskerzen, News, Kursprüfung, Reddit) und <out>/h.json (Stundenkerzen).
Aufruf: python3 -I fetch.py <out-dir> [reddit.json] [forecast.json] [watch.json]
watch.json: {"syms":[{"s":"AMD","k":"US-Aktie","n":"AMD"}, ...]} = Watchlist aus dem Dashboard, wird wie die festen Werte voll geladen.
Zusätzlich <out>/u.json: Suchverzeichnis (rund 350 bekannte Werte, nur Tageskerzen eines Jahres).
Quellen: Binance (Krypto), Yahoo Finance (Aktien, ETFs, News, Analysten-Schlagzeilen, zweiter Handelsplatz),
optional Reddit-JSON und Analysten-Konsens-JSON (forecast.json, per Websuche gepflegt).
Ansagen: Truth-Social-Beiträge von Donald Trump über das öffentliche Archiv trumpstruth.org (RSS),
Aussagen großer Tech-Chefs und Politik-Schlagzeilen über Finnhub-Nachrichten (Reuters, CNBC, Yahoo …).
Quartalszahlen: Finnhub-Kalender mit Gewinn- und Umsatzschätzung, dazu die letzten vier Überraschungen.
Finnhub-Schlüssel: Umgebungsvariable FINNHUB_TOKEN; ohne sie fehlen nur diese Teile.
"""
import json, urllib.request, urllib.parse, urllib.error, time, sys, math, re, os, html, datetime
import email.utils
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

UA = {"User-Agent": "Mozilla/5.0"}
Y = "https://query1.finance.yahoo.com"

def get(u, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r:
                return json.load(r)
        except Exception as e:
            print("retry", u[:90], e, file=sys.stderr); time.sleep(1.5 * (i + 1))
    return None

def sig(x, n=6):
    if not x: return x
    d = n - int(math.floor(math.log10(abs(x)))) - 1
    return round(x, max(d, 0))

# (Symbol, Name, Klasse, Suchbegriff für News)
CRYPTO = [("BTC","Bitcoin"),("ETH","Ethereum"),("SOL","Solana"),("XRP","XRP"),("BNB","BNB"),("DOGE","Dogecoin"),("ADA","Cardano"),("AVAX","Avalanche"),("LINK","Chainlink"),("DOT","Polkadot"),("LTC","Litecoin"),("TRX","Tron"),("NEAR","NEAR Protocol"),("SUI","Sui"),("TON","Toncoin")]
US = [("NVDA","Nvidia"),("TSLA","Tesla"),("AAPL","Apple"),("MSFT","Microsoft"),("AMD","AMD"),("AMZN","Amazon"),("META","Meta"),("GOOGL","Alphabet"),("AVGO","Broadcom"),("NFLX","Netflix"),("PLTR","Palantir"),("COIN","Coinbase"),("MSTR","Strategy"),("INTC","Intel"),("MU","Micron"),("ORCL","Oracle"),("CRM","Salesforce"),("UBER","Uber"),("SHOP","Shopify"),("SMCI","Super Micro"),("ARM","Arm Holdings"),("HOOD","Robinhood"),("SOFI","SoFi"),("GME","GameStop"),("AMC","AMC Entertainment"),("RKLB","Rocket Lab"),("IONQ","IonQ"),("PANW","Palo Alto Networks"),("LULU","Lululemon"),("JPM","JPMorgan"),("V","Visa"),("MA","Mastercard"),("LLY","Eli Lilly"),("UNH","UnitedHealth"),("XOM","Exxon Mobil"),("KO","Coca-Cola"),("WMT","Walmart"),("COST","Costco"),("DIS","Disney"),("BA","Boeing"),("ANT","Anthropic"),("SPCX","SpaceX")]
DE = [("SAP.DE","SAP"),("SIE.DE","Siemens"),("ALV.DE","Allianz"),("DTE.DE","Deutsche Telekom"),("RHM.DE","Rheinmetall"),("MBG.DE","Mercedes-Benz"),("BMW.DE","BMW"),("VOW3.DE","Volkswagen"),("BAS.DE","BASF"),("BAYN.DE","Bayer"),("IFX.DE","Infineon"),("ADS.DE","Adidas"),("DBK.DE","Deutsche Bank"),("AIR.DE","Airbus"),("MUV2.DE","Munich Re"),("DHL.DE","DHL Group"),("ENR.DE","Siemens Energy")]
ETF = [("SPY","S&P 500 ETF"),("QQQ","Nasdaq 100 ETF"),("^GDAXI","DAX"),("GLD","Gold ETF"),("SOXL","Halbleiter 3x ETF")]

def binance(sym, interval, limit, partial=False):
    out, end = [], None
    while len(out) < limit:
        n = min(1000, limit - len(out))
        k = get(f"https://data-api.binance.vision/api/v3/klines?symbol={sym}USDT&interval={interval}&limit={n}" + (f"&endTime={end}" if end else ""))
        if not k: break
        out = k + out; end = k[0][0] - 1
        if len(k) < n: break
    now_ms = time.time() * 1000  # nur abgeschlossene Kerzen (Schlusszeit r[6] liegt in der Vergangenheit)
    return [[int(r[0] / 1000), sig(float(r[1])), sig(float(r[2])), sig(float(r[3])), sig(float(r[4])), sig(float(r[7]), 4)] for r in out if partial or r[6] < now_ms]

def weekly(rows):
    """Tageskerzen zu Wochenkerzen (Woche ab Montag 00:00 UTC)."""
    out = []
    for r in rows:
        wk = (r[0] // 86400 + 3) // 7
        if out and out[-1][6] == wk:
            w = out[-1]; w[2] = max(w[2], r[2]); w[3] = min(w[3], r[3]); w[4] = r[4]; w[5] = sig((w[5] or 0) + (r[5] or 0), 4)
        else: out.append([r[0], r[1], r[2], r[3], r[4], r[5], wk])
    return [w[:6] for w in out]

def yahoo(sym, rng, interval):
    j = get(f"{Y}/v8/finance/chart/{urllib.parse.quote(sym)}?range={rng}&interval={interval}")
    try:
        r = j["chart"]["result"][0]; q = r["indicators"]["quote"][0]
    except Exception:
        return [], {}
    out, m = [], r.get("meta", {})
    ts = r.get("timestamp") or []
    for i, t in enumerate(ts):
        o, h, l, c, v = (q[k][i] for k in ("open", "high", "low", "close", "volume"))
        # Yahoo liefert die jüngste Kerze manchmal ohne Schlusskurs; der aktuelle Kurs steht dann im Kopf (meta)
        px, mt = m.get("regularMarketPrice"), m.get("regularMarketTime") or 0
        if c is None and i == len(ts) - 1 and px and mt // 86400 == t // 86400:
            c = px
            h = max(x for x in (h, m.get("regularMarketDayHigh"), c) if x)
            l = min(x for x in (l, m.get("regularMarketDayLow"), c) if x)
            if o is None: o = c
            if v is None: v = m.get("regularMarketVolume")
        if None in (o, h, l, c): continue
        out.append([t, sig(o), sig(h), sig(l), sig(c), sig((v or 0) * c, 4)])
    return out, m

# ---------- Suchverzeichnis: bekannte Werte, die nur bei einer Suche gebraucht werden ----------
UNI_CRYPTO = "BCH XLM HBAR UNI APT ICP ETC FIL ATOM ARB OP INJ AAVE RENDER TAO WLD SEI TIA FET ALGO VET STX IMX GRT ENA ONDO PEPE SHIB BONK TRUMP JUP PENDLE CRV LDO MKR SAND MANA AXS EGLD THETA".split()
CNAME = {"BCH": "Bitcoin Cash", "XLM": "Stellar", "HBAR": "Hedera", "UNI": "Uniswap", "APT": "Aptos", "ICP": "Internet Computer", "ETC": "Ethereum Classic", "FIL": "Filecoin", "ATOM": "Cosmos", "ARB": "Arbitrum", "OP": "Optimism", "INJ": "Injective", "AAVE": "Aave", "RENDER": "Render", "TAO": "Bittensor", "WLD": "Worldcoin", "SEI": "Sei", "TIA": "Celestia", "FET": "Artificial Superintelligence Alliance", "ALGO": "Algorand", "VET": "VeChain", "STX": "Stacks", "IMX": "Immutable", "GRT": "The Graph", "ENA": "Ethena", "ONDO": "Ondo", "PEPE": "Pepe", "SHIB": "Shiba Inu", "BONK": "Bonk", "TRUMP": "Official Trump", "JUP": "Jupiter", "PENDLE": "Pendle", "CRV": "Curve DAO", "LDO": "Lido DAO", "MKR": "Maker", "SAND": "The Sandbox", "MANA": "Decentraland", "AXS": "Axie Infinity", "EGLD": "MultiversX", "THETA": "Theta Network"}
UNI_US = """ADBE ABNB ADI ADP AMAT AMGN ASML AZN BIIB BKNG BKR CDNS CEG CHTR CMCSA CPRT CRWD CSCO CSGP CSX CTAS CTSH DASH DDOG DXCM EA EXC FANG FAST FTNT GEHC GFS GILD HON IDXX ISRG KDP KHC KLAC LIN LRCX MAR MCHP MDB MDLZ MELI MNST MRVL NXPI ODFL ON ORLY PAYX PCAR PDD PEP PYPL QCOM REGN ROP ROST SBUX SNPS TEAM TMUS TTD TTWO TXN VRSK VRTX WBD WDAY XEL ZS
ABBV ABT ACN AIG AMT AXP BAC BK BLK BMY BRK-B C CAT CB CI CL COP CVS CVX DE DHR DUK ELV EMR F FDX GD GE GM GS HD IBM JNJ KMI LMT LOW MCD MDT MET MMM MO MRK MS NEE NKE NOW PFE PG PGR PLD PM RTX SCHW SO SPGI T TGT TJX TMO UNP UPS USB VZ WFC
SNOW NET RDDT RBLX DKNG AFRM U PINS SNAP LYFT ROKU ZM DOCU OKTA TWLO ETSY CHWY W SPOT SE NU BABA JD BIDU TSM SONY TM NVO SHEL BP RIVN LCID NIO XPEV LI F GRAB CVNA APP TOST DUOL ASTS OKLO SMR VST NRG CCJ ACHR JOBY QBTS RGTI MARA RIOT CLSK HUT IREN CORZ BITF GLXY CRCL BMNR BLK KKR APO BX""".split()
UNI_DE = """ADS.DE BEI.DE BNR.DE CBK.DE CON.DE 1COV.DE DB1.DE DTG.DE EOAN.DE FRE.DE FME.DE HNR1.DE HEI.DE HEN3.DE MRK.DE MTX.DE P911.DE PAH3.DE QIA.DE RWE.DE SHL.DE SY1.DE VNA.DE ZAL.DE G1A.DE
AIXA.DE AFX.DE BC8.DE COK.DE DWNI.DE EVK.DE EVT.DE FRA.DE FPE3.DE GXI.DE HAG.DE HFG.DE HOT.DE JEN.DE KGX.DE LEG.DE LHA.DE NEM.DE NDA.DE PUM.DE R3NK.DE RAA.DE RHK.DE SAX.DE SDF.DE SMHN.DE SRT3.DE TAG.DE TKA.DE TLX.DE TMV.DE UTDI.DE WAF.DE 8TRA.DE HLAG.DE IOS.DE S92.DE NA9.DE ELG.DE SIX2.DE""".split()
UNI_ETF = "VOO VTI IWM DIA EEM VGK EWG EWJ TLT IEF SLV USO ARKK SMH XLK XLE XLF XLV XLI VNQ IBIT ETHA TQQQ SQQQ URA LIT ICLN".split()

def universe(skip):
    items = [(s, "Krypto") for s in UNI_CRYPTO] + [(s, "US-Aktie") for s in UNI_US] + [(s, "DE-Aktie") for s in UNI_DE] + [(s, "ETF") for s in UNI_ETF]
    seen, todo = set(skip), []
    for s, k in items:
        if s not in seen: seen.add(s); todo.append((s, k))
    def one(x):
        s, k = x
        if k == "Krypto":
            d = binance(s, "1d", 400); n, cur = CNAME.get(s, s), "USD"
        else:
            d, m = yahoo(s, "1y", "1d"); n = m.get("shortName") or m.get("longName") or s; cur = m.get("currency", "USD")
        d = [[r[0], sig(r[1], 5), sig(r[2], 5), sig(r[3], 5), sig(r[4], 5), sig(r[5], 3)] for r in d[-260:]]
        return {"s": s, "n": n, "k": k, "cur": cur, "d": d}
    with ThreadPoolExecutor(6) as ex:
        res = list(ex.map(one, todo))
    return [a for a in res if len(a["d"]) >= 60 and a["cur"] in ("USD", "EUR")]

# ---------- Nachrichten ----------
STOP = set("""the and for with from that this into over after about their will have has are was were more than what when which while your stock stocks shares share market markets price prices
could would should says said report reports news today week year analyst analysts investors buy sell why how its it's new just still here make makes rally falls rises jumps drops""".split())
def toks(s):
    return {w for w in re.findall(r"[a-zäöüß0-9]{4,}", s.lower()) if w not in STOP}

ALIAS = {"GOOGL": ["Google", "Alphabet"], "META": ["Meta Platforms", "Meta"], "MSTR": ["MicroStrategy", "Strategy Inc", "Saylor"], "LLY": ["Eli Lilly", "Lilly"],
         "SMCI": ["Super Micro", "Supermicro"], "ARM": ["Arm Holdings"], "PANW": ["Palo Alto"], "RKLB": ["Rocket Lab"], "DTE.DE": ["Telekom"], "VOW3.DE": ["Volkswagen", "VW"],
         "MBG.DE": ["Mercedes"], "MUV2.DE": ["Munich Re", "Munich Reinsurance"], "DHL.DE": ["DHL"], "ENR.DE": ["Siemens Energy"], "SIE.DE": ["Siemens AG", "Siemens"],
         "DBK.DE": ["Deutsche Bank"], "AMC": ["AMC Entertainment", "AMC"], "JPM": ["JPMorgan", "JP Morgan"], "XOM": ["Exxon"], "KO": ["Coca-Cola"], "BA": ["Boeing"],
         "V": ["Visa"], "MA": ["Mastercard"], "DIS": ["Disney"], "UNH": ["UnitedHealth"], "ANT": ["Anthropic"], "SPCX": ["SpaceX"], "TON": ["Toncoin", "TON"], "NEAR": ["NEAR Protocol"],
         "SUI": ["Sui"], "BNB": ["BNB", "Binance Coin"], "LINK": ["Chainlink"], "TRX": ["Tron", "TRX"]}
NOTALIAS = {"SIE.DE": ["Siemens Energy", "Siemens Healthineers"], "META": ["Meta Materials"], "AMC": ["AMC Networks"]}
def mentions(sym, name, title):
    base = sym.split(".")[0].lstrip("^")
    if any(re.search(re.escape(k), title, re.I) for k in NOTALIAS.get(sym, [])): return False
    keys = ALIAS.get(sym) or ALIAS.get(base) or [name]
    if any(re.search(r"(?<![A-Za-z])" + re.escape(k) + r"(?![A-Za-z])", title, 0 if k.isupper() else re.I) for k in keys): return True
    return len(base) >= 3 and re.search(r"(?<![A-Za-z$])\$?" + re.escape(base) + r"(?![A-Za-z])", title) is not None
def news(sym, name, cls):
    q = name if cls in ("Krypto", "DE-Aktie", "ETF") else sym
    j = get(f"{Y}/v1/finance/search?q={urllib.parse.quote(q)}&newsCount=25&quotesCount=0") or {}
    now = time.time(); items = []
    for n in j.get("news", []):
        t = n.get("providerPublishTime", 0)
        title = n.get("title", ""); link = n.get("link", "")
        rel = n.get("relatedTickers") or []
        if now - t > 7 * 86400 or not link.startswith("https://"): continue
        if cls != "ETF" and not mentions(sym, name, title): continue
        items.append({"t": t, "title": title, "pub": n.get("publisher", "?"), "link": link})
    # Cluster: gleiche Geschichte = mind. 2 gemeinsame Schlüsselwörter, innerhalb 72 h
    ign = toks(name) | {sym.lower().split(".")[0]}
    cl = []
    for it in sorted(items, key=lambda x: -x["t"]):
        tk = toks(it["title"]) - ign
        for c in cl:
            if abs(c["t"] - it["t"]) < 72 * 3600 and len(tk & c["tk"]) >= 2:
                c["items"].append(it); c["tk"] |= tk; break
        else:
            cl.append({"t": it["t"], "title": it["title"], "tk": tk, "items": [it]})
    out = []
    for c in cl:
        pubs = sorted({i["pub"] for i in c["items"]})
        out.append({"t": c["t"], "title": c["title"], "pubs": pubs, "ok": len(pubs) >= 2, "items": c["items"][:6]})
    return out[:12]

# ---------- Analysten & Prognosen ----------
BROKERS = ["Goldman Sachs","Morgan Stanley","JPMorgan","JP Morgan","Bank of America","BofA","Citi","Citigroup","Wells Fargo","Barclays","UBS","Deutsche Bank","Jefferies","Bernstein","Evercore ISI","Evercore","Baird","Piper Sandler","Cantor Fitzgerald","Mizuho","Needham","KeyBanc","Raymond James","RBC","TD Cowen","Cowen","Truist","Oppenheimer","BMO","Wedbush","Stifel","Loop Capital","Melius","HSBC","Macquarie","Bernstein SocGen","Telsey Advisory","Telsey","Rosenblatt","Benchmark","Susquehanna","Guggenheim","Argus","DZ Bank","Berenberg","Warburg","Kepler","Jefferies","Deutsche Bank Research","Exane","BNP Paribas","Societe Generale","Morningstar","Redburn","Bryan Garnier","Metzler","Hauck","Baader","LBBW","Commerzbank","Equita","Mediobanca","Santander","Nomura","Daiwa","Erste","Oddo","Citizens JMP","JMP","Northland","Roth","William Blair","Seaport","Craig-Hallum","Canaccord","Lake Street","Bernstein Research","Scotiabank","CIBC","Wolfe Research","Melius Research","Arete","New Street","DA Davidson","D.A. Davidson","Tigress","Phillip Securities","CFRA","Zacks"]
BRE = re.compile(r"(?<![A-Za-z])(" + "|".join(re.escape(b) for b in sorted(set(BROKERS), key=len, reverse=True)) + r")(?![A-Za-z])")
NUM = r"(?:US)?[$€]?\s?(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?:euros?|Euro|EUR|USD|dollars?)?"
TGT = re.compile(r"(?:price target|Price Target|PT|Kursziel|target price|Target Price|price objective)\b[^$€\d]{0,60}?\b(?:to|auf|at|of)\s+" + NUM, re.I)
TGT3 = re.compile(r"[$€]\s?(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?:price\s+)?target", re.I)
TGT2 = re.compile(r"(?:to|auf)\s+" + NUM + r"[^.]{0,30}?(?:price target|Kursziel)", re.I)
FROM = re.compile(r"\b(?:from|von)\s+" + NUM, re.I)
RAT_POS = r"(Buy|Outperform|Overweight|Strong Buy|Accumulate|Kaufen|Add|Positive|Sector Outperform|Market Outperform)"
RAT_NEU = r"(Hold|Neutral|Equal[- ]Weight|Market Perform|Sector Perform|Peer Perform|In[- ]Line|Halten|Sector Weight)"
RAT_NEG = r"(Sell|Underperform|Underweight|Reduce|Verkaufen|Negative)"
def rating(t):
    m = re.search(r"\b(?:to|auf)\s+(?:an?\s+)?'?\"?(" + "|".join([RAT_POS[1:-1], RAT_NEU[1:-1], RAT_NEG[1:-1]]) + r")\b", t, re.I) \
        or re.search(r"(?:Keeps|Maintains|Reiterates|Retains|Initiates[^,]*?with|Starts[^,]*?at|Resumes[^,]*?with)\s+(?:an?\s+)?(" + "|".join([RAT_POS[1:-1], RAT_NEU[1:-1], RAT_NEG[1:-1]]) + r")\b", t, re.I)
    if not m: return None, 0
    r = m.group(1)
    return r.title(), 1 if re.fullmatch(RAT_POS, r, re.I) else -1 if re.fullmatch(RAT_NEG, r, re.I) else 0
def num(x): return float(x.replace(",", ""))
GUID_UP = re.compile(r"\b(raises|lifts|boosts|hikes|increases|upbeat|tops|beats|above)\b[^.]{0,40}\b(guidance|outlook|forecast|estimates|expectations|Prognose)", re.I)
GUID_DN = re.compile(r"\b(cuts|lowers|slashes|trims|reduces|weak|soft|disappointing|misses|below|warns)\b[^.]{0,40}\b(guidance|outlook|forecast|estimates|expectations|Prognose|revenue target)", re.I)
GUID_DN2 = re.compile(r"\b(guidance|outlook|forecast|Prognose)\b[^.]{0,20}\b(cut|lowered|slashed)\b", re.I)
MARKET = re.compile(r"Market (Forecast|Report|Size|to Grow|Outlook)|Forecasts? Growth from|Market Research|stocks to buy|top \d+|names (two|three|four|five|six|\d+)|picks|expense outlook|cost outlook", re.I)
ACTV = re.compile(r"\b(upgrad\w*|downgrad\w*|initiat\w*|starts|resumes|adjusts|raises|lifts|boosts|cuts|lowers|trims|slashes|maintains|reiterates|keeps|hebt|senkt|bestätigt|price target|Kursziel|target)\b", re.I)
def parse_analyst(items, px, self_names=()):
    acts, guid = [], []
    selfre = re.compile(r"^(?:" + "|".join(re.escape(x) for x in self_names) + r")\b", re.I) if self_names else None
    for it in items:
        t = it["title"]
        if MARKET.search(t): continue
        b = BRE.search(t)
        if b and any(b.group(1).lower() in x.lower() or x.lower() in b.group(1).lower() for x in self_names): b = None  # die Bank selbst, kein Analyst
        if selfre and selfre.search(t) and re.search(r"\b(ratings|stocks|shares of|names)\b", t, re.I): continue  # Bank bewertet andere
        if b and not ACTV.search(t): b = None
        m = TGT.search(t) or TGT2.search(t) or TGT3.search(t)
        up = re.search(r"\bupgrade", t, re.I); dn = re.search(r"\bdowngrade", t, re.I)
        ini = re.search(r"\b(initiat\w*|starts|resumes)\b[^.,]{0,30}\b(coverage|at|with)\b", t, re.I)
        r, rv = rating(t)
        to = num(m.group(1)) if m else None
        fr = None
        if m:
            f = FROM.search(t[m.end():]) or FROM.search(t)
            if f: fr = num(f.group(1))
        if to is not None and px and not (0.2 * px < to < 5 * px): to = None
        if fr is not None and px and not (0.2 * px < fr < 5 * px): fr = None
        if b and (to is not None or up or dn or ini or r):
            d = "up" if up else "down" if dn else "init" if ini else ("raise" if to and fr and to > fr else "cut" if to and fr and to < fr else "keep")
            acts.append(dict(it, broker=b.group(1).replace("JP Morgan", "JPMorgan").replace("BofA", "Bank of America").replace("Citigroup", "Citi").replace("Evercore ISI", "Evercore").replace("Telsey Advisory", "Telsey"), to=to, fr=fr, rating=r, rv=rv, dir=d))
            continue
        gu, gd = GUID_UP.search(t), GUID_DN.search(t) or GUID_DN2.search(t)
        if gu and not gd: guid.append(dict(it, dir=1))
        elif gd and not gu: guid.append(dict(it, dir=-1))
    return acts, guid

def analyst(sym, name, cls, px):
    """Analystenaktionen (Kursziel, Einstufung) und Prognose-/Zahlen-Meldungen der letzten 60 Tage aus Yahoo-Schlagzeilen."""
    if cls not in ("US-Aktie", "DE-Aktie"): return None
    q = sym if cls == "US-Aktie" else name
    j = get(f"{Y}/v1/finance/search?q={urllib.parse.quote(q)}&newsCount=50&quotesCount=0") or {}
    now = time.time(); items = []
    for n in j.get("news", []):
        t = n.get("providerPublishTime", 0); title = n.get("title", ""); link = n.get("link", "")
        if now - t > 60 * 86400 or not link.startswith("https://") or not mentions(sym, name, title): continue
        items.append({"t": t, "title": title, "pub": n.get("publisher", "?"), "link": link})
    acts, guid = parse_analyst(items, px, ALIAS.get(sym, []) + [name])
    # gleiche Analystenaktion (gleiches Haus, höchstens 5 Tage auseinander, kein widersprechendes Ziel) von mehreren Verlagen = ein Eintrag mit mehreren Quellen
    out = []
    for x in sorted(acts, key=lambda z: -z["t"]):
        g = next((g for g in out if g["b"] == x["broker"] and abs(g["t"] - x["t"]) < 5 * 86400 and (g["to"] is None or x["to"] is None or g["to"] == x["to"])), None)
        if g:
            if x["pub"] not in g["pubs"]: g["pubs"].append(x["pub"]); g["links"].append(x["link"])
            for k, v in (("to", x["to"]), ("fr", x["fr"]), ("r", x["rating"])):
                if g[k] is None and v is not None: g[k] = v
            if x["rating"] and not g["rv"]: g["rv"] = x["rv"]
            if g["dir"] == "keep" and x["dir"] != "keep": g["dir"] = x["dir"]
        else:
            out.append({"t": x["t"], "b": x["broker"], "to": x["to"], "fr": x["fr"], "r": x["rating"], "rv": x["rv"], "dir": x["dir"], "title": x["title"], "pubs": [x["pub"]], "links": [x["link"]]})
    gl = []
    for x in sorted(guid, key=lambda z: -z["t"])[:8]:
        gl.append({"t": x["t"], "dir": x["dir"], "title": x["title"], "pub": x["pub"], "link": x["link"]})
    return {"acts": out[:20], "guid": gl}

# ---------- Zweiter Handelsplatz / Anbieter ----------
VENUE = {"GER": "Xetra", "FRA": "Börse Frankfurt", "STU": "Börse Stuttgart", "MUN": "Börse München", "BER": "Börse Berlin", "DUS": "Börse Düsseldorf", "HAM": "Börse Hamburg"}
def _search(q, n=20):
    return (get(f"{Y}/v1/finance/search?q={urllib.parse.quote(q)}&quotesCount={n}&newsCount=0") or {}).get("quotes", [])
def _has(sym):
    b, _ = yahoo(sym, "5d", "1h"); return bool(b)
# Bekannte Kürzel deutscher Handelsplätze für US-Werte (werden über die Kursabweichung plausibilisiert)
KNOWN = {"AMD": ["AMD"], "META": ["FB2A"], "GOOGL": ["ABEA"], "MSTR": ["MIGA"], "INTC": ["INL"], "JPM": ["CMC"], "XOM": ["XONA"], "KO": ["CCC3"],
         "COST": ["CTO"], "LULU": ["LUL"], "HOOD": ["7HD"], "SOFI": ["8SF"], "IONQ": ["2BZ"], "SPCX": ["SPX0"]}
def second_symbol(sym, name, cls):
    if cls == "ETF": return None, None
    if cls == "Krypto":
        if _has(sym + "-USD"): return sym + "-USD", "Yahoo Finance"
        for x in _search(name + " USD"):
            if x.get("quoteType") == "CRYPTOCURRENCY" and str(x.get("symbol", "")).startswith(sym) and x["symbol"].endswith("-USD"):
                return x["symbol"], "Yahoo Finance"
        return None, None
    base = sym.split(".")[0]
    if cls == "DE-Aktie":
        for suf, v in ((".F", "Börse Frankfurt"), (".SG", "Börse Stuttgart"), (".MU", "Börse München"), (".BE", "Börse Berlin")):
            if _has(base + suf): return base + suf, v
        return None, None
    for code in KNOWN.get(sym, []):
        for suf, v in ((".DE", "Xetra"), (".F", "Börse Frankfurt")):
            if _has(code + suf): return code + suf, v
    key = name.split()[0].upper()[:5]
    for q in (name, sym, name + " Xetra"):
        for x in _search(q):
            s = x.get("symbol", ""); nm = (str(x.get("shortname", "")) + " " + str(x.get("longname", ""))).upper()
            if x.get("quoteType") == "EQUITY" and x.get("exchange") in VENUE and s != sym and (key in nm or base in nm):
                return s, VENUE[x["exchange"]]
    return None, None

def fx_hourly():
    b, _ = yahoo("EURUSD=X", "5d", "1h"); return {r[0] // 3600: r[4] for r in b}

def verify(a, fxh):
    s2, venue = second_symbol(a["s"], a["n"], a["k"])
    p1 = {r[0] // 3600: r[4] for r in a["h"][-120:]}
    res = {"a": {"src": "Binance" if a["k"] == "Krypto" else "Yahoo Finance (" + a.get("ex", "Heimatbörse") + ")", "sym": a["s"]}}
    if not s2:
        res["b"] = None; return res
    b, meta = yahoo(s2, "5d", "1h")
    if not b:
        res["b"] = None; return res
    p2 = {r[0] // 3600: r[4] for r in b}; c2 = meta.get("currency", "USD")
    common = sorted(set(p1) & set(p2))
    if not common:
        res["b"] = None; return res
    h = common[-1]; x1, x2 = p1[h], p2[h]
    fx = fxh.get(h) or (list(fxh.values())[-1] if fxh else 1.08)
    if c2 != a["cur"]:
        x2c = x2 * fx if (c2 == "EUR" and a["cur"] == "USD") else x2 / fx if (c2 == "USD" and a["cur"] == "EUR") else None
    else:
        x2c = x2
    if c2 == "GBp" or x2c is None:
        res["b"] = None; return res
    res["a"].update({"px": x1, "t": h * 3600})
    res["b"] = {"src": venue if a["k"] != "Krypto" else "Yahoo Finance", "sym": s2, "px": x2, "cur": c2, "conv": sig(x2c), "t": h * 3600}
    if abs(x2c / x1 - 1) > 0.08:  # andere Aktiengattung oder falsche Zuordnung, nicht vergleichbar
        res["b"] = None; return res
    res["dev"] = round(x2c / x1 - 1, 5); res["ok"] = abs(res["dev"]) < 0.01
    return res

# ---------- Reddit ----------
SUBS = ["wallstreetbets", "stocks", "investing", "mauerstrassenwetten", "Finanzen", "CryptoCurrency"]
def reddit_live(assets):
    posts = []
    for s in SUBS:
        j = get(f"https://www.reddit.com/r/{s}/hot.json?limit=100", tries=1)
        if not j: return None
        for p in j.get("data", {}).get("children", []):
            d = p.get("data", {})
            posts.append({"sub": s, "title": d.get("title", ""), "score": d.get("score", 0), "com": d.get("num_comments", 0), "t": d.get("created_utc", 0), "link": "https://www.reddit.com" + d.get("permalink", "")})
    per = {}
    for a in assets:
        base = a["s"].split(".")[0].lstrip("^")
        pat = re.compile(r"(\$" + re.escape(base) + r"\b" + (r"|\b" + re.escape(base) + r"\b" if len(base) >= 3 else "") + r"|\b" + re.escape(a["n"].split()[0]) + r"\b)", re.I if len(base) >= 4 else 0)
        hits = [p for p in posts if pat.search(p["title"]) or re.search(r"\b" + re.escape(a["n"].split()[0]) + r"\b", p["title"], re.I)]
        if hits:
            per[a["s"]] = {"n": len(hits), "posts": sorted(hits, key=lambda p: -p["score"])[:5]}
    return {"mode": "live", "t": int(time.time()), "subs": SUBS, "per": per}

# ---------- Ansagen: Truth Social, Chef-Aussagen, Politik ----------
FH = "https://finnhub.io/api/v1"
_fh = {"t": 0.0, "off": False}
def fh(path, **q):
    """Finnhub, höchstens rund 55 Abrufe pro Minute. Bei fehlendem Schlüssel (401/403 beim ersten Abruf) wird Finnhub übersprungen."""
    if _fh["off"]: return None
    w = 1.1 - (time.time() - _fh["t"])
    if w > 0: time.sleep(w)
    _fh["t"] = time.time()
    h = dict(UA); tok = os.environ.get("FINNHUB_TOKEN", "")
    if tok and tok != "proxy-injected": h["X-Finnhub-Token"] = tok
    u = f"{FH}/{path}?" + urllib.parse.urlencode(q)
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=h), timeout=40) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            print("finnhub", path, e.code, file=sys.stderr)
            if e.code == 401: _fh["off"] = True; return None
            if e.code == 403: return None
            time.sleep(20 if e.code == 429 else 3)
        except Exception as e:
            print("finnhub", path, e, file=sys.stderr); time.sleep(3)
    return None

TRUTH = "https://www.trumpstruth.org/feed"
def truth(days=10):
    try:
        with urllib.request.urlopen(urllib.request.Request(TRUTH, headers=UA), timeout=30) as r:
            root = ET.fromstring(r.read(4_000_000))
    except Exception as e:
        print("truth", e, file=sys.stderr); return None
    out = []; now = time.time()
    for it in root.iter("item"):
        f = {c.tag.split("}")[-1]: (c.text or "") for c in it}
        try: t = int(email.utils.parsedate_to_datetime(f.get("pubDate", "")).timestamp())
        except Exception: continue
        if now - t > days * 86400 or f.get("removed") == "true": continue
        d = f.get("description", "")
        m = re.search(r'h-card"><a [^>]*>@<span>([^<]+)</span>', d)
        who = m.group(1) if m else ""
        d = re.sub(r'<span class="h-card">.*?</span></a></span>', " ", d)
        d = re.sub(r"RT:\s*https?://\S+?(?=<|\s|$)", " ", d)
        d = re.sub(r"<p>(?:Reposted|Quoted) .*?</p>", " ", d)
        d = re.sub(r"<a [^>]*>.*?</a>", " ", d)
        x = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", d))).strip()
        x = re.sub(r"^RT\s+", "", x)
        if len(x) < 12: continue
        typ = f.get("postType", "original")
        out.append({"t": t, "x": x[:700], "typ": typ, "who": who if typ == "repost" else "", "link": f.get("originalUrl") or f.get("link", "")})
    return out

# Chefs und die Werte, in deren Nachrichten sie meist vorkommen
CEOS = {"Musk": ["TSLA", "SPCX"], "Altman": ["MSFT"], "Huang": ["NVDA"], "Pichai": ["GOOGL"], "Amodei": ["ANT"], "Zuckerberg": ["META"],
        "Nadella": ["MSFT"], "Ternus": ["AAPL"], "Tim Cook": ["AAPL"], "Jassy": ["AMZN"], "Bezos": ["AMZN"], "Lisa Su": ["AMD"], "Karp": ["PLTR"],
        "Saylor": ["MSTR"], "Brian Armstrong": ["COIN"], "Dimon": ["JPM"], "Larry Ellison": ["ORCL"], "Hock Tan": ["AVGO"], "Benioff": ["CRM"],
        "Lip-Bu Tan": ["INTC"], "Tenev": ["HOOD"]}
CEORE = re.compile(r"(?<![A-Za-z])(" + "|".join(re.escape(k) for k in sorted(CEOS, key=len, reverse=True)) + r")(?![A-Za-z])")
def ceo_news(days=7):
    syms = sorted({s for v in CEOS.values() for s in v})
    f = time.strftime("%Y-%m-%d", time.gmtime(time.time() - days * 86400)); t = time.strftime("%Y-%m-%d", time.gmtime())
    seen = set(); out = []
    for s in syms:
        j = fh("company-news", symbol=s, **{"from": f, "to": t})
        if not isinstance(j, list): continue
        for n in j:
            h = (n.get("headline") or "").strip(); m = CEORE.search(h)
            if not m or not (n.get("url") or "").startswith("https://"): continue
            k = re.sub(r"\W+", " ", h.lower())[:90]
            if k in seen: continue
            seen.add(k)
            out.append({"t": n.get("datetime", 0), "who": m.group(1), "s": s, "title": h[:220], "src": n.get("source", "?"), "link": n["url"], "sum": (n.get("summary") or "")[:300]})
    out.sort(key=lambda x: -x["t"])
    per = {}; keep = []
    for x in out:
        if per.get(x["who"], 0) < 15: keep.append(x); per[x["who"]] = per.get(x["who"], 0) + 1
    return keep

def general_news():
    j = fh("news", category="general")
    if not isinstance(j, list): return None
    return [{"t": n.get("datetime", 0), "title": (n.get("headline") or "")[:220], "src": n.get("source", "?"), "link": n.get("url", ""), "sum": (n.get("summary") or "")[:300]}
            for n in j if n.get("headline") and (n.get("url") or "").startswith("https://")]

def talk_data():
    tr = truth(); ceo = ceo_news(); gen = general_news()
    if tr is None and not ceo and gen is None: return None
    return {"t": int(time.time()), "truth": tr, "ceo": ceo, "gen": gen}

# ---------- Quartalszahlen ----------
def _cal(f, t, out):
    j = fh("calendar/earnings", **{"from": f.isoformat(), "to": t.isoformat()})
    rows = (j or {}).get("earningsCalendar") or []
    if len(rows) >= 1500 and f < t:  # Finnhub liefert höchstens 1500 Zeilen: Zeitraum teilen
        mid = f + (t - f) // 2
        _cal(f, mid, out); _cal(mid + datetime.timedelta(1), t, out); return
    out.extend(rows)

def earnings(stocks, back=35, ahead=75):
    today = datetime.date.today(); rows = []
    d, end = today - datetime.timedelta(back), today + datetime.timedelta(ahead)
    while d <= end and not _fh["off"]:
        e = min(d + datetime.timedelta(6), end); _cal(d, e, rows); d = e + datetime.timedelta(1)
    if not rows: return None
    cal = {}
    for r in rows:
        s = r.get("symbol")
        if s in stocks and r.get("date"):
            cal[(s, r["date"])] = {"s": s, "d": r["date"], "h": r.get("hour") or "", "q": r.get("quarter"), "y": r.get("year"),
                                   "eps": sig(r.get("epsEstimate"), 4), "epsA": sig(r.get("epsActual"), 4),
                                   "rev": r.get("revenueEstimate"), "revA": r.get("revenueActual")}
    cal = sorted(cal.values(), key=lambda r: (r["d"], r["s"]))
    hist = {}
    # DE-Werte fehlen im freien Kalender; ihre letzten Zahlen gibt es trotzdem (Abfrage mit dem Kürzel ohne .DE)
    for s in sorted({r["s"] for r in cal} | {x for x in stocks if x.endswith(".DE")}):
        j = fh("stock/earnings", symbol=s.split(".")[0])
        if not isinstance(j, list): continue
        rs = [x for x in j if x.get("symbol") == s][:4]
        if rs: hist[s] = [{"p": x.get("period"), "q": x.get("quarter"), "y": x.get("year"), "e": sig(x.get("estimate"), 4), "a": sig(x.get("actual"), 4),
                           "sp": round(x["surprisePercent"], 1) if x.get("surprisePercent") is not None else None} for x in rs]
    return {"t": int(time.time()), "cal": cal, "hist": hist}

def side_data(stocks):
    r = {"talk": None, "earn": None}
    try: r["talk"] = talk_data()
    except Exception as e: print("talk", e, file=sys.stderr)
    try: r["earn"] = earnings(stocks)
    except Exception as e: print("earn", e, file=sys.stderr)
    return r

def main():
    out_dir = sys.argv[1]; os.makedirs(out_dir, exist_ok=True)
    reddit_file = sys.argv[2] if len(sys.argv) > 2 else None
    fc_file = sys.argv[3] if len(sys.argv) > 3 else None
    watch_file = sys.argv[4] if len(sys.argv) > 4 else None
    assets = [{"s": s, "n": n, "k": "Krypto", "cur": "USD"} for s, n in CRYPTO] + [{"s": s, "n": n, "k": "US-Aktie"} for s, n in US] + \
             [{"s": s, "n": n, "k": "DE-Aktie"} for s, n in DE] + [{"s": s, "n": n, "k": "ETF"} for s, n in ETF]
    have = {a["s"] for a in assets}
    if watch_file and os.path.exists(watch_file):
        for w in (json.load(open(watch_file)).get("syms") or [])[:40]:
            s, k = str(w.get("s", "")).upper().strip(), w.get("k")
            if not re.fullmatch(r"[A-Z0-9^][A-Z0-9.\-=^]{0,14}", s) or s in have or k not in ("Krypto", "US-Aktie", "DE-Aktie", "ETF"): continue
            have.add(s); assets.append({"s": s, "n": str(w.get("n") or s)[:60], "k": k, "cur": "USD", "watch": True})
    side = ThreadPoolExecutor(1).submit(side_data, {a["s"] for a in assets if a["k"] in ("US-Aktie", "DE-Aktie")})
    def load(a):
        if a["k"] == "Krypto":
            d = binance(a["s"], "1d", 1830); a["h"] = binance(a["s"], "1h", 1440); keep = 730
        else:
            d, m = yahoo(a["s"], "5y", "1d"); a["h"], _ = yahoo(a["s"], "60d", "1h"); keep = 504
            a["cur"] = m.get("currency", "USD"); a["ex"] = m.get("fullExchangeName", "")
            if a.get("watch") and (m.get("shortName") or m.get("longName")): a["n"] = m.get("shortName") or m.get("longName")
        a["w"] = [[r[0], sig(r[1], 5), sig(r[2], 5), sig(r[3], 5), sig(r[4], 5), sig(r[5], 3)] for r in weekly(d)]; a["d"] = d[-keep:]
        a["news"] = news(a["s"], a["n"], a["k"])
        a["fc"] = analyst(a["s"], a["n"], a["k"], a["d"][-1][4] if a["d"] else None)
        print(a["s"], len(a["d"]), len(a["h"]), len(a["news"]), file=sys.stderr)
        return a
    with ThreadPoolExecutor(6) as ex:
        assets = list(ex.map(load, assets))
    assets = [a for a in assets if len(a["d"]) >= 30 and len(a["h"]) >= 30 and a["cur"] in ("USD", "EUR")]
    fxh = fx_hourly()
    with ThreadPoolExecutor(6) as ex:
        vs = list(ex.map(lambda a: verify(a, fxh), assets))
    for a, v in zip(assets, vs): a["ver"] = v
    fx, _ = yahoo("EURUSD=X", "2y", "1d")
    rd = None
    try: rd = reddit_live(assets)
    except Exception as e: print("reddit", e, file=sys.stderr)
    if not rd and reddit_file and os.path.exists(reddit_file):
        rd = json.load(open(reddit_file))
    gen = int(time.time())
    cons = json.load(open(fc_file)) if fc_file and os.path.exists(fc_file) else None
    sd = side.result()
    daily = {"generated": gen, "eurusd": [[r[0], r[4]] for r in fx], "reddit": rd, "cons": cons, "talk": sd["talk"], "earn": sd["earn"],
             "assets": [dict({k: a[k] for k in ("s", "n", "k", "cur", "d", "w", "news", "ver", "fc")}, **({"watch": True} if a.get("watch") else {})) for a in assets]}
    hourly = {"generated": gen, "assets": [{"s": a["s"], "h": a["h"]} for a in assets]}
    json.dump(daily, open(os.path.join(out_dir, "d.json"), "w"), separators=(",", ":"), ensure_ascii=False)
    json.dump(hourly, open(os.path.join(out_dir, "h.json"), "w"), separators=(",", ":"))
    uni = universe(have)
    json.dump({"generated": gen, "assets": uni}, open(os.path.join(out_dir, "u.json"), "w"), separators=(",", ":"), ensure_ascii=False)
    print("ok", len(assets), "assets", len(uni), "universe", file=sys.stderr)

if __name__ == "__main__":
    main()
