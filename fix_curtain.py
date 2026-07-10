# -*- coding: utf-8 -*-
import re

# Read all files
with open('index.html', 'r', encoding='utf-8') as f:
    html = f.read()
with open('css/style.css', 'r', encoding='utf-8') as f:
    css = f.read()
with open('js/main.js', 'r', encoding='utf-8') as f:
    js = f.read()

# 1. Add curtain element to index.html
if '<div id="curtain">' not in html:
    html = html.replace('</body>', '    <div id="curtain"></div>\n\n</body>')
    print("1. Added curtain element to index.html")
else:
    print("1. Curtain element already exists")

# 2. Add curtain CSS at end of style.css
curtain_css = '''
/* ============================================================
   幕布 - 欢迎页切出过渡
   ============================================================
   作用：第一次向下滚动时，白色幕布从底部升起覆盖全屏
   然后渐变消散，同时页面跳转到画廊区
   ============================================================ */
#curtain {
    position: fixed;
    left: 0;
    top: 0;
    width: 100vw;
    height: 100vh;
    background: #ffffff;
    z-index: 999999;
    pointer-events: none;
    display: none;
    will-change: transform;
}
'''

if '#curtain' not in css:
    css += curtain_css
    print("2. Added curtain CSS")
else:
    print("2. Curtain CSS already exists")

# 3. Replace old curtain JS with new code
if '/* 欢迎页切出幕布动画' in js:
    print("3. New curtain code already exists, skipping")
else:
    # Find the commented-out block
    start_sig = '//        欢迎页切出幕布'
    start_idx = js.find(start_sig)
    
    if start_idx < 0:
        start_sig = 'if (CState ==='
        start_idx = js.find('if (CState ===')
        if start_idx >= 0:
            print("3. Found new-style code, checking...")
        else:
            print("3. No old curtain code found, appending at end")
            start_idx = len(js)
    else:
        print("3. Found old curtain code start at position", start_idx)
    
    if start_idx >= 0 and '/* 欢迎页切出幕布动画' not in js:
        # Find the end of the old block - look for })(); after start
        end_marker = '})();'
        end_idx = js.find(end_marker, start_idx)
        
        if end_idx >= 0:
            # Find the newline before })();
            nl = js.rfind('\n', 0, end_idx - 1)
            nl2 = js.rfind('\n', 0, nl - 1)
            
            # Check if the last line before })(); is commented curtain code
            last_line = js[nl2:end_idx].strip()
            if 'setTimeout' in last_line or 'updateCurtain' in last_line:
                new_js = '''    /* ==========================================================
       欢迎页切出幕布动画
       ==========================================================
       逻辑：
       ① 第一次向下滚动 → 阻止页面滚动，白色幕布从底部升起
       ② 幕布覆盖全屏后继续上升，同步渐变消散（上淡中浓下淡）
       ③ 幕布背后同步滚动到 gallery
       ④ 中途任何滚动 → 停止动画，直接跳转 gallery
       ========================================================== */
    var curtain = document.getElementById('curtain');
    var CState = 'idle'; // idle | animating | done
    var curtainTimer = null;

    function isHeroInView() {
        var h = document.querySelector('.hero');
        var r = h.getBoundingClientRect();
        return r.top < 100 && r.bottom > 0 && r.top >= -50;
    }

    function fastJumpToGallery() {
        var g = document.querySelector('.gallery-wrapper');
        if (g) {
            window.scrollTo({ top: g.offsetTop, behavior: 'instant' });
        }
    }

    function abortCurtain() {
        if (CState !== 'animating') return;
        CState = 'done';
        if (curtainTimer) clearTimeout(curtainTimer);
        curtainTimer = null;
        curtain.style.display = 'none';
        curtain.style.transform = '';
        curtain.style.transition = 'none';
        curtain.style.background = '#ffffff';
        fastJumpToGallery();
    }

    function completeCurtain() {
        if (CState !== 'animating') return;
        CState = 'done';
        curtainTimer = null;
        curtain.style.display = 'none';
        curtain.style.transform = '';
        curtain.style.transition = 'none';
        curtain.style.background = '#ffffff';
        fastJumpToGallery();
    }

    function startCurtain() {
        if (CState !== 'idle') return;
        CState = 'animating';

        // Phase 1: 白色从底部升起覆盖全屏（~1s）
        curtain.style.display = 'block';
        curtain.style.transition = 'none';
        curtain.style.transform = 'translateY(100vh)';
        curtain.style.background = '#ffffff';
        requestAnimationFrame(function () {
            curtain.style.transition = 'transform 1s cubic-bezier(0.4, 0, 0.2, 1)';
            curtain.style.transform = 'translateY(0)';
        });

        // Phase 2: 幕布继续上升 + 渐变消散，同时幕后滚动
        curtainTimer = setTimeout(function () {
            // 幕后同步滚动到 gallery
            var g = document.querySelector('.gallery-wrapper');
            if (g) {
                window.scrollTo({ top: g.offsetTop, behavior: 'instant' });
            }
            // 幕布改为渐变继续上升
            curtain.style.background = 'linear-gradient(to bottom, transparent 0%, white 20%, white 80%, transparent 100%)';
            curtain.style.transition = 'transform 1.3s ease-in';
            curtain.style.transform = 'translateY(-100vh)';
        }, 1000);

        // 完成
        curtainTimer = setTimeout(completeCurtain, 2300);
    }

    // 桌面端：wheel 事件拦截第一次滚动
    window.addEventListener('wheel', function (e) {
        if (CState === 'done') return;
        if (CState === 'animating') {
            abortCurtain();
            return;
        }
        // 仅拦截向下滚动 + hero 在视口
        if (e.deltaY > 0 && isHeroInView()) {
            e.preventDefault();
            startCurtain();
        }
    }, { passive: false });

    // 移动端触摸
    var touchStartY = 0;
    window.addEventListener('touchstart', function (e) {
        touchStartY = e.touches[0].clientY;
    }, { passive: true });
    window.addEventListener('touchmove', function (e) {
        if (CState === 'done') return;
        if (CState === 'animating') {
            abortCurtain();
            return;
        }
        var dy = touchStartY - e.touches[0].clientY;
        if (dy > 20 && isHeroInView()) {
            e.preventDefault();
            startCurtain();
        }
    }, { passive: false });

    // 滚动事件：动画期间被触发则中止
    window.addEventListener('scroll', function () {
        if (CState === 'animating') {
            abortCurtain();
        }
    }, { passive: true });
'''
                
                # Replace from start of old commented block to just before })();
                js = js[:start_idx] + new_js + '\n' + js[end_idx:]
                print("3. Replaced old curtain JS with new animation code")
            else:
                print("3. Last line before })(); is:", repr(last_line))
                print("3. Does not seem to be curtain code, not replacing")
        else:
            # No })(); found, append before it
            end_idx = js.rfind(end_marker)
            if end_idx >= 0:
                js = js[:end_idx] + new_js + '\n' + js[end_idx:]
                print("3. Appended new curtain code")
            else:
                print("3. ERROR: Could not find })();")

with open('index.html', 'w', encoding='utf-8') as f:
    f.write(html)
with open('css/style.css', 'w', encoding='utf-8') as f:
    f.write(css)
with open('js/main.js', 'w', encoding='utf-8') as f:
    f.write(js)

print('\nAll done!')
