# app.py
import os
import re
import datetime
import flask
from dotenv import load_dotenv
from flask import Flask, jsonify, request, session
from flask_cors import CORS, cross_origin
try:
    from flask_limiter import Limiter
    from flask_limiter.util import get_remote_address
except ImportError:  # pragma: no cover - fallback for minimal test environments
    def get_remote_address():
        return request.remote_addr or '127.0.0.1'

    class Limiter:  # type: ignore[no-redef]
        def __init__(self, key_func=None, app=None, default_limits=None, **_kwargs):
            self.key_func = key_func
            self.enabled = True

        def limit(self, _limit_value, **_kwargs):
            def decorator(fn):
                return fn
            return decorator
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from models import db, login, UserModel, PostModel, Like, Comment, Bookmark, Follow
from flask_migrate import Migrate
from sqlalchemy import case, event, or_, func, desc, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload
from utils import make_unique_slug, make_excerpt, make_username, escape_like, cdata_safe, rss_text, USERNAME_MAX_LENGTH, format_rss_date
from schema_migrate import migrate_schema, backfill_data
from sanitize import sanitize_html, strip_html

load_dotenv()

basedir = os.path.abspath(os.path.dirname(__file__))
is_production = os.environ.get('FLASK_ENV') == 'production'

if is_production and not os.environ.get('SECRET_KEY'):
    raise RuntimeError('SECRET_KEY environment variable is required in production')

app = Flask(__name__)
app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', 'dev-secret-key-change-in-production')

database_url = os.environ.get('DATABASE_URL', 'sqlite:///starlight.db')
if database_url.startswith('postgres://'):
    database_url = database_url.replace('postgres://', 'postgresql://', 1)
app.config['SQLALCHEMY_DATABASE_URI'] = database_url
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

app.permanent_session_lifetime = datetime.timedelta(hours=24)
app.config['SESSION_COOKIE_HTTPONLY'] = True
# Cross-origin GitHub Pages → Render API needs SameSite=None; local dev stays Lax.
app.config['SESSION_COOKIE_SAMESITE'] = 'None' if is_production else 'Lax'
if is_production:
    app.config['SESSION_COOKIE_SECURE'] = True

_pages_origin = 'https://mangeshraut712.github.io'
_pages_site = _pages_origin + '/Starlight-Blogging-Website'
site_url = os.environ.get('SITE_URL', _pages_site).rstrip('/')
# Wildcard origins plus credentialed cookies let any site ride the session.
_default_origins = 'http://localhost:4200,http://127.0.0.1:4200'
# A manually deployed Pages backend may not inherit render.yaml.
# Keep explicit allowlists authoritative, including an empty one.
if is_production:
    _default_origins = _pages_origin if site_url == _pages_site else ''
allowed_origins = [
    origin.strip()
    for origin in os.environ.get('ALLOWED_ORIGINS', _default_origins).split(',')
    if origin.strip() and origin.strip() != '*'
]
CORS(app,
     supports_credentials=True,
     origins=allowed_origins,
     allow_headers=["Content-Type", "Authorization"],
     methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"])

db.init_app(app)
migrate = Migrate(app, db, render_as_batch=True)
limiter = Limiter(get_remote_address, app=app, default_limits=[])
login.init_app(app)
# login.login_view = 'login'

def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record):
    if app.config['SQLALCHEMY_DATABASE_URI'].startswith('sqlite'):
        cursor = dbapi_connection.cursor()
        cursor.execute('PRAGMA foreign_keys=ON')
        cursor.close()

with app.app_context():
    event.listen(db.engine, 'connect', _enable_sqlite_foreign_keys)

# Create tables within app context
with app.app_context():
    db.create_all()
    if os.environ.get('RUN_SCHEMA_PATCH', 'true').lower() == 'true':
        migrate_schema()
        backfill_data()

def published_posts_query():
    return PostModel.query.filter(
        (PostModel.status == 'published') | (PostModel.status == None)
    )

def visible_to(user_id):
    """SQL filter for posts a reader may see: anything but drafts, plus their own drafts.

    Same rule get_post_by_id uses; the single place that defines draft visibility.
    """
    return (PostModel.status != 'draft') | (PostModel.status == None) | (PostModel.author_id == user_id)

def visible_post(post_id):
    """Return the post if the current reader may see it, else None."""
    return PostModel.query.filter(PostModel.id == post_id, visible_to(get_current_user_id())).first()

