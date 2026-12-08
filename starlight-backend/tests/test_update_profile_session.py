import secrets

import pytest


@pytest.fixture
def passwords():
    return secrets.token_urlsafe(24), secrets.token_urlsafe(24)


def _register(client, passwords, email='a@x.com'):
    response = client.post('/api/register', json={
        'email': email, 'password': passwords[0], 'first': 'Ada', 'last': 'Lovelace',
    })
    assert response.status_code == 200


def _update(client, passwords, **overrides):
    payload = {'first': 'Ada', 'last': 'Lovelace', 'password': passwords[1], 'old_password': passwords[0]}
    payload.update(overrides)
    return client.put('/api/update-profile', json=payload)


def test_invalid_username_with_a_password_change_does_not_log_the_user_out(client, passwords):
    _register(client, passwords)
    assert _update(client, passwords, username='../x').status_code == 400
    assert client.get('/api/current_user').status_code == 200


def test_taken_username_with_a_password_change_does_not_log_the_user_out(client, passwords):
    _register(client, passwords, 'taken@x.com')
    taken = client.get('/api/current_user').get_json()['username']
    client.post('/api/logout')
    _register(client, passwords, 'b@x.com')
    assert _update(client, passwords, username=taken).status_code == 409
    assert client.get('/api/current_user').status_code == 200


def test_password_and_username_change_together_still_works(client, passwords):
    _register(client, passwords)
    response = _update(client, passwords, username='ada_new')
    assert response.status_code == 200
    assert response.get_json()['user']['username'] == 'ada_new'
    assert client.get('/api/current_user').status_code == 200
