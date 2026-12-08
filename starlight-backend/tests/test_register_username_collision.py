import secrets


def _register(client, email, first, last):
    return client.post('/api/register', json={
        'email': email, 'password': secrets.token_urlsafe(24), 'first': first, 'last': last,
    })


def test_generated_username_collision_gets_a_free_name_instead_of_a_500(client):
    # user 1 "ab1" + id 1 -> "ab11"; user 11 "ab" + id 11 -> "ab11" as well
    first = _register(client, 'u1@x.com', 'ab', '1!')
    assert first.get_json()['username'] == 'ab11'
    for i in range(2, 11):
        assert _register(client, f'u{i}@x.com', 'Fi', f'ller{i}').status_code == 200
    eleventh = _register(client, 'u11@x.com', 'ab', '!!')
    assert eleventh.status_code == 200
    assert eleventh.get_json()['username'] == 'ab11-1'


def test_long_names_register_with_a_username_that_fits_the_column(client):
    response = _register(client, 'long@x.com', 'a' * 100, 'b' * 100)
    assert response.status_code == 200
    assert len(response.get_json()['username']) <= 80