def paginate_query(query, page, per_page):
    page = max(1, page or 1)
    per_page = min(max(1, per_page or 12), 50)
    total = query.order_by(None).count()
    items = (
        query.options(joinedload(PostModel.author))
        .offset((page - 1) * per_page)
        .limit(per_page)
        .all()
    )
    posts = [p.serialize(include_content=False) for p in items]
    _attach_liked(posts, [p.id for p in items])
    return {
        'posts': posts,
        'page': page,
        'per_page': per_page,
        'total': total,
        'has_more': (page * per_page) < total
    }

USERNAME_RE = re.compile(r'^[a-z0-9][a-z0-9_-]{0,79}$')
MAX_CONTENT_LENGTH = 100_000
MAX_BIO_LENGTH = 2000
MAX_COMMENT_LENGTH = 1000
ALLOWED_POST_STATUS = {'published', 'draft'}

def get_data():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}

def _valid_email(email: str) -> bool:
    """Reject malformed addresses without a backtracking regular expression."""
    if not email or len(email) > 80 or any(ch.isspace() for ch in email):
        return False
    local, sep, domain = email.partition('@')
    if not sep or '@' in domain or not local or not domain:
        return False
    if domain.startswith('.') or domain.endswith('.') or '.' not in domain:
        return False
    return True

def get_current_user():
    user_id = session.get('user_id')
    if user_id is None:
        return None
    user = UserModel.query.filter_by(id=user_id).first()
    if user is None:
        session.pop('user_id', None)
        return None
    expected = user.session_version or 0
    if session.get('sv', 0) != expected:
        session.pop('user_id', None)
        session.pop('sv', None)
        return None
    return user

def get_current_user_id():
    user = get_current_user()
    return user.id if user else None

def _start_session(user):
    session.clear()
    session['user_id'] = user.id
    session['sv'] = user.session_version or 0
    session.permanent = True

def _invalidate_other_sessions(user, keep_current=False):
    user.session_version = (user.session_version or 0) + 1
    if keep_current:
        session['user_id'] = user.id
        session['sv'] = user.session_version

def _password_stamp(user):
    return (user.password_hash or '')[-12:]

def _attach_liked(serialized, post_ids):
    user_id = get_current_user_id()
    if user_id is None or not post_ids:
        return
    liked = {
        row.post_id
        for row in Like.query.filter(
            Like.user_id == user_id,
            Like.post_id.in_(post_ids)
        ).all()
    }
    for item, post_id in zip(serialized, post_ids):
        item['is_liked'] = post_id in liked

def apply_post_sort(query, sort):
    if sort == 'oldest':
        return query.order_by(PostModel.created_at.asc(), PostModel.id.asc())
    if sort in ('most_liked', 'popular'):
        return query.order_by(desc(PostModel.likes), desc(PostModel.created_at), desc(PostModel.id))
    if sort == 'least_liked':
        return query.order_by(PostModel.likes.asc(), desc(PostModel.created_at), desc(PostModel.id))
    if sort == 'alphabetical':
        return query.order_by(PostModel.title.asc(), desc(PostModel.created_at), desc(PostModel.id))
    if sort == 'trending':
        return query.order_by(desc(PostModel.likes + PostModel.view_count), desc(PostModel.created_at), desc(PostModel.id))
    return query.order_by(desc(PostModel.created_at), desc(PostModel.id))

@app.before_request
def handle_preflight():
    if request.method == "OPTIONS":
        response = flask.make_response()
        origin = request.headers.get('Origin')
        if origin and origin in allowed_origins:
            response.headers.add("Access-Control-Allow-Origin", origin)
            response.headers.add("Access-Control-Allow-Credentials", "true")
        response.headers.add("Access-Control-Allow-Headers", "Content-Type,Authorization")
        response.headers.add("Access-Control-Allow-Methods", "GET,PUT,POST,DELETE,OPTIONS")
        return response

def _reset_serializer():
    return URLSafeTimedSerializer(app.config['SECRET_KEY'], salt='password-reset')

RESET_TOKEN_MAX_AGE = 3600

@app.route('/')
def root():
    return jsonify({
        'message': 'Starlight Blogging Backend API',
        'status': 'Running',
        'version': '2.0.0',
        'timestamp': datetime.datetime.now().isoformat(),
        'documentation': 'Available endpoints: /api/health, /api/login, /api/register, /api/posts, /api/search, etc.'
    })


