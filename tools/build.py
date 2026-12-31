#!/usr/bin/env python3
"""Build a completely self-contained RRA.html from the repository sources."""
from pathlib import Path
import argparse
import base64
import re

ROOT = Path(__file__).resolve().parent.parent


def build(output, canvas_only=False):
    html = (ROOT / 'index.html').read_text(encoding='utf-8')

    def css(match):
        path = ROOT / match.group(1)
        return '<style>\n' + path.read_text(encoding='utf-8') + '\n</style>'

    def js(match):
        if canvas_only and match.group(1).startswith('vendor/'):
            return ''
        path = ROOT / match.group(1)
        text = path.read_text(encoding='utf-8').replace('</script', '<\\/script')
        return '<script>\n' + text + '\n</script>'

    html = re.sub(r'<link\b[^>]*href="([^"]+\.css)"[^>]*>', css, html)
    html = re.sub(r'<script\b[^>]*src="([^"]+\.js)"[^>]*></script>', js, html)
    audio_dir = ROOT / 'audio'
    if audio_dir.exists():
        mime = {'.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4'}
        for path in sorted(audio_dir.iterdir()):
            if path.suffix.lower() in mime:
                data = base64.b64encode(path.read_bytes()).decode('ascii')
                html = html.replace(f'audio/{path.name}', f"data:{mime[path.suffix.lower()]};base64,{data}")
    for path in (ROOT / 'assets').glob('*.svg'):
        data = base64.b64encode(path.read_bytes()).decode('ascii')
        html = html.replace(f'assets/{path.name}', f'data:image/svg+xml;base64,{data}')
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(html, encoding='utf-8')
    print(f'{output}: {output.stat().st_size:,} bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', nargs='?', default=str(ROOT / 'RRA.html'))
    parser.add_argument('--canvas', action='store_true', help='omit Three.js and build a shader-free Canvas 2D standalone')
    args = parser.parse_args()
    build(args.output, args.canvas)
