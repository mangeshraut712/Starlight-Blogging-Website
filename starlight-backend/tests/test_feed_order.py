"""RSS dates and comment reload order must match their consumer contracts."""
import datetime
from email.utils import parsedate_to_datetime
from xml.etree import ElementTree

import pytest

from app import app as flask_app
from models import PostModel, db


def published_post(client):
    response = client.post('/api/register', json={
        'email': 'feed@example.test', 'password': 'phrase-one-ok',
        'first': 'Feed', 'last': 'Author',
    })
    assert response.status_code == 200
    response = client.post('/api/new-post', json={
        'title': 'A feed story', 'content': '<p>Feed content</p>',
        'label': 'News', 'status': 'published',
    })
    assert response.status_code == 200
    return response.get_json()['post']['id']


def test_rss_dates_are_utc_rfc_dates(client):
    post_id = published_post(client)
    with flask_app.app_context():
        post = db.session.get(PostModel, post_id)
        post.created_at = datetime.datetime(2026, 1, 2, 3, 4, 5, 987654)
        db.session.commit()
    item = ElementTree.fromstring(client.get('/api/feed/rss').data).find('./channel/item')
    value = item.findtext('pubDate')
    assert value == 'Fri, 02 Jan 2026 03:04:05 GMT'
    assert parsedate_to_datetime(value) == datetime.datetime(2026, 1, 2, 3, 4, 5, tzinfo=datetime.timezone.utc)


def test_rss_omits_an_unknown_publication_date(client):
    post_id = published_post(client)
    with flask_app.app_context():
        db.session.get(PostModel, post_id).created_at = None
        db.session.commit()
    item = ElementTree.fromstring(client.get('/api/feed/rss').data).find('./channel/item')
    assert item is not None and item.find('pubDate') is None


def test_comment_reload_keeps_the_newest_first_ui_order(client):
    post_id = published_post(client)
    ids = []
    for body in ['First comment', 'Second comment', 'Third comment']:
        response = client.post(f'/api/posts/{post_id}/comments', json={'body': body})
        assert response.status_code == 200
        ids.append(response.get_json()['id'])
    actual = client.get(f'/api/posts/{post_id}/comments').get_json()
    assert [row['id'] for row in actual] == list(reversed(ids))



@pytest.mark.parametrize('offset,hour,expected', [
    (5.5, 3, 'Thu, 01 Jan 2026 21:34:05 GMT'),
    (-8, 23, 'Sat, 03 Jan 2026 07:04:05 GMT'),
])
def test_aware_rss_dates_convert_to_utc(offset, hour, expected):
    from utils import format_rss_date
    value = datetime.datetime(2026, 1, 2, hour, 4, 5,
                              tzinfo=datetime.timezone(datetime.timedelta(hours=offset)))
    assert format_rss_date(value) == expected


def test_feed_text_strips_invalid_xml_and_preserves_literal_markup(client):
    post_id = published_post(client)
    with flask_app.app_context():
        post = db.session.get(PostModel, post_id)
        post.title = "A & B\x01 <sample>"
        post.slug = "demo\x0c"
        post.author_name = "Feed\x02 & Author"
        db.session.commit()
    item = ElementTree.fromstring(client.get('/api/feed/rss').data).find('./channel/item')
    assert item.findtext('title') == "A & B <sample>"
    assert item.findtext('link').endswith("/post/demo")
    assert item.findtext('author') == "Feed & Author"
