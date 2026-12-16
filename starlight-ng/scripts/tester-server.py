"""Serve the real built Angular app and Flask API against an ephemeral seeded SQLite DB."""
import os,sys,tempfile,pathlib
from flask import Response,send_from_directory
root=pathlib.Path(__file__).resolve().parents[2]
# No dotenv secrets or persistent application database are read.
os.environ['PYTHON_DOTENV_DISABLED']='1'
os.environ['FLASK_ENV']='development'
os.environ['SECRET_KEY']='synthetic-local-e2e-secret'
os.environ['RUN_SCHEMA_PATCH']='false'
with tempfile.TemporaryDirectory(prefix='starlight-e2e-') as tmp:
 os.environ['DATABASE_URL']='sqlite:///'+tmp+'/test.db'
 sys.path.insert(0,str(root/'starlight-backend'))
 from app import app,db
 from models import UserModel,PostModel
 app.config['TESTING']=True
 app.config['RATELIMIT_ENABLED']=False
 with app.app_context():
  author=UserModel(email='author@example.test',first='Synthetic',last='Author',username='synthetic-author');author.set_password('LocalPassword123!');db.session.add(author);db.session.flush()
  reader=UserModel(email='reader@example.test',first='Synthetic',last='Reader',username='synthetic-reader');reader.set_password('ReaderPassword123!');db.session.add(reader)
  db.session.add(PostModel(author_id=author.id,author_name=author.get_full_name(),title='Synthetic astronomy story',slug='synthetic-astronomy-story',content='<p>Local stars and planets article content.</p>',excerpt='Explore local stars and planets.',label='Science',status='published'))
  db.session.commit()
 build=root/'starlight-ng/dist/starlight-ng'
 @app.route('/<path:asset>')
 def frontend(asset):
  file=build/asset
  if file.is_file():
   if file.suffix=='.js':
    return Response(file.read_text().replace('https://starlight-api-njt0.onrender.com',''),mimetype='text/javascript')
   return send_from_directory(build,asset)
  return send_from_directory(build,'index.html')
 # Override backend's API landing route with built SPA, preserving /api/ routes.
 app.view_functions['root']=lambda:send_from_directory(build,'index.html')
 # Mirror the exact public CSS/JS dependencies locally; fonts fall back to system fonts.
 @app.route('/e2e-vendor/<path:asset>')
 def vendor(asset):
  return send_from_directory(root/'starlight-ng/node_modules',asset)
 def index():
  html=(build/'index.html').read_text()
  html=html.replace('https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/', '/e2e-vendor/bootstrap/').replace('https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.1/', '/e2e-vendor/bootstrap-icons/')
  return Response(html,mimetype='text/html')
 app.view_functions['root']=index
 original_frontend=app.view_functions['frontend']
 app.view_functions['frontend']=lambda asset: original_frontend(asset) if (build/asset).is_file() else index()
 from werkzeug.serving import make_server
 server=make_server('127.0.0.1',int(os.environ['PORT']),app,threaded=True)
 import signal
 signal.signal(signal.SIGTERM,lambda *_:sys.exit(0))
 try:server.serve_forever()
 finally:server.server_close()
