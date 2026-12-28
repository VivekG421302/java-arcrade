"""Records the start page demos: the real app, driven like a learner would use it.
Needs Python with playwright and imageio-ffmpeg. Run `npm run build && npx vite preview --port 4173`, then
`python3 scripts/record-demos.py [course ...]`."""
import os, subprocess, sys, tempfile, time, urllib.request
import imageio_ffmpeg
from playwright.sync_api import sync_playwright

FF = imageio_ffmpeg.get_ffmpeg_exe()
# A pointer for the recording: headless browsers do not draw one.
POINTER = """addEventListener('DOMContentLoaded', () => {
  const arrow = document.createElement('div')
  arrow.innerHTML = '<svg width="19" height="27" viewBox="-1 -1 16 23"><path d="M0 0v17.5l4.2-3.9 2.9 6.8 3.1-1.3-2.9-6.6H13z" fill="#0b0d12" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/></svg>'
  arrow.style.cssText = 'position:fixed;left:-60px;top:0;z-index:2147483647;pointer-events:none;margin:-1px 0 0 -1px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.45))'
  document.body.appendChild(arrow)
  addEventListener('mousemove', e => { arrow.style.left = e.clientX + 'px'; arrow.style.top = e.clientY + 'px' }, true)
  addEventListener('mousedown', e => {
    const ring = document.createElement('div')
    ring.style.cssText = `position:fixed;left:${e.clientX - 18}px;top:${e.clientY - 18}px;width:36px;height:36px;border-radius:50%;border:1.5px solid rgba(255,255,255,.85);z-index:2147483646;pointer-events:none`
    document.body.appendChild(ring)
    ring.animate([{ transform: 'scale(.2)', opacity: 1 }, { transform: 'scale(1.2)', opacity: 0 }], { duration: 600, easing: 'ease-out' }).onfinish = () => ring.remove()
  }, true)
})"""

AT = [0.0, 0.0]   # where the pointer is

def glide(pg, x, y):
    """Move like a hand does: ease in, ease out, on a slight arc."""
    x0, y0 = AT; dist = ((x - x0) ** 2 + (y - y0) ** 2) ** 0.5
    n = max(12, min(42, int(dist / 18)))
    for i in range(1, n + 1):
        t = i / n; e = t * t * t * (t * (6 * t - 15) + 10); arc = 4 * e * (1 - e) * min(36, dist * 0.06)
        pg.mouse.move(x0 + (x - x0) * e, y0 + (y - y0) * e - arc); pg.wait_for_timeout(12)
    AT[:] = [x, y]

def click(pg, target, wait=900):
    el = target.first; el.scroll_into_view_if_needed(); b = el.bounding_box()
    glide(pg, b['x'] + b['width'] / 2, b['y'] + b['height'] / 2); pg.wait_for_timeout(250)
    pg.mouse.down(); pg.wait_for_timeout(110); pg.mouse.up(); pg.wait_for_timeout(wait)

def button(pg, name, wait=900):
    click(pg, pg.get_by_role('button', name=name, exact=True), wait)

def code(pg, text, result_wait):
    """Replace the editor's contents by typing, then press Run."""
    click(pg, pg.locator('.cm-content, textarea:visible'), 200)
    pg.keyboard.press('Control+A'); pg.keyboard.press('Delete')
    pg.keyboard.type(text, delay=45); pg.wait_for_timeout(700)
    click(pg, pg.locator('#ide-run'), result_wait)

def python(pg):
    code(pg, 'for day in ["Mon", "Tue", "Wed"]:\nprint("Practice on", day)', 9000)

def postgres(pg):
    code(pg, "CREATE TABLE city (name text, people int);\nINSERT INTO city VALUES ('Pune', 3), ('Thane', 2);\nSELECT * FROM city ORDER BY people;", 9000)

def compiler_up():
    try:
        urllib.request.urlopen('https://ce.judge0.com/about', timeout=8); return True
    except Exception:
        return False

def compiled(pg, text):
    """Java and Rust compile online. Without the service, show writing and browsing rather than an error."""
    if compiler_up():
        return code(pg, text, 9000)
    click(pg, pg.locator('.cm-content, textarea:visible'), 200)
    pg.keyboard.press('Control+A'); pg.keyboard.press('Delete')
    pg.keyboard.type(text, delay=45); pg.wait_for_timeout(1200)
    button(pg, 'Next problem', 2000); button(pg, 'Next problem', 2500)

def java(pg):
    compiled(pg, 'public class Main {\npublic static void main(String[] args) {\nSystem.out.println("Built by me");')

def rust(pg):
    compiled(pg, 'fn main() {\nlet lang = "Rust";\nprintln!("Hello, {lang}!");')

