#!/usr/bin/env python3
"""Baut die Trading-Desk-APK ohne Android-SDK-Download.

Werkzeuge (alle von Maven Central, im Ordner TOOLS):
  android-all-14-robolectric-10818077.jar  (Android-Framework zum Kompilieren)
  dalvik-dx-16.0.1.jar                     (Java-Bytecode -> classes.dex)
  apksig-2.3.0.jar                         (APK-Signatur v1 + v2)
Manifest (binäres XML) und resources.arsc schreibt dieses Skript selbst.

Aufruf:
  KS_PASS=... python3 build.py --tools DIR --www DIR --keystore key.p12 --data-base https://.../data/ \
      [--live-base https://.../live/] --version-code 1 --version-name 1.0 --out TradingDesk.apk
--live-base (Live-Signale für die Benachrichtigungen) wird aus --data-base abgeleitet, wenn es auf /data/ endet.
"""
import argparse, os, shutil, struct, subprocess, sys, tempfile, zipfile

PKG = 'app.tradingdesk'
ANDROID_NS = 'http://schemas.android.com/apk/res/android'
# Framework-IDs (aus android.R$attr / android.R$style, API 34)
ATTR = {'theme': 0x01010000, 'label': 0x01010001, 'icon': 0x01010002, 'name': 0x01010003, 'permission': 0x01010006, 'exported': 0x01010010,
        'launchMode': 0x0101001d, 'configChanges': 0x0101001f, 'background': 0x010100d4, 'foreground': 0x01010109,
        'drawable': 0x01010199, 'minSdkVersion': 0x0101020c, 'versionCode': 0x0101021b, 'versionName': 0x0101021c,
        'windowSoftInputMode': 0x0101022b, 'targetSdkVersion': 0x01010270, 'allowBackup': 0x01010280,
        'hardwareAccelerated': 0x010102d3, 'supportsRtl': 0x010103af, 'usesCleartextTraffic': 0x010104ec,
        'roundIcon': 0x0101052c}
THEME_LIGHT_NOACTIONBAR = 0x01030241
T_REF, T_STR, T_DEC, T_HEX, T_BOOL = 0x01, 0x03, 0x10, 0x11, 0x12
# Ressourcen-IDs der App: Typ 1 = mipmap
R_IC_LAUNCHER, R_IC_FG, R_IC_BG = 0x7f010000, 0x7f010001, 0x7f010002


def pad4(b):
    return b + b'\0' * (-len(b) % 4)


def string_pool(strings):
    offs, data = [], b''
    for s in strings:
        offs.append(len(data))
        u = s.encode('utf-16-le')
        n = len(u) // 2
        assert n < 0x8000
        data += struct.pack('<H', n) + u + b'\0\0'
    data = pad4(data)
    hdr = 28
    start = hdr + 4 * len(strings)
    body = b''.join(struct.pack('<I', o) for o in offs) + data
    return struct.pack('<HHIIIIII', 0x0001, hdr, hdr + len(body), len(strings), 0, 0, start, 0) + body