@app.route('/api/health')
def health_check():
    try:
        db.session.execute(text('SELECT 1'))
        db_status = 'connected'
    except Exception:
        return jsonify({
            'status': 'unhealthy',
            'timestamp': datetime.datetime.now().isoformat(),
            'database': 'error'
        }), 503
    return jsonify({
        'status': 'healthy',
        'timestamp': datetime.datetime.now().isoformat(),
        'database': db_status
    }), 200


@app.route('/api/search', methods=['GET'])
@limiter.limit('30 per minute')
def search_posts():
    query = request.args.get('q', '').strip()
    label = request.args.get('label', '').strip()

    if not query and not label:
        return jsonify({'error': 'Search query or label filter required'}), 400
    if len(query) > 200:
        return jsonify({'error': 'Search query is too long'}), 400

    posts_query = published_posts_query()

    if label:
        posts_query = posts_query.filter_by(label=label)

    if query:
        search_term = f'%{escape_like(query)}%'
        posts_query = posts_query.filter(
            or_(
                PostModel.title.ilike(search_term, escape='\\'),
                PostModel.content.ilike(search_term, escape='\\'),
                PostModel.author_name.ilike(search_term, escape='\\'),
                PostModel.label.ilike(search_term, escape='\\')
            )
        )

    posts = (
        posts_query.options(joinedload(PostModel.author))
        .order_by(desc(PostModel.created_at), desc(PostModel.id))
        .limit(50)
        .all()
    )
    results = [post.serialize(include_content=False) for post in posts]
    _attach_liked(results, [post.id for post in posts])
    return jsonify({
        'results': results,
        'count': len(results),
        'query': query,
        'label': label
    })

################ AUTHENTICATION ROUTES ###############
@app.route('/api/login', methods=['POST', 'OPTIONS'])
@limiter.limit('10 per minute')
def login():
    data = get_data()
    email = data.get('email', '')
    password = data.get('password', '')
    if not isinstance(email, str) or not isinstance(password, str):
        return jsonify({'error': 'Email and password must be strings'}), 400
    email = email.lower().strip()
    user = UserModel.query.filter_by(email=email).first()
    if user and user.check_password(password):
        _start_session(user)
        uid = str(user.id)
        return jsonify({'user': user.id, 'uid': uid, 'message': 'Login successful'}), 200
    else:
        return jsonify({'error': 'Invalid email or password.'}), 401


@app.route('/api/register', methods=['POST', 'OPTIONS'])
@limiter.limit('5 per minute')
def register():
    data = get_data()
    email = str(data.get('email') or '').lower().strip()
    password = data.get('password') or ''
    first = str(data.get('first') or '').strip()
    last = str(data.get('last') or '').strip()

    if not _valid_email(email):
        return jsonify({'error': 'A valid email is required'}), 400
    if not isinstance(password, str) or len(password) < 8 or len(password) > 128:
        return jsonify({'error': 'Password must be at least 8 characters'}), 400
    if len(first) < 2 or len(first) > 100 or len(last) < 2 or len(last) > 100:
        return jsonify({'error': 'First and last name must be 2-100 characters'}), 400

    user = UserModel.query.filter_by(email=email).first()
    if user:
        return jsonify({'error': 'This email belongs to an already existing user'}), 409
    new_user = UserModel(email=email, first=first, last=last)
    new_user.set_password(password)
    db.session.add(new_user)
    db.session.flush()
    # "jo"+"n1"+id 1 and "jo"+"n"+id 11 both give "jon11"; the column is unique, so pick a free name.
    base_username = make_username(email, first, last, new_user.id)
    candidate, attempt = base_username, 1
    while UserModel.query.filter(UserModel.username == candidate, UserModel.id != new_user.id).first():
        tail = f"-{attempt}"
        candidate = f"{base_username[:USERNAME_MAX_LENGTH - len(tail)]}{tail}"
        attempt += 1
    new_user.username = candidate
    db.session.commit()
    _start_session(new_user)
    return jsonify({
        'message': 'new user registered successfully',
        'username': new_user.username,
        'uid': str(new_user.id)
    }), 200


@app.route('/api/data')
def data():
    if 'user_id' in session:
        return jsonify({'data': 'The user is logged in'})
    else:
        return jsonify({'error': 'Not authorized, user not logged in'}),404


