const SCX_SENDKEY_RE = /^scx-([1-9][0-9]{0,19})-(.+)$/;
const SCTP_SENDKEY_RE = /^sctp([0-9]{1,20})t(.+)$/;
// eslint-disable-next-line no-control-regex
const INVALID_CHAR_RE = /[\u0000-\u0020\u007f]/;

/**
 * 解析 Server酱 SendKey 对应的推送地址（对齐 serverchan-sdk 1.2.0）：
 * - Max (`scx-<uid>-<token>`，严格区分大小写): `https://<uid>.max.ft07.com/<sendkey>.send`
 * - SC3 (`sctp<uid>t<token>`，严格区分大小写): `https://<uid>.push.ft07.com/send/<sendkey>.send`
 * - Turbo (`SCT...` 等其他前缀): `https://sctapi.ftqq.com/<sendkey>.send`
 */
function resolveServerChanUrl(sendkey) {
    const key = String(sendkey == null ? '' : sendkey).trim();
    if (!key) {
        throw new Error('Server酱 SendKey 不能为空');
    }
    if (INVALID_CHAR_RE.test(key)) {
        throw new Error('Server酱 SendKey 包含非法空白或控制字符');
    }

    const encodedKey = encodeURIComponent(key);

    if (key.startsWith('scx-')) {
        const match = SCX_SENDKEY_RE.exec(key);
        if (!match) {
            throw new Error('Server酱 Max SendKey 格式无效（应为 scx-<uid>-<key>）');
        }
        return `https://${match[1]}.max.ft07.com/${encodedKey}.send`;
    }

    if (key.slice(0, 4).toLowerCase() === 'scx-') {
        throw new Error('Server酱 Max SendKey 前缀区分大小写，请使用小写 scx-');
    }

    if (key.startsWith('sctp')) {
        const match = SCTP_SENDKEY_RE.exec(key);
        if (!match) {
            throw new Error('Server酱³ SendKey 格式无效（应为 sctp<uid>t<key>）');
        }
        return `https://${match[1]}.push.ft07.com/send/${encodedKey}.send`;
    }

    if (key.slice(0, 4).toLowerCase() === 'sctp') {
        throw new Error('Server酱³ SendKey 前缀区分大小写，请使用小写 sctp');
    }

    return `https://sctapi.ftqq.com/${encodedKey}.send`;
}

function isServerChanAppKey(sendkey) {
    const key = String(sendkey == null ? '' : sendkey).trim();
    return key.startsWith('scx-') || key.startsWith('sctp');
}

function getServerChanApplyUrl(sendkey) {
    const key = String(sendkey == null ? '' : sendkey).trim();
    if (key.startsWith('scx-')) {
        return 'https://max.ft07.com?fr=ckc';
    }
    if (key.startsWith('sctp')) {
        return 'https://sc3.ft07.com?fr=ckc';
    }
    return 'https://sct.ftqq.com?fr=ckc';
}

function redactServerChanSecret(message, sendkey) {
    let text = String(message == null ? '' : message);
    const key = String(sendkey == null ? '' : sendkey).trim();
    if (key) {
        text = text.split(key).join('[REDACTED]');
        const encoded = encodeURIComponent(key);
        if (encoded !== key) {
            text = text.split(encoded).join('[REDACTED]');
        }
    }
    text = text.replace(/https?:\/\/[0-9]+\.(?:max|push)\.ft07\.com\/[^\s]+/gi, '[REDACTED_URL]');
    text = text.replace(/https?:\/\/sctapi\.ftqq\.com\/[^\s]+/gi, '[REDACTED_URL]');
    return text;
}

module.exports = {
    resolveServerChanUrl,
    isServerChanAppKey,
    getServerChanApplyUrl,
    redactServerChanSecret,
};
