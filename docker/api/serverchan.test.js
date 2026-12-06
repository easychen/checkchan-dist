const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const {
    resolveServerChanUrl,
    isServerChanAppKey,
    getServerChanApplyUrl,
    redactServerChanSecret,
} = require('./serverchan');

test('resolveServerChanUrl routes Max / SC3 / Turbo and preserves case with trimming', () => {
    assert.equal(
        resolveServerChanUrl('scx-12345-AbCdEfGhIjKlMnOpQrStUvWx'),
        'https://12345.max.ft07.com/scx-12345-AbCdEfGhIjKlMnOpQrStUvWx.send',
    );
    assert.equal(
        resolveServerChanUrl('  scx-12345-AbCdEfGhIjKlMnOpQrStUvWx \n'),
        'https://12345.max.ft07.com/scx-12345-AbCdEfGhIjKlMnOpQrStUvWx.send',
    );
    assert.equal(
        resolveServerChanUrl('scx-12345678901234567890-AbC-123'),
        'https://12345678901234567890.max.ft07.com/scx-12345678901234567890-AbC-123.send',
    );
    assert.equal(
        resolveServerChanUrl('sctp12345tAbCdEf'),
        'https://12345.push.ft07.com/send/sctp12345tAbCdEf.send',
    );
    assert.equal(
        resolveServerChanUrl('  sctp12345tAbCdEf  '),
        'https://12345.push.ft07.com/send/sctp12345tAbCdEf.send',
    );
    assert.equal(
        resolveServerChanUrl('SCT12345TAbCdEf'),
        'https://sctapi.ftqq.com/SCT12345TAbCdEf.send',
    );
    assert.equal(
        resolveServerChanUrl('  SCT12345TAbCdEf\n'),
        'https://sctapi.ftqq.com/SCT12345TAbCdEf.send',
    );
});

test('resolveServerChanUrl rejects malformed, case-mismatched, or whitespace-containing keys without leaking', () => {
    const invalidKeys = [
        '',
        '   \t\n',
        'scx-0-abc',
        'scx-01-abc',
        'scx-abc-def',
        'scx-1-',
        'scx-1',
        'scx-',
        'scx-123456789012345678901-abc',
        'scx-1-a b',
        'scx-1-a\tb',
        'scx-1-a\nb',
        'SCX-12345-AbCdEf',
        'Scx-12345-AbCdEf',
        'sctp',
        'sctp12345',
        'sctp12345t',
        'sctpabc',
        'sctp123456789012345678901tAbC',
        'SCTP12345tAbCdEf',
        'SCT12345TAb Cd',
    ];

    for (const badKey of invalidKeys) {
        assert.throws(
            () => resolveServerChanUrl(badKey),
            (err) => {
                assert.ok(err instanceof Error);
                assert.doesNotMatch(err.message, /sctapi\.ftqq\.com/);
                if (badKey.trim().length > 4) {
                    assert.ok(!err.message.includes(badKey.trim()), `leaked raw key: ${err.message}`);
                }
                return true;
            },
            `expected invalid key to throw: ${JSON.stringify(badKey)}`,
        );
    }
});

test('resolveServerChanUrl percent-encodes reserved URI characters in path segment', () => {
    const key = 'scx-12345-a/b?c#d';
    assert.equal(
        resolveServerChanUrl(key),
        `https://12345.max.ft07.com/${encodeURIComponent(key)}.send`,
    );
});

test('isServerChanAppKey and getServerChanApplyUrl distinguish Max, SC3, and Turbo', () => {
    assert.equal(isServerChanAppKey('scx-12345-AbCdEf'), true);
    assert.equal(isServerChanAppKey('  scx-12345-AbCdEf  '), true);
    assert.equal(isServerChanAppKey('sctp12345tAbCdEf'), true);
    assert.equal(isServerChanAppKey('SCT12345TAbCdEf'), false);
    assert.equal(isServerChanAppKey(''), false);

    assert.equal(getServerChanApplyUrl('scx-12345-AbCdEf'), 'https://max.ft07.com?fr=ckc');
    assert.equal(getServerChanApplyUrl('sctp12345tAbCdEf'), 'https://sc3.ft07.com?fr=ckc');
    assert.equal(getServerChanApplyUrl('SCT12345TAbCdEf'), 'https://sct.ftqq.com?fr=ckc');
    assert.equal(getServerChanApplyUrl(''), 'https://sct.ftqq.com?fr=ckc');
});

