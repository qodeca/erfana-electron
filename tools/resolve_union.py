#!/usr/bin/env python3
"""Union-resolve conflicts in a docs file: keep the PR's text, then the target's."""
import re, sys
p = sys.argv[1]
s = open(p).read()
pat = re.compile(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n', re.S)
s2, n = pat.subn(lambda m: m.group(2).rstrip('\n') + '\n\n' + m.group(1), s)
assert '<<<<<<<' not in s2
open(p, 'w').write(s2)
print('resolved', n, 'conflicts (union)')
