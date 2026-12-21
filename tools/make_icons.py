"""Renders icons/logo.svg to every PNG icon of the web app and, given a path, the iOS app icon.

Usage: python3 tools/make_icons.py [path/to/ios-icon-1024.png]
Needs Google Chrome (for the SVG filters) and macOS `sips`.
"""
import pathlib, re, subprocess, sys, tempfile

CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
ICONS = pathlib.Path(__file__).resolve().parent.parent / 'icons'
logo = (ICONS / 'logo.svg').read_text()

# The logo has rounded corners. iOS and Android cut the corners themselves and need a full square.
square = '<rect width="256" height="256" fill="url(#paint0_linear_1_2)"/>'
opening = re.search(r'<g clip-path="[^"]*">', logo).group(0)
full = logo.replace(opening, opening + square, 1)
# Android may cut a circle, so the maskable icon also drops the lit edge of the rounded shape.
edge = re.compile(r'<g filter="url\(#filter0_ii_1_2\)">.*?</g>', re.S)
assert edge.search(logo)
maskable = edge.sub('', full, count=1)


def render(svg, targets, tmp):
    page, shot = tmp / 'icon.html', tmp / 'icon.png'
    svg = svg.replace('width="256" height="256"', 'width="1024" height="1024"', 1)
    page.write_text(f'<!doctype html><style>*{{margin:0}}svg{{display:block}}</style>{svg}')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
                    f'--user-data-dir={tmp}/profile', '--default-background-color=00000000', '--window-size=1024,1024',
                    f'--screenshot={shot}', page.as_uri()], check=True, capture_output=True, timeout=60)
    for path, size in targets:
        subprocess.run(['sips', '-z', str(size), str(size), str(shot), '--out', str(path)], check=True, capture_output=True)


with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
    tmp = pathlib.Path(d)
    render(logo, [(ICONS / 'icon-192.png', 192), (ICONS / 'icon-512.png', 512)], tmp)
    render(maskable, [(ICONS / 'maskable-512.png', 512)], tmp)
    render(full, [(ICONS / 'apple-touch-icon.png', 180)] + [(p, 1024) for p in sys.argv[1:2]], tmp)