def gha(pg):
    button(pg, 'New branch', 1300); button(pg, '+ Commit', 1300); button(pg, '+ Commit', 1500)
    cmd = pg.get_by_label('Type a git command')
    for line in ('git switch main', 'git merge --no-ff apollo'):
        click(pg, cmd, 100); pg.keyboard.type(line, delay=55); pg.keyboard.press('Enter'); pg.wait_for_timeout(500)
    pg.get_by_label('Commit Merge').last.scroll_into_view_if_needed() if pg.get_by_label('Commit Merge').count() else pg.locator('section[aria-label="Branch tree"]').scroll_into_view_if_needed()
    pg.wait_for_timeout(2500)

def tab(pg, name):
    if pg.viewport_size['width'] < 640: click(pg, pg.locator('button:visible', has_text=name), 1200)

def mulesoft(pg):
    button(pg, 'Deploy', 2500)
    tab(pg, 'Request')
    click(pg, pg.locator('button', has_text='Send to'), 2500)
    click(pg, pg.locator('button', has_text='Trace'), 3000)

def devops(pg):
    if pg.viewport_size['width'] < 640: click(pg, pg.locator('button[aria-label^="Switch to the practi"]:visible'), 1500)
    click(pg, pg.locator('input:visible').last, 200)
    pg.keyboard.type('mvn clean package', delay=75); pg.keyboard.press('Enter'); pg.wait_for_timeout(2300)
    # the live map of the server
    view = pg.locator('button[aria-label="Show View"]:visible')
    if view.count(): click(pg, view, 3200)
    click(pg, pg.locator('button:visible', has_text='FileZilla'), 1800)
    # no Quickconnect: at this lab step the server still refuses the connection
    target = pg.get_by_text('target', exact=True).locator('visible=true')
    click(pg, target, 150); target.first.dblclick(); pg.wait_for_timeout(700)
    click(pg, pg.get_by_text('shop-app-1.0.0.jar', exact=True).locator('visible=true'), 500)
    pg.wait_for_timeout(1800)

DEMOS = {'java': ('/course/java', 'java', True, java), 'rust': ('/course/rust', 'rust', True, rust),
         'python': ('/course/python', 'python', True, python), 'postgres': ('/course/postgres', 'postgres', True, postgres),
         'gha': ('/course/gha', 'gha', True, gha), 'mulesoft': ('/lab', 'mulesoft', False, mulesoft),
         'devops': ('/devops/stage/1', 'java', False, devops)}

PHONE = '--phone' in sys.argv
if PHONE: del sys.argv[sys.argv.index('--phone')]

with sync_playwright() as p:
    br = p.chromium.launch()
    for key in sys.argv[1:] or DEMOS:
        path, course, ide, act = DEMOS[key]
        tmp = tempfile.mkdtemp()
        size = {'width': 540, 'height': 676} if PHONE else {'width': 1280, 'height': 720}
        out = f'public/landing/demo-{key}' + ('-phone' if PHONE else '')
        c = br.new_context(viewport=size, record_video_dir=tmp, record_video_size=size, color_scheme='dark', service_workers='block')
        c.add_init_script(f"localStorage.setItem('theme','dark');localStorage.setItem('ui:course','\"{course}\"');localStorage.setItem('ide:open','{str(ide).lower()}');localStorage.setItem('ide:hidden','{str(ide and PHONE).lower()}')")
        c.add_init_script(POINTER)
        t0 = time.time(); pg = c.new_page(); pg.goto('http://localhost:4173' + path); pg.wait_for_timeout(3000)
        pg.mouse.move(size['width'] * 0.6, size['height'] * 0.6); AT[:] = [size['width'] * 0.6, size['height'] * 0.6]; pg.wait_for_timeout(100)   # the pointer is there from the first frame
        skip = time.time() - t0 - 0.4
        try:
            act(pg)
            glide(pg, size['width'] * 0.6, size['height'] * 0.6); pg.wait_for_timeout(500)   # ends where the next clip starts
        except Exception as e:
            print(key, 'FAILED', str(e).split('\n')[0])
        pg.screenshot(path=f'/tmp/end-{key}{"-phone" if PHONE else ""}.png')
        video = pg.video.path(); c.close()
        for ext, args in (('mp4', ['-c:v', 'libx264', '-crf', '30', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']), ('webm', ['-c:v', 'libvpx-vp9', '-crf', '42', '-b:v', '0', '-deadline', 'good', '-cpu-used', '5', '-row-mt', '1'])):
            subprocess.run([FF, '-y', '-loglevel', 'error', '-ss', f'{skip:.2f}', '-i', video, '-an', '-r', '24', *args, f'{out}.{ext}'], check=True)
        subprocess.run([FF, '-y', '-loglevel', 'error', '-i', f'{out}.mp4', '-frames:v', '1', f'{out}.webp'], check=True)
        print(key, os.path.getsize(f'{out}.mp4') // 1024, 'KB')
    br.close()