# ---------- binäres XML ----------
def axml(root):
    """root = (tag, [(name, ns?, value)], [children]); value = (typ, wert)."""
    res_names, other = [], []

    def collect(el):
        tag, attrs, kids = el
        for (name, ns, val) in attrs:
            if ns and name in ATTR:
                if name not in res_names: res_names.append(name)
            elif name not in other: other.append(name)
            if val[0] == 'str' and val[1] not in other: other.append(val[1])
        if tag not in other: other.append(tag)
        for k in kids: collect(k)
    collect(root)
    for x in ('android', ANDROID_NS):
        if x not in other: other.append(x)
    strings = res_names + [s for s in other if s not in res_names]
    idx = {s: i for i, s in enumerate(strings)}
    out = string_pool(strings)
    rmap = b''.join(struct.pack('<I', ATTR[n]) for n in res_names)
    out += struct.pack('<HHI', 0x0180, 8, 8 + len(rmap)) + rmap
    out += struct.pack('<HHIIIII', 0x0100, 16, 24, 1, 0xFFFFFFFF, idx['android'], idx[ANDROID_NS])

    def el_bytes(el):
        tag, attrs, kids = el
        enc = []
        for (name, ns, (typ, v)) in attrs:
            nsi = idx[ANDROID_NS] if ns else 0xFFFFFFFF
            if typ == 'str': raw, dt, data = idx[v], T_STR, idx[v]
            elif typ == 'ref': raw, dt, data = 0xFFFFFFFF, T_REF, v
            elif typ == 'int': raw, dt, data = 0xFFFFFFFF, T_DEC, v
            elif typ == 'hex': raw, dt, data = 0xFFFFFFFF, T_HEX, v
            elif typ == 'bool': raw, dt, data = 0xFFFFFFFF, T_BOOL, 0xFFFFFFFF if v else 0
            else: raise ValueError(typ)
            key = (0, ATTR[name]) if ns and name in ATTR else (1, name)
            enc.append((key, struct.pack('<IIIHBBI', nsi, idx[name], raw, 8, 0, dt, data)))
        enc.sort(key=lambda e: e[0])
        body = struct.pack('<IIHHHHHH', 0xFFFFFFFF, idx[tag], 20, 20, len(enc), 0, 0, 0) + b''.join(e[1] for e in enc)
        b = struct.pack('<HHIII', 0x0102, 16, 16 + len(body), 1, 0xFFFFFFFF) + body
        for k in kids: b += el_bytes(k)
        b += struct.pack('<HHIIIII', 0x0103, 16, 24, 1, 0xFFFFFFFF, 0xFFFFFFFF, idx[tag])
        return b
    out += el_bytes(root)
    out += struct.pack('<HHIIIII', 0x0101, 16, 24, 1, 0xFFFFFFFF, idx['android'], idx[ANDROID_NS])
    return struct.pack('<HHI', 0x0003, 8, 8 + len(out)) + out


def manifest(vcode, vname):
    A = lambda n, t, v: (n, True, (t, v))
    return axml(('manifest', [('package', False, ('str', PKG)), A('versionCode', 'int', vcode), A('versionName', 'str', vname)], [
        ('uses-sdk', [A('minSdkVersion', 'int', 24), A('targetSdkVersion', 'int', 34)], []),
        ('uses-permission', [A('name', 'str', 'android.permission.INTERNET')], []),
        ('uses-permission', [A('name', 'str', 'android.permission.POST_NOTIFICATIONS')], []),
        ('uses-permission', [A('name', 'str', 'android.permission.RECEIVE_BOOT_COMPLETED')], []),
        # Ab Android 14 Pflicht für Hintergrundjobs mit Netzbedingung (sonst SecurityException beim Einplanen)
        ('uses-permission', [A('name', 'str', 'android.permission.ACCESS_NETWORK_STATE')], []),
        ('application', [A('label', 'str', 'Trading Desk'), A('icon', 'ref', R_IC_LAUNCHER), A('roundIcon', 'ref', R_IC_LAUNCHER),
                         A('theme', 'ref', THEME_LIGHT_NOACTIONBAR), A('allowBackup', 'bool', False), A('hardwareAccelerated', 'bool', True),
                         A('supportsRtl', 'bool', True), A('usesCleartextTraffic', 'bool', False)], [
            ('activity', [A('name', 'str', PKG + '.MainActivity'), A('exported', 'bool', True), A('launchMode', 'int', 2),
                          # orientation|keyboardHidden|screenLayout|screenSize|smallestScreenSize (uiMode bewusst nicht: Theme-Wechsel lädt neu)
                          A('configChanges', 'hex', 0x0080 | 0x0020 | 0x0100 | 0x0400 | 0x0800), A('windowSoftInputMode', 'hex', 0x10)], [
                ('intent-filter', [], [
                    ('action', [A('name', 'str', 'android.intent.action.MAIN')], []),
                    ('category', [A('name', 'str', 'android.intent.category.LAUNCHER')], [])])]),
            # Hintergrundprüfung der Live-Signale (JobScheduler)
            ('service', [A('name', 'str', PKG + '.AlertJob'), A('exported', 'bool', False),
                         A('permission', 'str', 'android.permission.BIND_JOB_SERVICE')], [])])]))