@app.route('/api/logout', methods=['POST', 'OPTIONS'])
def logout():
    session.clear()
    return jsonify({'message': 'Logged out successfully'}), 200


@app.route('/api/forgot_password', methods=['POST'])
@limiter.limit('5 per minute')
def forgot_password():
    data = get_data()
    email = data.get('email', '')
    if not isinstance(email, str) or not email.strip():
        return jsonify({'error': 'Email is required'}), 400
    email = email.lower().strip()

    user = UserModel.query.filter_by(email=email).first()
    response = {'message': 'If an account exists for this email, password reset instructions have been sent.'}
    if user:
        token = _reset_serializer().dumps({'uid': user.id, 'pw': _password_stamp(user)})
        if not is_production:
            response['reset_token'] = token
    return jsonify(response), 200


@app.route('/api/reset_password', methods=['POST'])
@limiter.limit('5 per minute')
def reset_password():
    data = get_data()
    token = data.get('token')
    new_password = data.get('new_password', '')
    confirm_password = data.get('confirm_password', '')

    if not token:
        return jsonify({'error': 'Reset token is required'}), 400
    if not isinstance(new_password, str) or len(new_password) < 8 or len(new_password) > 128:
        return jsonify({'error': 'Password must be at least 8 characters'}), 400
    if new_password != confirm_password:
        return jsonify({'error': 'Passwords do not match'}), 400

    try:
        payload = _reset_serializer().loads(token, max_age=RESET_TOKEN_MAX_AGE)
        user_id = payload['uid']
    except SignatureExpired:
        return jsonify({'error': 'Reset link has expired'}), 400
    except BadSignature:
        return jsonify({'error': 'Invalid reset link'}), 400

    user = db.session.get(UserModel, user_id)
    if not user or payload.get('pw') != _password_stamp(user):
        return jsonify({'error': 'Invalid reset link'}), 400

    user.set_password(new_password)
    _invalidate_other_sessions(user, keep_current=False)
    db.session.commit()
    return jsonify({'message': 'Password updated successfully'}), 200


################ USER MODEL RELATED ROUTES ###############  
@app.route('/api/current_user')
def get_current_user_info():
    # user_id = request.get_json()['uid']
    # print("user id now", user_id)
    user = get_current_user()
    if user:
        return jsonify(user.serialize())
    return jsonify({'error': 'Not authorized, user not logged in'}), 401


@app.route('/api/update-profile', methods=['PUT'])
def update_profile():
    user_id = get_current_user_id()
    if user_id is None:
        return jsonify({'error': 'Not authorized'}), 401
    user = UserModel.query.filter_by(id=user_id).first()
    if user is None:
        return jsonify({'error': 'User not found'}), 404
    
    data = get_data()
    first = str(data.get('first', user.first) or '').strip()
    last = str(data.get('last', user.last) or '').strip()
    bio = str(data.get('bio', user.bio) or '').strip()

    if len(first) < 1 or len(first) > 100 or len(last) < 1 or len(last) > 100:
        return jsonify({'error': 'First and last name must be 1-100 characters'}), 400
    if len(bio) > MAX_BIO_LENGTH:
        return jsonify({'error': 'Bio is too long'}), 400

    # Validate everything before mutating: a 400/409 after the password block would bump the
    # session version in the cookie but roll the DB back, logging the user out on the next request.
    new_username = None
    if data.get('username'):
        new_username = str(data['username']).lower().strip()
        if not USERNAME_RE.match(new_username):
            return jsonify({'error': 'Username may only contain letters, numbers, hyphens, and underscores'}), 400
        existing = UserModel.query.filter_by(username=new_username).first()
        if existing and existing.id != user.id:
            return jsonify({'error': 'Username already taken'}), 409

    if data.get('password'):
        new_password = data['password']
        old_password = data.get('old_password')
        if not isinstance(new_password, str) or len(new_password) < 8 or len(new_password) > 128:
            return jsonify({'error': 'Password must be at least 8 characters'}), 400
        if not old_password or not user.check_password(old_password):
            return jsonify({'error': 'Current password is incorrect'}), 400
        user.set_password(new_password)
        _invalidate_other_sessions(user, keep_current=True)

    user.first = first
    user.last = last
    user.bio = bio
    if new_username is not None:
        user.username = new_username

    db.session.commit()
    return jsonify({'message': 'Profile updated successfully!', 'user': user.serialize()})
       
    
