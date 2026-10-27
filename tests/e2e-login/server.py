# Servidor estático que replica o rewrite /login -> /login.html do vercel.json
import http.server, socketserver, json, os, sys
ROOT=sys.argv[1]; PORT=int(sys.argv[2])
rew={r['source']:r['destination'] for r in json.load(open(os.path.join(ROOT,'vercel.json')))['rewrites']}
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory=ROOT,**k)
    def translate_path(s,path):
        p=path.split('?')[0].split('#')[0]
        if p in rew: path=rew[p]
        return super().translate_path(path)
    def log_message(s,*a): pass
socketserver.TCPServer.allow_reuse_address=True
socketserver.TCPServer(('127.0.0.1',PORT),H).serve_forever()