def adaptive_icon():
    A = lambda n, t, v: (n, True, (t, v))
    return axml(('adaptive-icon', [], [('background', [A('drawable', 'ref', R_IC_BG)], []),
                                       ('foreground', [A('drawable', 'ref', R_IC_FG)], [])]))


# ---------- resources.arsc ----------
def config(density, sdk):
    c = bytearray(64)
    struct.pack_into('<I', c, 0, 64)
    struct.pack_into('<H', c, 14, density)
    struct.pack_into('<H', c, 24, sdk)
    return bytes(c)


def arsc(entries):
    """entries: {config_bytes: [(entry_index, global_string)]}; 3 Schlüssel im Typ mipmap."""
    keys = ['ic_launcher', 'ic_launcher_foreground', 'ic_launcher_background']
    gstrings = []
    for cfg, lst in entries.items():
        for _, s in lst:
            if s not in gstrings: gstrings.append(s)
    gpool = string_pool(gstrings)
    tpool, kpool = string_pool(['mipmap']), string_pool(keys)
    n = len(keys)
    spec = struct.pack('<HHIBBHI', 0x0202, 16, 16 + 4 * n, 1, 0, 0, n) + b''.join(struct.pack('<I', 0x0100 | 0x0400) for _ in keys)
    types = b''
    for cfg, lst in entries.items():
        hsize = 20 + len(cfg)
        offsets, data = [0xFFFFFFFF] * n, b''
        for ei, s in lst:
            offsets[ei] = len(data)
            data += struct.pack('<HHI', 8, 0, ei) + struct.pack('<HBBI', 8, 0, T_STR, gstrings.index(s))
        start = hsize + 4 * n
        body = b''.join(struct.pack('<I', o) for o in offsets) + data
        types += struct.pack('<HHIBBHII', 0x0201, hsize, hsize + len(body), 1, 0, 0, n, start) + cfg + body
    name = PKG.encode('utf-16-le').ljust(256, b'\0')
    phsize = 288
    pbody = tpool + kpool + spec + types
    pkg = struct.pack('<HHII', 0x0200, phsize, phsize + len(pbody), 0x7f) + name + struct.pack('<IIIII', phsize, 1, phsize + len(tpool), n, 0) + pbody
    body = gpool + pkg
    return struct.pack('<HHII', 0x0002, 12, 12 + len(body), 1) + body


# ---------- Zip mit 4-Byte-Ausrichtung ----------
def write_zip(path, files):
    """files: [(name, bytes, stored)]"""
    with zipfile.ZipFile(path, 'w') as z:
        for name, data, stored in files:
            zi = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED
            zi.create_system = 0
            if stored:
                off = z.fp.tell() + 30 + len(name.encode())
                zi.extra = b'\0' * (-off % 4)
            z.writestr(zi, data, compresslevel=9 if not stored else None)


