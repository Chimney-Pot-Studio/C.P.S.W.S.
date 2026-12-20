// 构建时注入：把明文 PAT 混淆后写入 obfuscated-pat.js
// 用法：node scripts/build-pat.js <pat-file-path>
//       → 覆盖 js/obfuscated-pat.js（不含明文）

const fs = require('fs');
const path = require('path');

const patFile = process.argv[2];
if (!patFile) {
    console.error('Usage: node scripts/build-pat.js <pat-file-path>');
    process.exit(1);
}

const pat = fs.readFileSync(patFile, 'utf8').trim();
if (pat.length < 10) {
    console.error('PAT file too short');
    process.exit(1);
}

// 拆成 4 段，每段异或 KEY（0xA5），输出 JSON 数组
const KEY = 0xA5;
const chunkSize = Math.ceil(pat.length / 4);
const chunks = [];
for (let i = 0; i < pat.length; i += chunkSize) {
    const seg = pat.slice(i, i + chunkSize);
    const arr = [];
    for (let j = 0; j < seg.length; j++) {
        arr.push(seg.charCodeAt(j) ^ KEY);
    }
    chunks.push(arr);
}

const out = `// 混淆 PAT 模块 — 由 scripts/build-pat.js 生成
// 不含明文 PAT，运行时才解密
(function () {
    'use strict';
    var KEY = ${KEY};
    var CHUNKS = ${JSON.stringify(chunks)};

    function reassemble() {
        var s = '';
        for (var i = 0; i < CHUNKS.length; i++) {
            var chunk = CHUNKS[i];
            for (var j = 0; j < chunk.length; j++) {
                s += String.fromCharCode(chunk[j] ^ KEY);
            }
        }
        return s;
    }

    window.PAT = reassemble();
    window.PAT_READY = true;
})();
`;

const target = path.join(__dirname, '..', 'js', 'obfuscated-pat.js');
fs.writeFileSync(target, out, 'utf8');
console.log('obfuscated-pat.js 生成完成，PAT 长度:', pat.length);