@app.route('/api/users', methods=['GET'])
def get_all_users():
    if not get_current_user_id():
        return jsonify({'error': 'Not authorized'}), 401
    users = UserModel.query.all()
    return jsonify([user.serialize(public=True) for user in users])
    

@app.route('/api/users/<int:id>', methods=['GET'])
def get_user_by_id(id):
    user = UserModel.query.filter_by(id=id).first()
    if user:
        return jsonify(user.serialize(public=True))
    return jsonify({'error': 'User not found'}), 404


################ POST MODEL RELATED ROUTES ###############
@app.route('/api/new-post', methods=['POST'])
def create_new_post():
    data = get_data()
    user_id = get_current_user_id()
    if user_id is None:
        return jsonify({'error': 'Not authorized - Please login first'}), 401

    user = UserModel.query.filter_by(id=user_id).first()
    if not user:
        return jsonify({'error': 'User does not exist to create new post'}), 404

    title = str(data.get('title') or '').strip()
    content = sanitize_html(str(data.get('content') or '').strip())
    label = str(data.get('label') or '').strip()
    status = data.get('status', 'published')

    if status not in ALLOWED_POST_STATUS:
        return jsonify({'error': 'Status must be published or draft'}), 400
    if len(title) > 200 or len(label) > 50 or len(content) > MAX_CONTENT_LENGTH:
        return jsonify({'error': 'Title, community, or content is too long'}), 400
    if not title or not content or not label:
        return jsonify({'error': 'Title, content, and community are required'}), 400

    new_post = PostModel(
        author_id=user.id,
        author_name=user.get_full_name(),
        title=title,
        content=content,
        excerpt=make_excerpt(content),
        likes=0,
        label=label,
        status=status,
        view_count=0
    )
    db.session.add(new_post)
    db.session.flush()
    new_post.slug = make_unique_slug(title, new_post.id)
    db.session.commit()
    return jsonify({'message': 'Post was added successfully', 'post': new_post.serialize()}), 200
        
            
@app.route('/api/posts', methods=['GET'])
def get_all_posts():
    label = request.args.get('label')
    sort = request.args.get('sort', 'newest')
    page = request.args.get('page', type=int)
    per_page = request.args.get('per_page', 12, type=int)

    query = published_posts_query()
    if label:
        query = query.filter_by(label=label)
    query = apply_post_sort(query, sort)

    if page is not None:
        return jsonify(paginate_query(query, page, per_page))

    posts = query.options(joinedload(PostModel.author)).all()
    serialized = [post.serialize(include_content=False) for post in posts]
    _attach_liked(serialized, [post.id for post in posts])
    return jsonify(serialized)
    

@app.route('/api/user-posts', methods=['GET'])
def get_user_posts():
    user_id = get_current_user_id()
    if user_id is None:
        return jsonify({'error': 'Not authorized'}), 401
    posts = (
        PostModel.query.options(joinedload(PostModel.author))
        .filter_by(author_id=user_id)
        .order_by(desc(PostModel.created_at), desc(PostModel.id))
        .all()
    )
    serialized = [post.serialize(include_content=False) for post in posts]
    _attach_liked(serialized, [post.id for post in posts])
    return jsonify(serialized)


@app.route('/api/posts/<int:post_id>', methods=['GET'])
def get_post_by_id(post_id):
    post = PostModel.query.filter_by(id=post_id).first()
    if not post:
        return jsonify({'error': 'Post not found'}), 404
    if post.status == 'draft' and post.author_id != get_current_user_id():
        return jsonify({'error': 'Post not found'}), 404
    post.view_count = (post.view_count or 0) + 1
    db.session.commit()
    return jsonify(post.serialize())


#liking a post
@app.route('/api/posts/<int:post_id>/like', methods=['POST','OPTIONS'])
def like_post(post_id):
    user_id = get_current_user_id()
    if user_id is None:
        return jsonify({'error': 'Not authorized'}), 401
    post = visible_post(post_id)
    if not post:
        return jsonify({'error': 'Post not found'}), 404

    like = Like.query.filter_by(post_id=post_id, user_id=user_id).first()
    if like:
        db.session.delete(like)
        db.session.flush()
        post.likes = Like.query.filter_by(post_id=post_id).count()
        db.session.commit()
        return jsonify({'success': 'unliked', 'likes': post.likes})

    try:
        db.session.add(Like(post_id=post_id, user_id=user_id))
        db.session.flush()
        post.likes = Like.query.filter_by(post_id=post_id).count()
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        # Only a confirmed duplicate is a successful like. The cached total
        # on the post can lag behind the rows committed by other requests.
        total, mine = db.session.query(
            func.count(Like.id),
            func.count(case((Like.user_id == user_id, 1))),
        ).filter(Like.post_id == post_id).one()
        if not mine:
            return jsonify({'error': 'Could not confirm like'}), 409
        return jsonify({'success': 'liked', 'likes': total})

    return jsonify({'success': 'liked', 'likes': post.likes})


