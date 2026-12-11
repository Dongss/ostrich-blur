/*
 * Run with: node tests/mask.test.js
 *
 * Every sample value here is made up. Token-like samples are assembled from
 * pieces at run time so that no secret scanner mistakes them for real ones.
 */
'use strict';

require('../mask.js');
const { mask } = globalThis.OSTRICH_MASK;

let failed = 0;
let passed = 0;

function check(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    passed += 1;
  } else {
    failed += 1;
    console.log(`FAIL ${name}\n  expected ${e}\n  actual   ${a}`);
  }
}

const out = (text, options) => mask(text, options).text;
const rep = (s, n) => s.repeat(n);

// --- email ---
check('email', out('mail zhang.san@example.com now'), 'mail [EMAIL_1] now');
check('email at end of sentence', out('Ask li@example.org.'), 'Ask [EMAIL_1].');
check('same email, same placeholder', out('a@example.com b@example.com a@example.com'), '[EMAIL_1] [EMAIL_2] [EMAIL_1]');

// --- phone ---
check('china mobile', out('手机 13800138000。'), '手机 [PHONE_1]。');
check('china mobile +86', out('tel:+86 138-0013-8000'), 'tel:[PHONE_1]');
check('two mobiles, comma', out('13800138000,13900139000'), '[PHONE_1],[PHONE_2]');
check('international', out('call +44 20 7946 0958 today'), 'call [PHONE_1] today');
check('north america', out('call (555) 123-4567 or 555-123-4567'), 'call [PHONE_1] or [PHONE_2]');
check('china landline', out('座机 010-62345678'), '座机 [PHONE_1]');
check('not a phone: order number', out('order 123456789012'), 'order 123456789012');
check('not a phone: date and time', out('2026-03-02 10:14:07'), '2026-03-02 10:14:07');

// --- ID numbers ---
check('china id', out('身份证 11010519491231002X'), '身份证 [ID_1]');
check('china id, bad checksum', out('编号 110105194912310021'), '编号 110105194912310021');
check('us ssn', out('SSN 078-05-1120'), 'SSN [ID_1]');

// --- cards ---
check('card with spaces', out('card 4111 1111 1111 1111 ok'), 'card [CARD_1] ok');
check('card plain', out('card=4111111111111111'), 'card=[CARD_1]');
check('card fails luhn', out('card 4111 1111 1111 1112'), 'card 4111 1111 1111 1112');
check('long number that is not a card', out('ts 1765432109876'), 'ts 1765432109876');

// --- network addresses ---
check('ipv4', out('from 203.0.113.7.'), 'from [IP_1].');
check('ipv4 with port', out('10.0.3.12:5432'), '[IP_1]:5432');
check('localhost stays', out('listen 127.0.0.1:8080'), 'listen 127.0.0.1:8080');
check('not an ip: big octet', out('Chrome/120.0.6099.71'), 'Chrome/120.0.6099.71');
check('ipv6', out('addr fe80::1ff:fe23:4567:890a up'), 'addr [IP_1] up');
check('mac', out('ether 3c:22:fb:1a:9e:04'), 'ether [IP_1]');
check('time is not ipv6', out('at 10:14:07 sharp'), 'at 10:14:07 sharp');

// --- keys and passwords ---
const ghToken = 'gh' + 'p_' + rep('a1B2', 9);
check('github token', out(`token ${ghToken}`), 'token [SECRET_1]');
const skToken = 's' + 'k-' + rep('x9', 12);
check('sk- token', out(`key: ${skToken}`), 'key: [SECRET_1]');
const awsKey = 'AK' + 'IA' + rep('Q', 16);
check('aws access key id', out(`id ${awsKey}`), 'id [SECRET_1]');
const jwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTYifQ', rep('Zm9v', 6)].join('.');
check('jwt', out(`jwt=${jwt};`), 'jwt=[SECRET_1];');
check('bearer', out('Authorization: Bearer abcDEF123456ghiJKL'), 'Authorization: Bearer [SECRET_1]');
check('password=value', out('password=hunter2-not-real'), 'password=[SECRET_1]');
check('json api key', out('{"api_key": "abcd1234efgh"}'), '{"api_key": "[SECRET_1]"}');
check('chinese label', out('密码：Qwer!2345'), '密码：[SECRET_1]');
check('url credentials', out('postgres://admin:S3cretPass@10.0.3.12:5432/orders'), 'postgres://[SECRET_1]@[IP_1]:5432/orders');
check('short value stays', out('max_tokens=1000'), 'max_tokens=1000');
const pem = ['-----BEGIN RSA ' + 'PRIVATE KEY-----', 'MIIBOgIBAAJBAK', '-----END RSA ' + 'PRIVATE KEY-----'].join('\n');
check('pem block', out(`key:\n${pem}\ndone`), 'key:\n[SECRET_1]\ndone');

// --- options ---
check('type switched off', out('a@example.com 13800138000', { enabled: { phone: true } }), 'a@example.com [PHONE_1]');
check('custom term', out('张三 called, 张三 left', { custom: ['张三'] }), '[MASK_1] called, [MASK_1] left');
check('custom beats rules', out('a@example.com', { custom: ['a@example'] }), '[MASK_1].com');
check('ignored value stays', out('a@example.com b@example.com', { ignored: ['a@example.com'] }), 'a@example.com [EMAIL_1]');
check('empty custom ignored', out('abc', { custom: ['', '  '] }), 'abc');

// --- result shape ---
const result = mask('a@example.com and 13800138000 and a@example.com');
check('counts', result.counts, { email: 2, phone: 1 });
check('total', result.total, 3);
check('parts', result.parts.map((p) => p.label || p.text), ['[EMAIL_1]', ' and ', '[PHONE_1]', ' and ', '[EMAIL_1]']);
check('empty text', mask(''), { text: '', parts: [], counts: {}, total: 0 });
check('nothing found', mask('hello world').text, 'hello world');

// --- speed on a large input ---
const big = rep('2026-03-02 10:14:07 INFO user li@example.com from 203.0.113.7 ok\n', 20000);
const started = Date.now();
const bigResult = mask(big);
const took = Date.now() - started;
check('large input total', bigResult.total, 40000);
console.log(`large input: ${big.length} characters in ${took} ms`);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
