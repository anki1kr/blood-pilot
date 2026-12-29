import json, os, pathlib, subprocess, tempfile, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.send_header("Content-Type","text/html"); self.end_headers()
        self.wfile.write(b"""<input aria-label='Name'><button onclick="document.title=document.querySelector('[id^=blood-agent-]')&&document.querySelector('input').value==='Ankit'?'Cursor verified':'Failed'">Check</button>""")
    def log_message(self,*args): pass
http=ThreadingHTTPServer(('127.0.0.1',0),Fixture)
Thread(target=http.serve_forever,daemon=True).start()
url='http://127.0.0.1:%d/'%http.server_port
profile=pathlib.Path(tempfile.mkdtemp(prefix="blood-task-qa-"))
chrome=subprocess.Popen([r'C:\Program Files\Google\Chrome\Application\chrome.exe','--headless=new','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+str(profile),url],stderr=subprocess.DEVNULL)
try:
    for _ in range(150):
        if (profile/'DevToolsActivePort').exists(): break
        time.sleep(.1)
    port=(profile/'DevToolsActivePort').read_text().splitlines()[0]
    def tabs():
        return {p['id']:p for p in json.load(urllib.request.urlopen('http://127.0.0.1:'+port+'/json/list')) if p['type']=='page'}
    for _ in range(100):
        if any(p['url']==url for p in tabs().values()): break
        time.sleep(.1)
    before=tabs()
    def task(steps, ok=True):
        file=profile/'plan.json'
        file.write_text(json.dumps(steps),encoding='utf-8')
        r=subprocess.run([str(pathlib.Path(__file__).with_name('blood-pilot.exe')),'task',port,str(file)],capture_output=True,text=True,timeout=120)
        assert (r.returncode==0)==ok,(r.returncode,r.stdout,r.stderr)
        return r.stdout
    out=task([dict(op='use',url=url),dict(op='snapshot'),dict(op='fill',selector='@e1',value='Ankit'),dict(op='click',selector='@e2')])
    assert 'Check' in out and tabs().keys()==before.keys() and any(p['title']=='Cursor verified' for p in tabs().values())
    out=subprocess.check_output([str(pathlib.Path(__file__).with_name('blood-pilot.exe')),'html',url],timeout=30)
    assert b'<button' in out
    task([dict(op='new',url=url+'kept')])
    task([dict(op='new',url=url),dict(op='use',url=url)],False)
    task([dict(op='use',url=url),dict(op='click',selector='@e1')],False)
    assert len(tabs())==len(before)+1 and before.keys()<=tabs().keys()
    kept=tabs()
    assert len(kept)==len(before)+1
    task([dict(op='new',url=url+str(i)) for i in range(25)])
    after=tabs()
    assert kept.keys()<=after.keys() and len(after)==len(kept)+1 and any(p['url']==url+'24' for p in after.values())
    task([dict(op='new',url=url+'scratch'),dict(op='use',url=url+'missing')],False)
    assert after.keys()==tabs().keys()
    print('PASS: extraction, existing tab, snapshot, fill, pointer at click, 1 kept, 25 opened / 24 closed, failure cleanup, original tabs preserved')
finally:
    chrome.terminate()
    http.shutdown()