def run(cmd, **kw):
    print('+', ' '.join(cmd[:6]), '…' if len(cmd) > 6 else '')
    subprocess.run(cmd, check=True, **kw)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--tools', required=True); ap.add_argument('--www', required=True)
    ap.add_argument('--keystore', required=True); ap.add_argument('--alias', default='tradingdesk')
    ap.add_argument('--data-base', default=''); ap.add_argument('--live-base', default=None); ap.add_argument('--version-code', type=int, default=1)
    ap.add_argument('--version-name', default='1.0'); ap.add_argument('--out', required=True)
    a = ap.parse_args()
    here = os.path.dirname(os.path.abspath(__file__))
    T = lambda f: os.path.join(a.tools, f)
    framework, dx, apksig = T('android-all-14-robolectric-10818077.jar'), T('dalvik-dx-16.0.1.jar'), T('apksig-2.3.0.jar')
    w = tempfile.mkdtemp(prefix='apk-', dir=os.environ.get('BUILD_TMP'))
    # 1. Java
    src = os.path.join(w, 'src/app/tradingdesk'); os.makedirs(src)
    live = a.live_base if a.live_base is not None else (a.data_base[:-len('/data/')] + '/live/' if a.data_base.endswith('/data/') else '')
    for name, v in (('--data-base', a.data_base), ('--live-base', live)):
        if v and not (v.startswith('https://') and v.endswith('/')):
            sys.exit(name + ' muss mit https:// beginnen und mit / enden')
    print('Daten:', a.data_base or '(nur mitgeliefert)', '· Live-Signale:', live or '(aus)')
    here_src = os.path.join(here, 'src/app/tradingdesk')
    javas = sorted(f for f in os.listdir(here_src) if f.endswith('.java'))
    marks = {'@DATA_BASE@': a.data_base, '@LIVE_BASE@': live}
    found = set()
    for f in javas:
        java = open(os.path.join(here_src, f), encoding='utf-8').read()
        for k, v in marks.items():
            if k in java: found.add(k); java = java.replace(k, v)
        open(os.path.join(src, f), 'w', encoding='utf-8').write(java)
    assert found == set(marks), 'Platzhalter fehlen: %s' % (set(marks) - found)
    cls = os.path.join(w, 'classes'); os.makedirs(cls)
    run(['javac', '--release', '8', '-encoding', 'UTF-8', '-Xlint:-options', '-cp', framework, '-d', cls] + [os.path.join(src, f) for f in javas])
    dex = os.path.join(w, 'classes.dex')
    run(['java', '-cp', dx, 'com.android.dx.command.Main', '--dex', '--min-sdk-version=24', '--output=' + dex, cls])
    # 2. Icons
    png = os.path.join(w, 'png')
    run(['node', os.path.join(here, 'icons.js'), png], cwd=w)
    # 3. Ressourcen
    files = [('AndroidManifest.xml', manifest(a.version_code, a.version_name), False),
             ('classes.dex', open(dex, 'rb').read(), False)]
    dense, anyv26 = config(640, 4), config(0xFFFE, 26)
    table = {dense: [(0, 'res/mipmap-xxxhdpi-v4/ic_launcher.png'), (1, 'res/mipmap-xxxhdpi-v4/ic_launcher_foreground.png'), (2, 'res/mipmap-xxxhdpi-v4/ic_launcher_background.png')],
             anyv26: [(0, 'res/mipmap-anydpi-v26/ic_launcher.xml')]}
    files.append(('resources.arsc', arsc(table), True))
    for k, f in (('legacy', 'ic_launcher.png'), ('fg', 'ic_launcher_foreground.png'), ('bg', 'ic_launcher_background.png')):
        files.append(('res/mipmap-xxxhdpi-v4/' + f, open(os.path.join(png, f'ic_{k}.png'), 'rb').read(), True))
    files.append(('res/mipmap-anydpi-v26/ic_launcher.xml', adaptive_icon(), False))
    for f in ('index.html', 'engine.js', 'd.json', 'h.json', 'u.json'):
        files.append(('assets/www/' + f, open(os.path.join(a.www, f), 'rb').read(), False))
    # Platzhalter für Live-Signale, bis der erste Abruf klappt
    al = os.path.join(a.www, 'alerts.json')
    files.append(('assets/www/alerts.json', open(al, 'rb').read() if os.path.exists(al) else b'{"v":1,"day":null,"alerts":[]}', False))
    unsigned = os.path.join(w, 'unsigned.apk')
    write_zip(unsigned, files)
    # 4. Signieren
    sc = os.path.join(w, 'sign'); os.makedirs(sc)
    run(['javac', '-cp', apksig, '-d', sc, os.path.join(here, 'Sign.java')])
    run(['java', '--add-exports', 'java.base/sun.security.x509=ALL-UNNAMED', '--add-exports', 'java.base/sun.security.pkcs=ALL-UNNAMED', '--add-exports', 'java.base/sun.security.util=ALL-UNNAMED', '-cp', apksig + os.pathsep + sc, 'Sign', a.keystore, a.alias, unsigned, a.out])
    shutil.rmtree(w)
    print('fertig:', a.out, os.path.getsize(a.out), 'Bytes')


if __name__ == '__main__':
    main()
