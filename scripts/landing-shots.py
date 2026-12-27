"""Retakes the landing page screenshots. Needs Python with playwright and Pillow.
Run `npm run build && npx vite preview --port 4173`, then `python3 scripts/landing-shots.py`."""
from playwright.sync_api import sync_playwright
from PIL import Image

# name, path, active course, code panel open
SHOTS = [('postgres', '/course/postgres', 'postgres', True), ('gha', '/course/gha', 'gha', True),
         ('devops', '/devops/stage/1', 'java', False), ('mule', '/lab', 'mulesoft', False)]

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


# Carousel frames: the real screen of each course, before (a) and after (b) doing something in it.
def run_ide(pg):
    pg.locator('#ide-run').click(); pg.wait_for_timeout(9000); pg.evaluate('document.activeElement.blur()'); pg.mouse.move(0, 799)

def branch(pg):
    for name in ('New branch', '+ Commit', '+ Commit'):
        pg.get_by_role('button', name=name, exact=True).click(); pg.wait_for_timeout(400)
    pg.mouse.move(0, 799)

def deploy(pg):
    pg.get_by_role('button', name='Deploy').click(); pg.wait_for_timeout(2500)

def filezilla(pg):
    pg.locator('button:visible', has_text='FileZilla').first.click(); pg.wait_for_timeout(1200)

HERO = [('java', '/course/java', 'java', True, None), ('rust', '/course/rust', 'rust', True, None),
        ('python', '/course/python', 'python', True, run_ide), ('postgres', '/course/postgres', 'postgres', True, run_ide),
        ('gha', '/course/gha', 'gha', True, branch), ('mulesoft', '/lab', 'mulesoft', False, deploy),
        ('devops', '/devops/stage/1', 'java', False, filezilla)]

with sync_playwright() as p:
    br = p.chromium.launch()
    for theme in ('dark', 'light'):
        for key, path, course, ide, act in HERO:
            c = br.new_context(viewport={'width': 1280, 'height': 800}, service_workers='block')
            c.add_init_script(f"localStorage.setItem('theme','{theme}');localStorage.setItem('ui:course','\"{course}\"');localStorage.setItem('ide:open','{str(ide).lower()}')")
            pg = c.new_page(); pg.goto('http://localhost:4173' + path); pg.wait_for_timeout(3000)
            for frame in ('a', 'b'):
                if frame == 'b':
                    if not act: break
                    act(pg); pg.wait_for_timeout(1500)
                pg.screenshot(path='/tmp/shot.png')
                Image.open('/tmp/shot.png').convert('RGB').save(f'public/landing/hero-{key}-{frame}-{theme}.webp', quality=74)
            c.close()
    br.close()
