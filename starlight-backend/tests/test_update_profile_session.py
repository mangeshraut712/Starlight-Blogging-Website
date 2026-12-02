def _register(client, email='a@x.com'):
    response = client.post('/api/register', json={
        'email': email, 'password': 'phrase-one-ok', 'first': 'Ada', 'last': 'Lovelace',
    })
    assert response.status_code == 200


def _update(client, **overrides):
    payload = {'first': 'Ada', 'last': 'Lovelace', 'password': 'newpassword1', 'old_password': 'phrase-one-ok'}
    payload.update(overrides)
    return client.put('/api/update-profile', json=payload)


def test_invalid_username_with_a_password_change_does_not_log_the_user_out(client):
    _register(client)
    assert _update(client, username='../x').status_code == 400
    assert client.get('/api/current_user').status_code == 200


def test_taken_username_with_a_password_change_does_not_log_the_user_out(client):
    _register(client, 'taken@x.com')
    taken = client.get('/api/current_user').get_json()['username']
    client.post('/api/logout')
    _register(client, 'b@x.com')
    assert _update(client, username=taken).status_code == 409
    assert client.get('/api/current_user').status_code == 200


def test_password_and_username_change_together_still_works(client):
    _register(client)
    response = _update(client, username='ada_new')
    assert response.status_code == 200
    assert response.get_json()['user']['username'] == 'ada_new'
    assert client.get('/api/current_user').status_code == 200
