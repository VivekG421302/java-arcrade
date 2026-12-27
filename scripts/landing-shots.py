"""Retakes the landing page screenshots. Needs Python with playwright and Pillow.
Run `npm run build && npx vite preview --port 4173`, then `python3 scripts/landing-shots.py`."""
from playwright.sync_api import sync_playwright
from PIL import Image
import json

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


# Carousel frames: the real screen of each course at twice the size, before (a) and after (b) one click.
# Where the camera looks and clicks is measured from the live page, so it cannot drift from the picture.
# TEXT(el): the box around the visible text inside an element, not the whole (mostly empty) panel.
TEXT = """(root) => { const b=[1e9,1e9,0,0], w=document.createTreeWalker(root, NodeFilter.SHOW_TEXT), r=document.createRange()
  for (let n; (n=w.nextNode());) { if (!n.textContent.trim()) continue; r.selectNodeContents(n); for (const q of r.getClientRects()) {
    if (q.width<2 || q.bottom>innerHeight || q.right>innerWidth || q.left<0 || q.top<0) continue
    b[0]=Math.min(b[0],q.left); b[1]=Math.min(b[1],q.top); b[2]=Math.max(b[2],q.right); b[3]=Math.max(b[3],q.bottom) } }
  return [b[0], b[1], b[2]-b[0], b[3]-b[1]].map(Math.round) }"""

def editor(pg): return pg.locator('#ide-editor').locator('xpath=..').evaluate(TEXT)
def output(pg): return pg.get_by_text('Terminal', exact=True).first.locator('xpath=../..').evaluate(TEXT)
def lessons(pg): return pg.get_by_text('Module 1:').first.locator('xpath=ancestor::ul[1] | ancestor::ol[1]').first.evaluate(TEXT)
def box(loc): b = loc.bounding_box(); return [round(b[k]) for k in ('x', 'y', 'width', 'height')]
def button(name): return lambda pg: pg.get_by_role('button', name=name, exact=True).first
run = lambda pg: pg.locator('#ide-run')
filez = lambda pg: pg.locator('button:visible', has_text='FileZilla').first
tree = lambda pg: box(pg.locator('svg:has(circle)').filter(visible=True).last)
area = lambda x, y, w, h: (lambda pg: [x, y, w, h])

# key, path, course, code panel, first look, button to click, second look
HERO = [('java', '/course/java', 'java', True, editor, None, lessons), ('rust', '/course/rust', 'rust', True, editor, None, lessons),
        ('python', '/course/python', 'python', True, editor, run, output), ('postgres', '/course/postgres', 'postgres', True, editor, run, output),
        ('gha', '/course/gha', 'gha', True, tree, button('New branch'), tree),
        ('mulesoft', '/lab', 'mulesoft', False, area(280, 40, 440, 300), button('Deploy'), area(0, 0, 520, 240)),
        ('devops', '/devops/stage/1', 'java', False, area(660, 0, 620, 380), filez, area(660, 0, 620, 620))]

marks = {}
with sync_playwright() as p:
    br = p.chromium.launch()
    for theme in ('light', 'dark'):
        for key, path, course, ide, first, click, second in HERO:
            c = br.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=2, service_workers='block')
            c.add_init_script(f"localStorage.setItem('theme','{theme}');localStorage.setItem('ui:course','\"{course}\"');localStorage.setItem('ide:open','{str(ide).lower()}')")
            pg = c.new_page(); pg.goto('http://localhost:4173' + path); pg.wait_for_timeout(3000)
            def snap(frame):
                pg.mouse.move(0, 799); pg.evaluate('document.activeElement && document.activeElement.blur()'); pg.wait_for_timeout(500)
                pg.screenshot(path='/tmp/shot.png')
                Image.open('/tmp/shot.png').convert('RGB').save(f'public/landing/hero-{key}-{frame}-{theme}.webp', quality=82)
            snap('a')
            m = {'look': first(pg), 'click': None}
            if click:
                x, y, w, h = box(click(pg)); m['click'] = [x + w // 2, y + h // 2]
                click(pg).click(); pg.wait_for_timeout(9000 if click is run else 2500); snap('b')
            m['then'] = second(pg)
            marks[key] = m
            c.close()
    br.close()
json.dump(marks, open('src/pages/demoShots.json', 'w'), indent=1)
print(json.dumps(marks))
