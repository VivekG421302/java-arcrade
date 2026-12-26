"""Retakes the landing page screenshots. Needs Python with playwright and Pillow.
Run `npm run build && npx vite preview --port 4173`, then `python3 scripts/landing-shots.py`."""
from playwright.sync_api import sync_playwright
from PIL import Image

# name, path, active course, code panel open
SHOTS = [(c, f'/course/{c}', c, True) for c in ('java', 'rust', 'postgres', 'mulesoft', 'python', 'gha')]
SHOTS += [('devops', '/devops/stage/1', 'java', False), ('mule', '/lab', 'mulesoft', False)]

with sync_playwright() as p:
    br = p.chromium.launch()
    for theme in ('dark', 'light'):
        for name, path, course, ide in SHOTS:
            c = br.new_context(viewport={'width': 1280, 'height': 800}, service_workers='block')
            c.add_init_script(f"localStorage.setItem('theme','{theme}');localStorage.setItem('ui:course','\"{course}\"');localStorage.setItem('ide:open','{str(ide).lower()}')")
            pg = c.new_page()
            pg.goto('http://localhost:4173' + path)
            pg.wait_for_timeout(2500)
            if name == 'postgres':   # SQL runs in the browser, so show a result
                pg.locator('#ide-run').click()
                pg.wait_for_timeout(9000)
                pg.evaluate('document.activeElement.blur()')
                pg.mouse.move(0, 799)
                pg.wait_for_timeout(500)
            pg.screenshot(path='/tmp/shot.png')
            c.close()
            Image.open('/tmp/shot.png').convert('RGB').save(f'public/landing/{name}-{theme}.webp', quality=78)
    br.close()
