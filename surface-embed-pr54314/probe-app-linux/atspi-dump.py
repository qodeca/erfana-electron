# LINUX: dump the AT-SPI (Linux accessibility) tree of one process: "role|name|text" per line.
import sys
import gi
gi.require_version('Atspi', '2.0')
from gi.repository import Atspi
pid = int(sys.argv[1])
count = [0]
def walk(a, depth):
    if depth > 60 or count[0] > 5000:
        return
    count[0] += 1
    try:
        role = a.get_role_name()
        name = a.get_name() or ''
        txt = ''
        try:
            n = Atspi.Text.get_character_count(a)
            if n > 0:
                txt = Atspi.Text.get_text(a, 0, min(n, 80)).replace('\n', ' ')
        except Exception:
            pass
        print('%s%s|%s|%s' % ('  ' * depth, role, name, txt))
        kids = a.get_child_count()
    except Exception as e:
        print('  ' * depth + 'ERR ' + str(e)[:120])
        return
    for i in range(min(kids, 500)):
        try:
            c = a.get_child_at_index(i)
        except Exception:
            c = None
        if c is not None:
            walk(c, depth + 1)
d = Atspi.get_desktop(0)
for i in range(d.get_child_count()):
    app = d.get_child_at_index(i)
    try:
        p = app.get_process_id()
    except Exception:
        p = -1
    print('APP|%s|pid=%s' % (app.get_name(), p))
    if p == pid:
        walk(app, 1)
