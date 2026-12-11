/*
 * Ostrich Blur: detection and masking.
 *
 * Pure functions with no DOM access, so the same file runs in the page and in
 * `node tests/mask.test.js`. Nothing here touches the network or storage.
 */
(function (root) {
  'use strict';

  // Placeholder tag for each type. Tags stay in English in every language,
  // because the masked text is usually pasted somewhere else.
  const TAGS = {
    custom: 'MASK',
    secret: 'SECRET',
    email: 'EMAIL',
    id: 'ID',
    card: 'CARD',
    phone: 'PHONE',
    ip: 'IP',
  };

  // Types the user can switch on and off, in the order the page lists them.
  const TYPES = ['secret', 'email', 'phone', 'id', 'card', 'ip'];

  const digitsOf = (value) => value.replace(/\D/g, '');

  function luhn(value) {
    const digits = digitsOf(value);
    if (digits.length < 13 || digits.length > 19) return false;
    let sum = 0;
    let double = false;
    for (let i = digits.length - 1; i >= 0; i -= 1) {
      let d = digits.charCodeAt(i) - 48;
      if (double) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
      double = !double;
    }
    return sum % 10 === 0;
  }

  // Mainland China resident ID: 17 digits plus a check character.
  function chinaIdValid(value) {
    const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
    const checks = '10X98765432';
    let sum = 0;
    for (let i = 0; i < 17; i += 1) sum += (value.charCodeAt(i) - 48) * weights[i];
    return checks[sum % 11] === value[17].toUpperCase();
  }

  function phoneDigitsValid(value) {
    const n = digitsOf(value).length;
    return n >= 8 && n <= 15;
  }

  function ipv4Worth(value) {
    return value !== '127.0.0.1' && value !== '0.0.0.0';
  }

  /*
   * Rules run in this order, and an earlier rule wins when two matches overlap.
   *
   * A rule either masks the whole match, or (with `lead: true`) has the shape
   * (lead)(value): group 1 is context that stays visible and group 2 is masked.
   * Lookbehind is avoided on purpose so older Safari can still parse the file.
   */
  const RULES = [
    // --- keys and passwords ---
    { type: 'secret', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g },
    // user:password inside a URL
    { type: 'secret', lead: true, re: /([a-z][a-z0-9+.-]*:\/\/)([^\s\/:@]+:[^\s\/@]+)(?=@)/gi },
    // JSON Web Token
    { type: 'secret', lead: true, re: /(^|[^A-Za-z0-9_-])(eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})/g },
    // tokens with a well-known prefix
    {
      type: 'secret',
      lead: true,
      re: /(^|[^A-Za-z0-9_-])((?:sk-[A-Za-z0-9_-]{20,}|(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|glpat-[A-Za-z0-9_-]{20,}|A[KS]IA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35}|ya29\.[A-Za-z0-9_-]{20,}|LTAI[A-Za-z0-9]{12,20}|npm_[A-Za-z0-9]{36}))/g,
    },
    { type: 'secret', lead: true, re: /(\b(?:Bearer|Basic)\s+)([A-Za-z0-9._~+\/-]{12,}={0,2})/g },
    // password=..., "api_key": "...", 密码：...
    {
      type: 'secret',
      lead: true,
      re: /((?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|secret[_-]?key|private[_-]?key|credential|密码|口令|密钥)s?["']?\s*[:=：]\s*["']?)([^\s"',;&<>]{6,})/gi,
    },

    // --- email ---
    { type: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g },

    // --- ID numbers ---
    {
      type: 'id',
      lead: true,
      re: /(^|[^0-9A-Za-z])([1-9]\d{5}(?:18|19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[0-9Xx])(?![0-9A-Za-z])/g,
      test: chinaIdValid,
    },
    // US Social Security number
    { type: 'id', lead: true, re: /(^|[^0-9-])(\d{3}-\d{2}-\d{4})(?![0-9-])/g },

    // --- card numbers (must pass the Luhn check) ---
    { type: 'card', lead: true, re: /(^|[^0-9])([2-6]\d{3}(?:[ -]\d{4}){3}|3\d{3}[ -]\d{6}[ -]\d{5})(?![ -]?[0-9])/g, test: luhn },
    { type: 'card', lead: true, re: /(^|[^0-9])([2-6]\d{12,18})(?![0-9])/g, test: luhn },

    // --- phone numbers ---
    // mainland China mobile, with or without +86
    { type: 'phone', lead: true, re: /(^|[^0-9+])((?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4})(?![0-9])/g },
    // international, starting with +
    {
      type: 'phone',
      lead: true,
      re: /(^|[^0-9A-Za-z+])(\+[1-9]\d{0,2}[ .-]?(?:\(\d{1,4}\)|\d{1,4})(?:[ .-]?\d{2,4}){1,4})(?![0-9])/g,
      test: phoneDigitsValid,
    },
    // North America: (555) 123-4567, 555-123-4567
    { type: 'phone', lead: true, re: /(^|[^0-9.-])(\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4})(?![0-9])/g },
    // mainland China landline: 010-12345678
    { type: 'phone', lead: true, re: /(^|[^0-9-])(0\d{2,3}-\d{7,8})(?![0-9])/g },

    // --- network addresses ---
    { type: 'ip', lead: true, re: /(^|[^0-9A-Fa-f:-])((?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2})(?![0-9A-Fa-f:-])/g },
    {
      type: 'ip',
      lead: true,
      re: /(^|[^0-9A-Fa-f:.])((?:[0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}|(?:[0-9A-Fa-f]{1,4}:){1,6}(?::[0-9A-Fa-f]{1,4}){1,6}|(?:[0-9A-Fa-f]{1,4}:){1,7}:)(?![0-9A-Fa-f:])/g,
    },
    {
      type: 'ip',
      lead: true,
      re: /(^|[^0-9.])((?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})(?!\d|\.\d)/g,
      test: ipv4Worth,
    },
  ];

  function allEnabled() {
    const enabled = {};
    TYPES.forEach((type) => {
      enabled[type] = true;
    });
    return enabled;
  }

  /*
   * mask(text, options)
   *
   *   options.enabled  { secret: true, email: false, ... }   default: all on
   *   options.custom   strings the user chose to mask by hand
   *   options.ignored  exact values the user chose to keep visible
   *
   * Returns
   *   text    the masked text
   *   parts   [{ text }] and [{ type, label, value }] in order, for rendering
   *   counts  { type: number of masked spots }
   *   total   number of masked spots
   *
   * The same value always gets the same placeholder, so the masked text still
   * reads coherently.
   */
  function mask(text, options) {
    const opts = options || {};
    const enabled = opts.enabled || allEnabled();
    const ignored = new Set(opts.ignored || []);
    const custom = Array.from(new Set((opts.custom || []).filter((term) => term && term.trim())));

    const taken = new Uint8Array(text.length);
    const found = [];

    function claim(start, end, type) {
      if (end <= start) return;
      for (let i = start; i < end; i += 1) if (taken[i]) return;
      for (let i = start; i < end; i += 1) taken[i] = 1;
      found.push({ start, end, type, value: text.slice(start, end) });
    }

    // What the user marked by hand comes first, longest term first.
    custom.sort((a, b) => b.length - a.length);
    custom.forEach((term) => {
      let at = text.indexOf(term);
      while (at !== -1) {
        claim(at, at + term.length, 'custom');
        at = text.indexOf(term, at + term.length);
      }
    });

    RULES.forEach((rule) => {
      if (!enabled[rule.type]) return;
      rule.re.lastIndex = 0;
      let m = rule.re.exec(text);
      while (m) {
        const value = rule.lead ? m[2] : m[0];
        const start = rule.lead ? m.index + (m[1] ? m[1].length : 0) : m.index;
        const valid = Boolean(value) && (!rule.test || rule.test(value));
        if (valid && !ignored.has(value)) claim(start, start + value.length, rule.type);
        // After a candidate that failed its check, look again from the next
        // character, so a valid value that overlaps it is not skipped.
        if (!valid || m[0].length === 0) rule.re.lastIndex = Math.max(start, m.index) + 1;
        m = rule.re.exec(text);
      }
    });

    found.sort((a, b) => a.start - b.start);

    const numbers = {};
    const counts = {};
    const parts = [];
    let out = '';
    let at = 0;
    found.forEach((hit) => {
      if (hit.start > at) {
        const plain = text.slice(at, hit.start);
        parts.push({ text: plain });
        out += plain;
      }
      const seen = numbers[hit.type] || (numbers[hit.type] = new Map());
      if (!seen.has(hit.value)) seen.set(hit.value, seen.size + 1);
      const label = `[${TAGS[hit.type]}_${seen.get(hit.value)}]`;
      parts.push({ type: hit.type, label, value: hit.value });
      out += label;
      counts[hit.type] = (counts[hit.type] || 0) + 1;
      at = hit.end;
    });
    if (at < text.length) {
      const plain = text.slice(at);
      parts.push({ text: plain });
      out += plain;
    }

    return { text: out, parts, counts, total: found.length };
  }

  root.OSTRICH_MASK = { mask, TYPES, TAGS };
})(typeof window !== 'undefined' ? window : globalThis);
