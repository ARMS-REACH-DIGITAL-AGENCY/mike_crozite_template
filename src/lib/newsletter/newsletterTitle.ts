// Every headline word starts with a capital letter (Pete, Dec 1-2 2026), "Vs." included:
// no headline word starts lowercase. Inside a name tag only its words change, never its
// identity. An apostrophe inside a word (1's, O'Brien's) leaves the next letter alone; only an
// opening quote starts a word.
export function titleCase(text: string): string {
  const cap = (t: string) => t.replace(/(^|[\s(“"‘/-]|(?:^|\s)')([a-z])/g, (_m, a: string, c: string) => a + c.toUpperCase());
  return text.split(/(\[\[[^\]]*\]\])/).map((part) => part.startsWith('[[') ? part.replace(/\|([^\]]*)\]\]$/, (_m, label: string) => '|' + cap(label) + ']]') : cap(part)).join('');
}
