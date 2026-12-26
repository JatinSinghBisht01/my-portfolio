"""Cloud Chromium checks. Pass a base URL ending in / and an evidence directory."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import sys
base,proof=sys.argv[1:]
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    p=b.new_page()
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('response',lambda r: errors.append(r.url) if r.status>=400 else None)
    for route in ('','admin/'):
        for w in (390,1440):
            p.set_viewport_size(dict(width=w,height=844 if w==390 else 920))
            assert p.goto(base+route).status==200
            p.evaluate('document.fonts.ready')
            p.wait_for_timeout(350)
            assert p.evaluate('document.documentElement.scrollWidth')==w
            if route:
                assert 'Access closed' in p.inner_text('main') and 'Unconfigured' in p.inner_text('main')
                assert not p.locator('form,input').count()
            else:
                assert p.inner_text('figcaption')=='JATIN SINGH BISHT'
                assert p.locator('header .brand').inner_text()=='JSB.'
                assert p.evaluate('document.images[0].naturalWidth > 0')
                assert 'sparse' in p.evaluate('getComputedStyle(document.querySelector("figure"),"::before").backgroundImage')
            p.screenshot(path=str(Path(proof)/f'{"admin" if route else "home"}-{w}.png'))
            print(route or 'home',w,'OK',flush=True)
    assert not errors,errors
