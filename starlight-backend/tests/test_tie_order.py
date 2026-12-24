"""Posts that share a timestamp must keep one stable order so pages never repeat or skip a post."""
import datetime
import secrets

import pytest

from app import app as flask_app
from models import PostModel, db

SAME_TIME = datetime.datetime(2026, 3, 1, 12, 0, 0)


def author_with_tied_posts(client, count=4):
    response = client.post('/api/register', json={
        'email': 'ties@example.test', 'password': secrets.token_hex(12),
        'first': 'Tie', 'last': 'Writer',
    })
    assert response.status_code == 200
    username = response.get_json().get('user', {}).get('username')
    ids = []
    for n in range(count):
        response = client.post('/api/new-post', json={
            'title': f'Tied story {n}', 'content': f'<p>Body {n}</p>',
            'label': 'News', 'status': 'published',
        })
        assert response.status_code == 200
        ids.append(response.get_json()['post']['id'])
    with flask_app.app_context():
        for post_id in ids:
            post = db.session.get(PostModel, post_id)
            post.created_at = SAME_TIME
            post.likes = 0
            post.view_count = 0
            if username is None:
                username = post.author.username
        db.session.commit()
    return username, ids


def collect_pages(client, url, total):
    seen = []
    for page in range(1, total + 1):
        body = client.get(f'{url}page={page}&per_page=1').get_json()
        seen.extend(post['id'] for post in body['posts'])
    return seen


def test_author_pages_break_timestamp_ties_by_newest_id(client):
    username, ids = author_with_tied_posts(client)
    seen = collect_pages(client, f'/api/authors/{username}/posts?', len(ids))
    assert seen == sorted(ids, reverse=True)


@pytest.mark.parametrize('sort', ['newest', 'most_liked', 'least_liked', 'trending'])
def test_feed_pages_break_ties_by_newest_id_for_every_sort(client, sort):
    _, ids = author_with_tied_posts(client)
    seen = collect_pages(client, f'/api/posts?sort={sort}&', len(ids))
    assert seen == sorted(ids, reverse=True)


def test_trending_and_rss_break_ties_by_newest_id(client):
    _, ids = author_with_tied_posts(client)
    trending = client.get('/api/trending?limit=20').get_json()
    assert [post['id'] for post in trending] == sorted(ids, reverse=True)

    rss = client.get('/api/feed/rss').get_data(as_text=True)
    positions = [rss.index(f'Tied story {ids.index(post_id)}<') for post_id in sorted(ids, reverse=True)]
    assert positions == sorted(positions)