@app.route('/api/posts/<int:post_id>/likes', methods=['GET'])
def get_post_likes(post_id):
    if not visible_post(post_id):
        return jsonify({'error': 'Post not found'}), 404
    likes = Like.query.filter_by(post_id=post_id).all()
    like_list = [like.serialize() for like in likes]
    return jsonify(like_list)


#comment on post
@app.route('/api/posts/<int:post_id>/comments', methods=['GET','POST','OPTIONS'])
def comments(post_id):
    post = visible_post(post_id) if request.method in ('GET', 'POST') else None
    if request.method in ('GET', 'POST') and not post:
        return jsonify({'error': 'Post not found'}), 404
    if request.method == 'GET':
        comments = Comment.query.filter_by(post_id=post_id).order_by(Comment.id.desc()).all()
        comments_list = [comment.serialize() for comment in comments]
        return jsonify(comments_list)
    
    elif request.method == 'POST':
        data = get_data()
        user_id = get_current_user_id()
        if user_id is None:
            return jsonify({'error': 'Not authorized'}), 401
        user = db.session.get(UserModel, user_id)
        if not user:
            return jsonify({'error': 'User does not exist to comment'}), 404
        body = strip_html(str(data.get('body') or ''))
        if not body:
            return jsonify({'error': 'Comment body cannot be empty'}), 400
        if len(body) > MAX_COMMENT_LENGTH:
            return jsonify({'error': 'Comment is too long'}), 400
        comment = Comment(post_id=post_id, author_id=user.id, author_name=user.get_full_name(), body=body)
        db.session.add(comment)
        db.session.commit()
        return jsonify(comment.serialize()), 200
    
  
#delete post
@app.route('/api/delete-post/<int:post_id>', methods=["DELETE"])
@cross_origin(supports_credentials=True)
def delete_post(post_id):
    user_id = get_current_user_id()
    if user_id is None:
        return jsonify({'error': 'Not authorized'}), 401

    post = PostModel.query.filter_by(id=post_id).first()
    if not post:
        return jsonify({'error': 'Post not found'}), 404

    if post.author_id != user_id:
        return jsonify({'error': 'Not authorized to delete this post'}), 403

    Like.query.filter_by(post_id=post_id).delete()
    Bookmark.query.filter_by(post_id=post_id).delete()
    db.session.delete(post)
    db.session.commit()

    return jsonify("Post was deleted"), 200

#update post
@app.route('/api/update-post/<int:post_id>', methods=['PUT'])
def update_post(post_id):
    user_id = get_current_user_id()
    if user_id is None:
        return jsonify({'error': 'Not authorized'}), 401

    data = get_data()
    new_title = str(data.get('title') or '').strip()
    new_content = sanitize_html(str(data.get('content') or '').strip())
    has_status = 'status' in data and data.get('status') is not None
    new_status = data.get('status') if has_status else None
    has_label = 'label' in data and data.get('label') is not None
    new_label = str(data.get('label') or '').strip() if has_label else None

    if has_status and new_status not in ALLOWED_POST_STATUS:
        return jsonify({'error': 'Status must be published or draft'}), 400
    if has_label and (not new_label or len(new_label) > 50):
        return jsonify({'error': 'Community must be 1-50 characters'}), 400
    if len(new_title) > 200 or len(new_content) > MAX_CONTENT_LENGTH:
        return jsonify({'error': 'Title or content is too long'}), 400
    if not new_title or not new_content:
        return jsonify({'error': 'Title and content cannot be empty'}), 400

    post = PostModel.query.filter_by(id=post_id).first()
    if not post:
        return jsonify({'error': 'Post not found'}), 404

    if post.author_id != user_id:
        return jsonify({'error': 'Not authorized to edit this post'}), 403

    post.title = new_title
    post.content = new_content
    post.excerpt = make_excerpt(new_content)
    if has_status:
        post.status = new_status
    if has_label:
        post.label = new_label
    post.updated_at = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
    if post.slug:
        post.slug = make_unique_slug(new_title, post.id)
    db.session.commit()

    return jsonify(post.serialize()), 200

