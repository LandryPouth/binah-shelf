"""Binah Shelf — the mark. Three books: the left one leans left, two stand; one field of blue
waves rises from the leaning book's foot across all three; the red dot floats apart, top right."""
BLUES = ['#0B2545', '#123A66', '#1A4F86', '#2563A6', '#3A7DC0', '#5E9AD3', '#8DBAE3', '#C4DCF1']  # outer → inner
RADII = [104, 90, 76, 62, 49, 37, 25, 13]
RED = '#D93A26'
INK = '#11151B'
BOOKS = ('<rect x="25" y="26" width="16" height="60" rx="3" transform="rotate(-12 25 86)"/>'
         '<rect x="44" y="22" width="16" height="64" rx="3"/>'
         '<rect x="65" y="34" width="16" height="52" rx="3"/>')
DOT = dict(cx=82, cy=20, r=7)
SHIFT = "translate(-0.5 0.5)"

def mark(uid, size=None, mono=False, label=None, dot=True):
    sz = f' width="{size}" height="{size}"' if size else ''
    aria = f' role="img" aria-label="{label}"' if label else ' aria-hidden="true"'
    if mono:
        body = f'<g fill="currentColor">{BOOKS}</g>'
        dc = 'currentColor'
    else:
        rings = ''.join(f'<circle cx="25" cy="86" r="{r}" fill="{c}"/>' for r, c in zip(RADII, BLUES))
        body = f'<defs><clipPath id="{uid}">{BOOKS}</clipPath></defs><g clip-path="url(#{uid})">{rings}</g>'
        dc = RED
    d = f'<circle cx="{DOT["cx"]}" cy="{DOT["cy"]}" r="{DOT["r"]}" fill="{dc}"/>' if dot else ''
    return f'<svg viewBox="0 0 100 100"{sz}{aria}><g transform="{SHIFT}">{body}{d}</g></svg>'

def standalone(uid, **kw):
    return mark(uid, **kw).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ', 1)

def flat(uid, size=None, label=None):
    """Favicon (≤ 24 px): the waves become one solid blue per book, light to dark."""
    sz = f' width="{size}" height="{size}"' if size else ''
    aria = f' role="img" aria-label="{label}"' if label else ' aria-hidden="true"'
    b = BOOKS.split('/>')[:3]
    cols = ['#5E9AD3', '#2563A6', '#123A66']
    body = ''.join(x.replace('<rect ', f'<rect fill="{c}" ') + '/>' for x, c in zip(b, cols))
    return f'<svg viewBox="0 0 100 100"{sz}{aria}><g transform="{SHIFT}">{body}<circle cx="{DOT["cx"]}" cy="{DOT["cy"]}" r="{DOT["r"] + 1}" fill="{RED}"/></g></svg>'
