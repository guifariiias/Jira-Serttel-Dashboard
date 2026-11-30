# Servidor estático que emula "cleanUrls": true do vercel.json:
#   /login -> serve login.html ; /login.html -> 308 para /login ; /index.html e /index -> 308 para /
import http.server, socketserver, os, sys
ROOT=sys.argv[1]; PORT=int(sys.argv[2])
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory=ROOT,**k)
    def _split(s):
        p,_,q=s.path.partition('?'); return p,('?'+q if q else '')
    def do_GET(s):
        p,q=s._split()
        if p.endswith('.html'):
            clean='/' if p in ('/index.html',) else p[:-5]
            s.send_response(308); s.send_header('Location',clean+q); s.end_headers(); return
        if p=='/index':
            s.send_response(308); s.send_header('Location','/'+q); s.end_headers(); return
        if p=='/': s.path='/index.html'+q
        elif '.' not in os.path.basename(p) and os.path.isfile(os.path.join(ROOT,p.lstrip('/')+'.html')): s.path=p+'.html'+q
        return super().do_GET()
    def log_message(s,*a): pass
socketserver.TCPServer.allow_reuse_address=True
socketserver.TCPServer(('127.0.0.1',PORT),H).serve_forever()