#delete comment
@app.route('/api/delete-comment/<int:comment_id>', methods=["DELETE"])
def delete_comment(comment_id):
    user_id = get_current_user_id()
    if user_id is None:
        return jsonify({'error': 'Not authorized'}), 401

    comment = Comment.query.filter_by(id=comment_id).first()
    if not comment:
        return jsonify({'error': 'Comment not found'}), 404

    if comment.author_id != user_id:
        return jsonify({'error': 'Not authorized to delete this comment'}), 403

    db.session.delete(comment)
    db.session.commit()

    return jsonify("Comment was deleted"), 200

#update comment
@app.route('/api/update-comment/<int:comment_id>', methods=['PUT'])
def update_comment(comment_id):
    user_id = get_current_user_id()
    if user_id is None:
        return jsonify({'error': 'Not authorized'}), 401

    data = get_data()
    new_body = strip_html(str(data.get('body') or ''))

    if not new_body:
        return jsonify({'error': 'Comment body cannot be empty'}), 400
    if len(new_body) > MAX_COMMENT_LENGTH:
        return jsonify({'error': 'Comment is too long'}), 400

    comment = Comment.query.filter_by(id=comment_id).first()
    if not comment:
        return jsonify({'error': 'Comment not found'}), 404

    if comment.author_id != user_id:
        return jsonify({'error': 'Not authorized to edit this comment'}), 403

    comment.body = new_body
    db.session.commit()

    return jsonify(comment.serialize()), 200


################ PLATFORM & DISCOVERY ROUTES ###############

@app.route('/api/stats', methods=['GET'])
def platform_stats():
    return jsonify({
        'writers': UserModel.query.count(),
        'posts': published_posts_query().count(),
        'communities': published_posts_query().with_entities(PostModel.label).distinct().count(),
        'comments': Comment.query.count(),
        'total_likes': db.session.query(func.sum(PostModel.likes)).scalar() or 0
    })


@app.route('/api/trending', methods=['GET'])
def trending_posts():
    raw_limit = request.args.get('limit', 6, type=int)
    if raw_limit is None:
        raw_limit = 6
    limit = min(max(raw_limit, 1), 20)
    posts = (
        published_posts_query()
        .options(joinedload(PostModel.author))
        .order_by(desc(PostModel.likes + PostModel.view_count), desc(PostModel.created_at), desc(PostModel.id))
        .limit(limit)
        .all()
    )
    serialized = [p.serialize(include_content=False) for p in posts]
    _attach_liked(serialized, [p.id for p in posts])
    return jsonify(serialized)


@app.route('/api/posts/slug/<slug>', methods=['GET'])
def get_post_by_slug(slug):
    post = PostModel.query.options(joinedload(PostModel.author)).filter_by(slug=slug).first()
    if not post:
        return jsonify({'error': 'Post not found'}), 404
    if post.status == 'draft' and post.author_id != get_current_user_id():
        return jsonify({'error': 'Post not found'}), 404
    post.view_count = (post.view_count or 0) + 1
    db.session.commit()
    data = post.serialize()
    user_id = get_current_user_id()
    if user_id is not None:
        data['is_bookmarked'] = Bookmark.query.filter_by(user_id=user_id, post_id=post.id).first() is not None
        data['is_liked'] = Like.query.filter_by(user_id=user_id, post_id=post.id).first() is not None
        if post.author_id is not None and post.author_id != user_id:
            data['is_following_author'] = Follow.query.filter_by(
                follower_id=user_id, following_id=post.author_id
            ).first() is not None
    return jsonify(data)


@app.route('/api/authors/<username>', methods=['GET'])
def get_author(username):
    user = UserModel.query.filter_by(username=username).first()
    if not user:
        return jsonify({'error': 'Author not found'}), 404
    post_count = published_posts_query().filter_by(author_id=user.id).count()
    follower_count = Follow.query.filter_by(following_id=user.id).count()
    data = user.serialize(public=True)
    data['post_count'] = post_count
    data['follower_count'] = follower_count
    follower_id = get_current_user_id()
    data['is_following'] = bool(
        follower_id is not None
        and follower_id != user.id
        and Follow.query.filter_by(follower_id=follower_id, following_id=user.id).first()
    )
    return jsonify(data)


