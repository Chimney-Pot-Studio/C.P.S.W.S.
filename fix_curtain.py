import re

with open('css/style.css', 'r', encoding='utf-8') as f:
    c = f.read()

# 1. Add height: 100% to hero-overlay (after z-index: 1;)
if 'height: 100%;' not in c or 'hero-overlay' not in c:
    c = re.sub(
        r'(hero-overlay \{[^}]+?z-index: 1;)',
        r'\1\n    height: 100%;  /* 撑满父级，所有子元素绝对定位需显式高度 */',
        c
    )

# 2. Replace hero-overlay::after
old_after = '.hero-overlay::after {\n    content: "";\n    position: absolute;\n    /* \u2605 \u7528\u56fa\u5b9a\u89c6\u53e3\u5c3a\u5bf8\uff08overlay \u53ea\u6709\u5185\u5bb9\u5bbd\uff0c100% \u4e0d\u5bf9\uff09 */\n    width: 100vw;\n    height: 100vh;\n    left: 50%;\n    transform: translateX(-50%);          /* \u76f8\u5bf9\u89c6\u53e3\u5c45\u4e2d */\n    bottom: 0;                             /* \u951a\u5b9a\u5e95\u90e8 */\n    background: linear-gradient(\n        to top,\n        rgba(255,255,255,1)    0%,\n        rgba(255,255,255,0.85) 35%,\n        rgba(255,255,255,0)    60%\n    );\n    pointer-events: none;\n    z-index: 2;\n    /*\n     * \u5347\u8d77\u903b\u8f91\uff08\u9636\u6bb5\u4e00\uff09\uff1a\n     *   inset(100vh 0 0 0) = \u5b8c\u5168\u85cf\u5728\u89c6\u53e3\u4e0b\u65b9\n     *   inset(0 0 0 0)     = \u5b8c\u5168\u5347\u8d77\uff0c\u8986\u76d6\u6574\u4e2a\u89c6\u53e3\n     * \u7528 vh \u800c\u975e % \u786e\u4fdd\u662f\"\u89c6\u53e3\u9ad8\u5ea6\"\u800c\u975e\"\u5143\u7d20\u9ad8\u5ea6\"\n     */\n    clip-path: inset(calc(var(--curtain-rise, 100vh)) 0 0 0);\n}'

new_after = '.hero-overlay::after {\n    content: "";\n    position: absolute;\n    /* 撑满 overlay（左=0\u2192\u53f3=100%\uff0c\u7528 vh \u63a7\u5236\u9ad8\u5ea6\u8986\u76d6\u89c6\u53e3\uff09 */\n    width: 100%;\n    height: 100vh;\n    left: 0;\n    bottom: 0;\n    background: linear-gradient(\n        to top,\n        rgba(255,255,255,1)    0%,\n        rgba(255,255,255,0.85) 35%,\n        rgba(255,255,255,0)    60%\n    );\n    pointer-events: none;\n    z-index: 2;\n    /* \u521d\u59cb\uff1atop\u9690\u85cf 100vh \u5373\u5b8c\u5168\u4e0d\u53ef\u89c1 */\n    clip-path: inset(100vh 0 0 0);\n}'

c = c.replace(old_after, new_after)

with open('css/style.css', 'w', encoding='utf-8') as f:
    f.write(c)

print('done')
