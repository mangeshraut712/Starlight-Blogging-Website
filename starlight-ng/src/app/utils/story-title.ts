// Flask measures the trimmed title in Unicode code points. Native maxlength
// counts UTF-16 units and can silently cut off a pasted title before validation.
export function checkStoryTitle(value = '') {
  const count = Array.from(value.trim()).length;
  let error = '';
  if (!count) error = 'Please enter a title.';
  else if (count < 5) error = 'Title must be at least 5 characters long.';
  else if (count > 200) error = 'Title must be at most 200 characters long.';
  return { count, error };
}