@app.route('/api/authors/<username>/posts', methods=['GET'])
def get_author_posts(username):
    user = UserModel.query.filter_by(username=username).first()
    if not user:
        return jsonify({'error': 'Author not found'}), 404
    page = request.args.get('page', 1, type=int)
    per_page = request.args.get('per_page', 12, type=int)
    query = published_posts_query().filter_by(author_id=user.id).order_by(desc(PostModel.created_at), desc(PostModel.id))
    return jsonify(paginate_query(query, page, per_page))


@app.route('/api/posts/<int:post_id>/bookmark', methods=['POST', 'DELETE'])
def bookmark_post(post_id):
    user_id = get_current_user_id()
    if user_id is None:
        return jsonify({'error': 'Not authorized'}), 401
    post = visible_post(post_id)
    if not post:
        return jsonify({'error': 'Post not found'}), 404

    existing = Bookmark.query.filter_by(user_id=user_id, post_id=post_id).first()
    if request.method == 'POST':
        if existing:
            return jsonify({'bookmarked': True})
        db.session.add(Bookmark(user_id=user_id, post_id=post_id))
        db.session.commit()
        return jsonify({'bookmarked': True})
    if existing:
        db.session.delete(existing)
        db.session.commit()
    return jsonify({'bookmarked': False})


@app.route('/api/bookmarks', methods=['GET'])
def get_bookmarks():
    user_id = get_current_user_id()
    if user_id is None:
        return jsonify({'error': 'Not authorized'}), 401
    bookmarks = Bookmark.query.filter_by(user_id=user_id).order_by(desc(Bookmark.created_at)).all()
    post_ids = [b.post_id for b in bookmarks]
    posts = (
        PostModel.query.options(joinedload(PostModel.author))
        .filter(PostModel.id.in_(post_ids))
        .filter(visible_to(user_id))
        .all()
        if post_ids else []
    )
    post_map = {p.id: p for p in posts}
    serialized = [
        post_map[b.post_id].serialize(include_content=False)
        for b in bookmarks if b.post_id in post_map
    ]
    _attach_liked(serialized, [item['id'] for item in serialized])
    return jsonify(serialized)


@app.route('/api/users/<int:user_id>/follow', methods=['POST', 'DELETE'])
def follow_user(user_id):
    follower_id = get_current_user_id()
    if follower_id is None:
        return jsonify({'error': 'Not authorized'}), 401
    if follower_id == user_id:
        return jsonify({'error': 'Cannot follow yourself'}), 400
    target = db.session.get(UserModel, user_id)
    if not target:
        return jsonify({'error': 'User not found'}), 404

    existing = Follow.query.filter_by(follower_id=follower_id, following_id=user_id).first()
    if request.method == 'POST':
        if not existing:
            db.session.add(Follow(follower_id=follower_id, following_id=user_id))
            db.session.commit()
    elif existing:
        db.session.delete(existing)
        db.session.commit()

    result = {'following': request.method == 'POST'}
    if request.args.get('include_count') == '1':
        result['follower_count'] = Follow.query.filter_by(following_id=user_id).count()
    return jsonify(result)


@app.route('/api/feed/rss', methods=['GET'])
def rss_feed():
    posts = published_posts_query().order_by(desc(PostModel.created_at), desc(PostModel.id)).limit(20).all()
    items = []
    for post in posts:
        title = rss_text(post.title or '')
        link_slug = rss_text(post.slug or '')
        author = rss_text(post.author_name or '')
        formatted_date = format_rss_date(post.created_at)
        pub_date = f'<pubDate>{formatted_date}</pubDate>' if formatted_date else ''
        excerpt = cdata_safe(post.excerpt or '')
        items.append(f"""    <item>
      <title>{title}</title>
      <link>{rss_text(site_url)}/post/{link_slug}</link>
      <description><![CDATA[{excerpt}]]></description>
      <author>{author}</author>
      {pub_date}
    </item>""")
    rss = f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>StarLight Blog</title>
    <link>{rss_text(site_url)}</link>
    <description>Stories from the StarLight community</description>
{chr(10).join(items)}
  </channel>
</rss>"""
    return rss, 200, {'Content-Type': 'application/rss+xml'}


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 8080))
    debug = os.environ.get('FLASK_ENV', 'development') != 'production'
    app.run(host='0.0.0.0', port=port, debug=debug)
