/**
 * scp-free 添加条目面板
 * - 选择类型（主文档 / 叙事性文档）
 * - 从可用编号下拉选择编号，填名称
 * - 选语法（Markdown / Wikidot / HTML）并写正文
 * - 上传到文档仓库；上传后刷新列表
 */
(function () {
    'use strict';

    var overlay, panel, els = {};
    var busy = false;
    var editPath = null;   // 编辑模式下的原文件路径

    /* ================== 打开 / 关闭 ================== */

    function ensureDom() {
        if (panel) return;

        overlay = document.createElement('div');
        overlay.className = 'doc-create-overlay';
        overlay.id = 'docCreateOverlay';

        panel = document.createElement('div');
        panel.className = 'doc-create-panel';
        panel.id = 'docCreatePanel';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        panel.setAttribute('aria-hidden', 'true');
        panel.innerHTML = '' +
            '<div class="doc-create-header">' +
                '<span class="doc-create-title">添加条目</span>' +
                '<button class="doc-create-close" id="docCreateClose" type="button">✕</button>' +
            '</div>' +
            '<div class="doc-create-meta">' +
                '<label class="doc-create-field">' +
                    '<span>类型</span>' +
                    '<select id="docCreateType">' +
                        '<option value="main">主文档</option>' +
                        '<option value="story">叙事性文档</option>' +
                    '</select>' +
                '</label>' +
                '<label class="doc-create-field">' +
                    '<span>编号</span>' +
                    '<select id="docCreateNumber"></select>' +
                '</label>' +
                '<label class="doc-create-field doc-create-field--grow">' +
                    '<span>名称</span>' +
                    '<input id="docCreateName" type="text" placeholder="文档名称（列表显示用）">' +
                '</label>' +
                '<label class="doc-create-field">' +
                    '<span>语法</span>' +
                    '<select id="docCreateFormat">' +
                        '<option value="md">Markdown</option>' +
                        '<option value="wikidot">Wikidot</option>' +
                        '<option value="html">HTML</option>' +
                    '</select>' +
                '</label>' +
            '</div>' +
            '<textarea class="doc-create-textarea" id="docCreateBody" spellcheck="false" ' +
                'placeholder="在此输入正文……"></textarea>' +
            '<div class="doc-create-footer">' +
                '<span class="doc-create-status" id="docCreateStatus"></span>' +
                '<button class="doc-create-btn" id="docCreateCancel" type="button">取消</button>' +
                '<button class="doc-create-btn doc-create-btn--primary" id="docCreateSubmit" type="button">上传</button>' +
            '</div>';

        document.body.appendChild(overlay);
        document.body.appendChild(panel);

        els.type = panel.querySelector('#docCreateType');
        els.number = panel.querySelector('#docCreateNumber');
        els.name = panel.querySelector('#docCreateName');
        els.format = panel.querySelector('#docCreateFormat');
        els.body = panel.querySelector('#docCreateBody');
        els.status = panel.querySelector('#docCreateStatus');
        els.submit = panel.querySelector('#docCreateSubmit');

        panel.querySelector('#docCreateClose').addEventListener('click', close);
        panel.querySelector('#docCreateCancel').addEventListener('click', close);
        overlay.addEventListener('click', close);
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && panel.classList.contains('is-open')) close();
        });
        els.type.addEventListener('change', function () { loadNumbers(); });
        els.submit.addEventListener('click', submit);
    }

    function open(type) {
        ensureDom();
        editPath = null;
        els.type.value = (type === 'story') ? 'story' : 'main';
        els.name.value = '';
        els.body.value = '';
        els.status.textContent = '';
        els.status.className = 'doc-create-status';
        overlay.classList.add('is-open');
        panel.classList.add('is-open');
        panel.setAttribute('aria-hidden', 'false');
        loadNumbers();
        els.name.focus();
    }

    function close() {
        if (!panel) return;
        panel.classList.remove('is-open');
        overlay.classList.remove('is-open');
        panel.setAttribute('aria-hidden', 'true');
    }

    /* ================== 可用编号 ================== */

    async function loadNumbers(includeSelf) {
        var type = els.type.value === 'story' ? 'story' : 'main';
        els.number.innerHTML = '<option value="">加载中……</option>';
        try {
            var files = await window.DocumentUpload.listDir(type);
            var used = {};
            var currentNum = null;  // 编辑模式下记录当前编号

            files.forEach(function (f) {
                // 编辑模式：排除自己，只统计他人的占用
                if (editPath && f.path === editPath) {
                    var n = window.DocumentUpload.numberFromName(f.name);
                    if (n) currentNum = n;
                    return;  // 不加入 used
                }
                var n = window.DocumentUpload.numberFromName(f.name);
                if (n) used[n] = true;
            });

            var opts = [];
            for (var i = 1; i <= 999 && opts.length < 60; i++) {
                var padded = String(i).padStart(4, '0');
                if (!used[padded] && !used[String(i)]) opts.push(padded);
            }
            if (opts.length === 0) opts = ['0001'];

            // 编辑模式：如果当前编号不在可用列表里，单独加一个「当前编号」选项
            if (includeSelf && currentNum && opts.indexOf(currentNum) === -1) {
                opts.unshift(currentNum);
            }

            els.number.innerHTML = opts.map(function (n) {
                return '<option value="' + n + '">' + n + '</option>';
            }).join('');
        } catch (err) {
            els.number.innerHTML = '<option value="0001">0001</option>';
            setStatus('编号列表加载失败，请手动确认编号', true);
        }
    }

    function setStatus(text, isError) {
        els.status.textContent = text;
        els.status.className = 'doc-create-status' + (isError ? ' is-error' : '');
    }

    /* ================== 上传 ================== */

    async function submit() {
        if (busy) return;
        var type = els.type.value === 'story' ? 'story' : 'main';
        var number = els.number.value;
        var name = els.name.value.trim();
        var format = els.format.value;
        var body = els.body.value;

        if (!number) { setStatus('请选择编号', true); return; }
        if (!name) { setStatus('请填写名称', true); return; }
        if (!body.trim()) { setStatus('请填写正文', true); return; }

        busy = true;
        els.submit.disabled = true;
        setStatus('上传中……');

        try {
            if (editPath) {
                // 编辑模式：写回原路径
                await window.DocumentUpload.updatePath(editPath, {
                    title: name, number: number, format: format, type: type, content: body
                });
            } else {
                await window.DocumentUpload.upload({
                    type: type,
                    number: number,
                    authorName: name,
                    title: name,
                    format: format,
                    content: body
                });
            }
            setStatus('上传成功');
            close();
            if (typeof window.reloadDocumentLists === 'function') {
                await window.reloadDocumentLists();
            }
        } catch (err) {
            setStatus('上传失败：' + (err && err.message ? err.message : String(err)), true);
        } finally {
            busy = false;
            els.submit.disabled = false;
        }
    }

    /**
     * 编辑现有文档：加载原内容并填入面板
     */
    async function loadExisting(path, type, format) {
        editPath = path;
        els.type.value = (type === 'story') ? 'story' : 'main';
        els.format.value = (format || 'md');
        setStatus('加载中……');

        try {
            var text = await window.DocumentUpload.getText(path);
            var parsed = window.DocumentUpload.parseContent(text);
            els.name.value = parsed.meta.title || '';
            // 编辑模式：加载所有编号（包括自己的）
            await loadNumbers(true);
            els.number.value = parsed.meta.number || window.DocumentUpload.numberFromName(path.split('/').pop());
            els.format.value = parsed.meta.format || format || 'md';
            els.body.value = parsed.body;
            setStatus('编辑中：' + (parsed.meta.title || path.split('/').pop()));
        } catch (err) {
            setStatus('加载失败：' + (err && err.message ? err.message : String(err)), true);
        }
    }

    window.DocCreate = { open: open, close: close, loadExisting: loadExisting };
})();