test('redactServerChanSecret masks raw sendkey and push URLs', () => {
    const key = 'scx-12345-SecretToken999';
    const raw = `request to https://12345.max.ft07.com/${key}.send failed with ${key}`;
    const masked = redactServerChanSecret(raw, key);
    assert.ok(!masked.includes(key));
    assert.ok(!masked.includes('12345.max.ft07.com'));
    assert.ok(masked.includes('[REDACTED]'));
});

test('extension/src/util/ServerChan.js matches docker/api/serverchan.js behavior', async () => {
    const extModPath = path.resolve(__dirname, '../../extension/src/util/ServerChan.js');
    const ext = await import(pathToFileURL(extModPath).href);

    const validKeys = [
        'scx-12345-AbCdEfGhIjKlMnOpQrStUvWx',
        '  scx-1-a  ',
        'sctp12345tAbCdEf',
        'SCT12345TAbCdEf',
    ];
    for (const key of validKeys) {
        assert.equal(ext.resolveServerChanUrl(key), resolveServerChanUrl(key));
        assert.equal(ext.isServerChanAppKey(key), isServerChanAppKey(key));
        assert.equal(ext.getServerChanApplyUrl(key), getServerChanApplyUrl(key));
    }

    for (const bad of ['scx-0-abc', 'SCX-123-abc', 'sctp12345t', 'scx-1-a b', '']) {
        assert.throws(() => ext.resolveServerChanUrl(bad));
    }
});

test('docker/api/func.js send_notify sends Max POST without channel field and blocks invalid keys', async (t) => {
    const fs = require('node:fs');
    const dataRoot = path.resolve(__dirname, '../data');
    const createdDataRoot = !fs.existsSync(dataRoot);
    fs.mkdirSync(path.join(dataRoot, 'app_data'), { recursive: true });
    if (createdDataRoot) {
        t.after(() => fs.rmSync(dataRoot, { recursive: true, force: true }));
    }

    const requests = [];
    const server = http.createServer((req, res) => {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
            requests.push({
                method: req.method,
                url: req.url,
                headers: req.headers,
                body: Buffer.concat(chunks).toString('utf8'),
            });
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ code: 0, message: '', data: { pushid: '9001' } }));
        });
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const port = server.address().port;

    const func = require('./func');
    const seenUrls = [];
    const mockFetch = async (url, init) => {
        seenUrls.push(url);
        return fetch(`http://127.0.0.1:${port}/proxy`, {
            method: init.method,
            headers: {
                ...(typeof init.body?.getHeaders === 'function' ? init.body.getHeaders() : {}),
                'x-target-url': url,
            },
            body: typeof init.body?.getBuffer === 'function' ? init.body.getBuffer() : init.body,
        });
    };

    const maxKey = 'scx-12345-AbCdEfGhIjKlMnOpQrStUvWx';
    const maxRet = await func.send_notify('测试标题', '测试正文', maxKey, 9, '短摘要', mockFetch);
    assert.equal(maxRet.code, 0);
    assert.equal(maxRet.data.pushid, '9001');
    assert.equal(seenUrls[0], `https://12345.max.ft07.com/${maxKey}.send`);
    assert.ok(requests[0].body.includes('测试标题'));
    assert.ok(requests[0].body.includes('测试正文'));
    assert.ok(!requests[0].body.includes('name="channel"'), 'Max request must not include Turbo channel field');

    const turboKey = 'SCT12345TAbCdEf';
    const turboRet = await func.send_notify('Turbo标题', 'Turbo正文', turboKey, 9, false, mockFetch);
    assert.equal(turboRet.code, 0);
    assert.equal(seenUrls[1], `https://sctapi.ftqq.com/${turboKey}.send`);
    assert.ok(requests[1].body.includes('name="channel"'), 'Turbo request should keep channel field');

    const badCountBefore = seenUrls.length;
    const badRet = await func.send_notify('标题', '正文', 'scx-0-invalid', 9, false, mockFetch);
    assert.equal(badRet, false);
    assert.equal(seenUrls.length, badCountBefore, 'invalid key must not trigger HTTP request');
});
