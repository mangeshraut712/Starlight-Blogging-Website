from datetime import timezone
from email.utils import format_datetime
import html
import re
import unicodedata


_INVALID_XML_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff\ufffe\uffff]")


def _strip_tags(html_content: str) -> str:
    out = []
    in_tag = False
    for i, ch in enumerate(html_content or ""):
        if ch == "<":
            in_tag = True
            start = i + 1
        elif ch == ">" and in_tag:
            in_tag = False
            # Inline emphasis may begin or end within a word.
            if not re.match(r"/?(?:a|b|code|em|i|span|strong|u)(?:\s|/|$)", html_content[start:i], re.I):
                out.append(" ")
        elif not in_tag:
            out.append(ch)
    return "".join(out)


def slugify(text: str) -> str:
    text = unicodedata.normalize('NFKD', text or '').encode('ascii', 'ignore').decode('ascii')
    text = re.sub(r'[^\w\s-]', '', text.lower())
    return re.sub(r'[-\s]+', '-', text).strip('-')


def make_unique_slug(title: str, post_id: int = None) -> str:
    base = (slugify(title) or 'post')[:80]
    if post_id is not None:
        return f"{base}-{post_id}"
    return base


def make_excerpt(html_content: str, length: int = 160) -> str:
    if length <= 0:
        raise ValueError(f"length must be a positive integer, got {length}")
    text = html.unescape(_strip_tags(html_content))
    text = re.sub(r'\s+', ' ', text).strip()
    if length <= 0:
        return ''
    if len(text) <= length:
        return text
    clipped = text[:length]
    if text[length] == ' ' or ' ' not in clipped:
        return clipped + '...'
    return clipped.rsplit(' ', 1)[0] + '...'


USERNAME_MAX_LENGTH = 80


def make_username(email: str, first: str, last: str, user_id: int = None) -> str:
    base = slugify(f"{first}{last}") or slugify((email or '').split('@')[0]) or 'user'
    # models.UserModel.username is String(80): keep room for the id suffix.
    suffix = str(user_id) if user_id is not None else ''
    return f"{base[:USERNAME_MAX_LENGTH - len(suffix)]}{suffix}"


def escape_like(value: str) -> str:
    """Escape LIKE wildcards so user input is matched literally."""
    return (
        (value or '')
        .replace('\\', '\\\\')
        .replace('%', '\\%')
        .replace('_', '\\_')
    )


def reading_time_minutes(html_content: str, wpm: int = 200) -> int:
    if isinstance(wpm, bool) or not isinstance(wpm, int) or wpm <= 0:
        raise ValueError(f"wpm must be a positive integer, got {wpm}")
    text = re.sub(r'\s+', ' ', html.unescape(_strip_tags(html_content or ''))).strip()
    if not text:
        return 1
    words = len(text.split())
    return max(1, (words + wpm - 1) // wpm)


def rss_text(value: str) -> str:
    """Escape ordinary RSS text after removing characters XML cannot represent."""
    return html.escape(_INVALID_XML_CHARS.sub("", value or ""))


def cdata_safe(value: str) -> str:
    """Keep user text from breaking out of an XML CDATA section and strip invalid XML control characters."""
    cleaned = _INVALID_XML_CHARS.sub("", value or "")
    return cleaned.replace(']]>', ']]]]><![CDATA[>')



def format_rss_date(value):
    """Format an optional RSS date; stored naive timestamps represent UTC."""
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return format_datetime(value.astimezone(timezone.utc), usegmt=True)
