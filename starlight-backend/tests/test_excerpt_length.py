import pytest
from utils import make_excerpt


def test_make_excerpt_rejects_non_positive_length() -> None:
    html = "<p>hello world there</p>"
    with pytest.raises(ValueError, match="positive integer"):
        make_excerpt(html, 0)
    with pytest.raises(ValueError, match="positive integer"):
        make_excerpt(html, -5)
    assert make_excerpt(html) == "hello world there"


def test_make_excerpt_keeps_complete_word_at_default_limit() -> None:
    prefix = "word " * 31 + "final"
    assert len(prefix) == 160
    assert make_excerpt(prefix + " next") == prefix + "..."


def test_make_excerpt_clips_at_normalized_word_boundaries() -> None:
    html = "<p>Hello&nbsp;<strong>world</strong>\n  again</p>"
    assert make_excerpt(html, 10) == "Hello..."
    assert make_excerpt(html, 11) == "Hello world..."
    assert make_excerpt(html, 12) == "Hello world..."
