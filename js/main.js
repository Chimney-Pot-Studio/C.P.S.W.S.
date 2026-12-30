/**
 * ============================================================
 *  主脚本 - 滚动翻页画廊
 * ============================================================
 *
 *  你需要修改的内容全部在下方「配置区」中，按 ★ 标记找到对应位置
 *  除配置区外，其他代码一般不需要修改
 *
 * ============================================================
 */

(function () {

    /* ==========================================================
       刷新/打开一律回到欢迎页顶部
       —— 禁用浏览器默认的滚动位置恢复，否则刷新后会停在画廊位置
       ========================================================== */
    if ('scrollRestoration' in history) {
        history.scrollRestoration = 'manual';
    }
    // 兜底：脚本加载时立即把页面拉到顶部（无动画，避免闪跳）
    window.scrollTo(0, 0);

    /* ==========================================================
       ★ 配置区 —— 从这里开始改
       ========================================================== */

    /* 1. intros 数组：定义滚动翻页要展示的介绍语
          - kicker  : 小标语（卡片上方的大写引导词）
          - caption : 图片标题（底部字幕，保留原字段名）
          - body    : 介绍语正文

          示例：
            { kicker: 'C.P.S.', caption: '理念', body: '我们相信工具应当服务创作。' }

       ========================================================== */
    /* ★ 只启用两页；其余页尚未完成，先注释掉
       需要启用时，取消对应条目注释即可 */
    const intros = [
        {
            /* 第一页：自身介绍 —— 显示左上角 Logo + 三个关键词 + 待填桩
               （body 留空：文案由 HTML 的 .intro-brand / .intro-notes 提供） */
            kicker: '',
            caption: '创新 · 易用 · 高效',
            body: '',
            layout: 'brand'
        },
        {
            /* 第二页：引导到 scp-free —— 介绍语 + 淡入的跳转按钮 */
            kicker: 'SCP-FREE',
            caption: '去写点什么',
            body: '想要自由发挥您的想象力写一些志怪文章，亦或想要抒发自己的感情，请到 scp-free。',
            layout: 'copy',
            cta: { text: '进入 SCP-FREE', href: './scp-free/index.html' }
        }
        /* —— 以下页面尚未完成，暂时停用 ——
        {
            kicker: 'C.P.S.',
            caption: '方向',
            body: '我们做轻量、专注、不打扰的写作与阅读工具，去掉一切与创作无关的噪音。'
        },
        {
            kicker: 'C.P.S.',
            caption: '工程',
            body: '同样一套手工打磨的渲染与排版内核，支撑起从桌面到移动端的一致的阅读体验。'
        },
        {
            kicker: 'C.P.S.',
            caption: '承诺',
            body: '没有弹窗，没有追踪，没有为了留存而设计的陷阱。打开就能写，关掉也不会有负担。'
        }
        */
    ];

    /* ★ 可扩展：想增加更多介绍页？按下面格式继续加即可
    { kicker: 'C.P.S.', caption: '新的一页', body: '……' },
    */

    /* ==========================================================
       ★ 参数区 —— 按需调整
       ========================================================== */

    /* fadeDuration : 图片切换时的淡入淡出时长（毫秒）
                      当前 300 = 0.3 秒，可改为 500、800 等 */
    const fadeDuration = 300;     // ★ 淡入淡出时长（ms）

    /* scrollLockTime : 滚动防抖间隔（毫秒）
                        防止一次滚轮触发多次切换
                        当前 800ms，可改大/改小 */
    const scrollLockTime = 800;  // ★ 滚动防抖间隔（ms）

    /* ==========================================================
       以下为内部逻辑，一般不需要修改
       ========================================================== */

    const totalIntros = intros.length;
    const totalImages = totalIntros;

    // DOM 元素引用（介绍语卡片）
    const introCard     = document.getElementById('dynamicImage');
    const introKicker   = document.getElementById('introKicker');
    const introBody     = document.getElementById('introBody');
    const introCta      = document.getElementById('introCta');
    const introBrand    = document.querySelector('.intro-brand');
    const introNotes    = document.querySelector('.intro-notes');
    const introKeywords = document.querySelector('.intro-keywords');
    const introCopy     = document.querySelector('.intro-copy');
    const imageStage     = document.querySelector('.image-stage');
    const captionElement = document.getElementById('imageCaption');
    const progressFill  = document.getElementById('progressFill');
    const imageCounter  = document.getElementById('imageCounter');
    const galleryHint   = document.getElementById('galleryHint');
    const galleryWrapper = document.querySelector('.gallery-wrapper');

    // 状态变量
    let currentIndex = 0;

    /* ==========================================================
       函数：预加载所有图片
       ==========================================================
       作用：提前加载图片到浏览器缓存，切换时无等待
       无需修改
       ========================================================== */
    /* ==========================================================
       函数：切换展示页背景主题
       - 'dark'  → 黑底（第一页）
       - 'light' → 白底（第二页）
       配合 CSS .theme-dark / .theme-light 与 0.6s 过渡
       ========================================================== */
    function applyStageTheme(theme) {
        if (!imageStage) return;
        imageStage.classList.remove('theme-dark', 'theme-light');
        imageStage.classList.add(theme === 'dark' ? 'theme-dark' : 'theme-light');
    }

    function preloadImages() {
        // 已改为介绍语，无需预加载图片；保留以维持调用处不变
    }

    /* ==========================================================
       ★ 函数：切换图片
       ==========================================================
       调用方式：updateImage(索引号)
       例如：updateImage(0) → 显示第一张图

       如需修改切换动画效果，看下方注释的 ★ 标记位置
       ========================================================== */
    function updateImage(index) {
        // 索引未变则不重复执行
        if (index === currentIndex) return;
        if (index < 0 || index >= totalImages) return;

        currentIndex = index;

        // ★ 淡出阶段 —— 与原来的图片切换完全一致
        introCard.style.opacity = '0';
        introCard.style.transform = 'scale(1.02)';

        // 延时后更换内容并淡入
        setTimeout(function () {
            var item = intros[index];

            // 布局切换：brand = 自身介绍页；copy = 介绍语 + 按钮页
            var isBrand = (item.layout === 'brand' || (!item.body && !item.kicker));
            applyStageTheme(isBrand ? 'dark' : 'light');
            if (introBrand) introBrand.hidden = !isBrand;
            if (introNotes) introNotes.hidden = !isBrand;
            if (introKeywords) introKeywords.hidden = !isBrand;   /* 关键词只属于第一页 */
            if (introCopy)  introCopy.hidden  = isBrand;

            // 介绍语内容
            introKicker.textContent = item.kicker || '';
            introBody.textContent   = item.body || '';
            captionElement.textContent = item.caption;

            // 跳转按钮：仅 copy 布局且配置了 cta 时显示
            if (introCta) {
                if (!isBrand && item.cta && item.cta.href) {
                    introCta.href = item.cta.href;
                    introCta.textContent = item.cta.text || '了解更多';
                    introCta.hidden = false;
                    introCta.classList.add('is-visible');   // 触发 CSS 淡入
                } else {
                    introCta.hidden = true;
                    introCta.classList.remove('is-visible');
                }
            }

            // ★ 淡入阶段 —— 与原来的图片切换完全一致
            introCard.style.opacity = '1';
            introCard.style.transform = 'scale(1)';

            // 更新进度条和计数器
            updateProgressUI(index);
        }, fadeDuration);
    }

    /* ==========================================================
       函数：更新进度条和计数器
       ==========================================================
       根据当前图片索引，更新底部进度条宽度和"X / N"文字
       无需修改
       ========================================================== */
    function updateProgressUI(index) {
        var progress = (index / (totalImages - 1)) * 100;
        progressFill.style.width = progress + '%';
        imageCounter.textContent = (index + 1) + ' / ' + totalImages;
    }

    /* ==========================================================
       ★ 核心函数：根据滚动位置计算当前应显示第几张图
       ==========================================================
       原理：
       1. 获取 .gallery-wrapper 距离视口顶部的距离
       2. 计算总共可滚动距离 = wrapper高度 - 视口高度
       3. 进度 = 已滚动距离 / 总可滚动距离 （范围 0 ~ 1）
       4. 图片索引 = 进度 × 图片总数（取整）

       一般不需要修改，除非你想改变滚动映射逻辑
       ========================================================== */
    function calculateIndexFromScroll() {
        var wrapperRect = galleryWrapper.getBoundingClientRect();
        var windowHeight = window.innerHeight;
        var wrapperHeight = wrapperRect.height;

        // 可滚动的总距离
        var scrollableDistance = wrapperHeight - windowHeight;
        if (scrollableDistance <= 0) return 0;

        // 已滚动的距离
        var scrolled = Math.max(0, Math.min(scrollableDistance, -wrapperRect.top));

        // 进度 0 ~ 1
        var progress = scrolled / scrollableDistance;
        if (progress < 0) progress = 0;
        if (progress > 1) progress = 1;

        // 映射为图片索引
        var index = Math.floor(progress * totalImages);

        return Math.max(0, Math.min(totalImages - 1, index));
    }

    /* ==========================================================
       滚动事件处理
       ==========================================================
       使用 requestAnimationFrame 做节流，保证流畅
       无需修改
       ========================================================== */
    var ticking = false;

    function handleScroll() {
        if (!ticking) {
            window.requestAnimationFrame(function () {
                var targetIndex = calculateIndexFromScroll();

                if (targetIndex !== currentIndex) {
                    updateImage(targetIndex);
                }

                // 滚动到接近末尾时淡出提示文字
                var wrapperRect = galleryWrapper.getBoundingClientRect();
                var progress = Math.max(
                    0,
                    Math.min(1, -wrapperRect.top / (wrapperRect.height - window.innerHeight))
                );

                if (progress > 0.9) {
                    galleryHint.style.opacity = '0';
                } else {
                    galleryHint.style.opacity = '0.7';
                }

                ticking = false;
            });
            ticking = true;
        }
    }

    /* ==========================================================
       新增：导航栏按钮文字颜色自动采样功能
       ========================================================== */

    // 采样阈值：亮度值小于此值认为是暗背景
    const DARK_THRESHOLD = 128;

    // 防抖定时器
    var resizeTimer = null;

    // 绘制图片时使用 object-fit: cover 的等效函数
    function drawImageCover(ctx, img, x, y, width, height) {
        // 计算缩放比例以覆盖目标区域
        var scaleX = width / img.width;
        var scaleY = height / img.height;
        var scale = Math.max(scaleX, scaleY);
        var scaledWidth = img.width * scale;
        var scaledHeight = img.height * scale;

        // 计算左上角坐标，使图片居中
        var offsetX = (width - scaledWidth) / 2;
        var offsetY = (height - scaledHeight) / 2;

        ctx.drawImage(img, offsetX, offsetY, scaledWidth, scaledHeight);
    }

    // 采样导航栏背后的 hero 图片颜色并更新按钮文字颜色
    function sampleNavBarBackground() {
        var heroImg = document.querySelector('.hero-bg img');
        if (!heroImg) {
            console.warn('Hero background image not found');
            return;
        }

        // 等待图片加载完成
        if (!heroImg.complete) {
            return new Promise(function (resolve) {
                heroImg.onload = resolve;
                heroImg.onerror = function () {
                    console.error('Failed to load hero background image');
                    resolve();
                };
            }).then(function () {
                return sampleNavBarBackground(); // 重新调用以处理加载后的图片
            });
        }

        var navBarEl = document.querySelector('.top-nav');
        if (!navBarEl) {
            console.warn('Nav bar element not found');
            return;
        }

        // 获取导航栏高度（像素）
        var navBarHeightPx = parseFloat(getComputedStyle(navBarEl).height);
        var vw = window.innerWidth;
        var vh = window.innerHeight;

        // 创建离屏 canvas，大小为视口尺寸（为了正确应用 object-fit: cover）
        var canvas = document.createElement('canvas');
        canvas.width = vw;
        canvas.height = vh;
        var ctx = canvas.getContext('2d');

        // 使用 object-fit: cover 绘制 hero 图片
        drawImageCover(ctx, heroImg, 0, 0, vw, vh);

        // 读取导航栏区域（顶部 navBarHeightPx 行）的像素数据
        var imageData = ctx.getImageData(0, 0, vw, navBarHeightPx);
        var data = imageData.data;
        var sum = 0;
        var count = 0;

        for (var i = 0; i < data.length; i += 4) {
            var r = data[i];
            var g = data[i+1];
            var b = data[i+2];
            // 使用感光度公式计算亮度
            var y = 0.299 * r + 0.587 * g + 0.114 * b;
            sum += y;
            count++;
        }

        var avgLuminance = sum / count;
        var isDark = avgLuminance < DARK_THRESHOLD;

        // 更新所有导航按钮的颜色类
        var navButtons = document.querySelectorAll('.nav-btn');
        navButtons.forEach(function (btn) {
            btn.classList.remove('nav-btn--dark', 'nav-btn--light');
            if (isDark) {
                btn.classList.add('nav-btn--dark');
            } else {
                btn.classList.add('nav-btn--light');
            }
        });

        // 清理 canvas
        canvas = null;
    }

    /* 六边形尺寸辅助：已移除（SVG 自带宽高比，无需 JS 干预） */

    /* ==========================================================
       左侧抽屉：点击六边形 / C.P.S. 展开，点空白处/遮罩/ESC 收起
       ========================================================== */
    function initNavDrawer() {
        var trigger = document.getElementById('navLogoTrigger');
        var drawer = document.getElementById('navDrawer');
        var overlay = document.getElementById('navDrawerOverlay');
        var closeBtn = document.getElementById('navDrawerClose');
        if (!trigger || !drawer || !overlay) return;

        function open() {
            drawer.classList.add('is-open');
            overlay.classList.add('is-open');
            trigger.setAttribute('aria-expanded', 'true');
            drawer.setAttribute('aria-hidden', 'false');
        }

        function close() {
            drawer.classList.remove('is-open');
            overlay.classList.remove('is-open');
            trigger.setAttribute('aria-expanded', 'false');
            drawer.setAttribute('aria-hidden', 'true');
        }

        // 六边形 / C.P.S. 点击 + 键盘回车/空格
        trigger.addEventListener('click', function (e) {
            e.stopPropagation();
            if (drawer.classList.contains('is-open')) close(); else open();
        });
        trigger.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                if (drawer.classList.contains('is-open')) close(); else open();
            }
        });

        // 关闭按钮
        if (closeBtn) {
            closeBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                close();
            });
        }

        // ★ 点击空白处（遮罩）收起
        overlay.addEventListener('click', close);

        // 抽屉内点击不关闭（点条目跳转除外）
        drawer.addEventListener('click', function (e) {
            e.stopPropagation();
        });

        // ESC 关闭
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && drawer.classList.contains('is-open')) close();
        });
    }

    /* ==========================================================
       产品按钮下拉：点击切换，点外部/ESC 关闭
       ========================================================== */
    function initNavDropdown() {
        // 所有带下拉的产品/下载按钮
        var btnIds = ['navProductBtn', 'navDownloadBtn'];
        var allItems = [];

        // 先收集所有下拉项，供互斥使用
        btnIds.forEach(function (id) {
            var btn = document.getElementById(id);
            var item = btn ? btn.closest('.nav-item--dropdown') : null;
            if (btn && item) allItems.push({ btn: btn, item: item });
        });

        // 关闭除 keep 之外的所有下拉
        function closeOthers(keep) {
            allItems.forEach(function (pair) {
                if (pair.item === keep) return;
                pair.item.classList.remove('is-open');
                pair.btn.setAttribute('aria-expanded', 'false');
            });
        }

        allItems.forEach(function (pair) {
            var btn = pair.btn;
            var item = pair.item;

            // 点击切换（同时收起其他下拉，保证互斥）
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                var open = item.classList.toggle('is-open');
                btn.setAttribute('aria-expanded', open ? 'true' : 'false');
                if (open) closeOthers(item);
            });

            // 点击框内链接（产品页跳转）后收起
            var link = item.querySelector('.nav-dropdown-link');
            if (link) {
                link.addEventListener('click', function () {
                    item.classList.remove('is-open');
                    btn.setAttribute('aria-expanded', 'false');
                });
            }

            // 下载链接不关闭下拉（方便连续下载）
            item.querySelectorAll('.nav-drawer-release-download').forEach(function (dl) {
                // 点击单独下载不收起
            });

            // 点击外部关闭
            document.addEventListener('click', function (e) {
                if (!item.contains(e.target)) {
                    item.classList.remove('is-open');
                    btn.setAttribute('aria-expanded', 'false');
                }
            });

            // ESC 关闭
            document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape') {
                    item.classList.remove('is-open');
                    btn.setAttribute('aria-expanded', 'false');
                }
            });
        });
    }

    // 初始化采样功能
    function initNavColorSampling() {
        // 页面加载时采样一次
        sampleNavBarBackground();

        // 窗口resize时重新采样（加防抖）
        window.addEventListener('resize', function () {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(function () {
                sampleNavBarBackground();
            }, 200);
        });

        // 如果 hero 图片后来发生变化（例如单页应用），也可以重新采样
        // 这里我们监听图片的load和error事件以确保在图片重新加载后更新
        var heroImg = document.querySelector('.hero-bg img');
        if (heroImg) {
            heroImg.addEventListener('load', function () {
                sampleNavBarBackground();
            });
            heroImg.addEventListener('error', function () {
                console.error('Hero background image failed to load');
            });
        }
    }

    /* ==========================================================
       初始化
       ==========================================================
       1. 预加载图片
       2. 设置初始图片和 UI
       3. 绑定滚动事件
       4. 初始化导航栏颜色采样
       无需修改
       ========================================================== */
    function init() {
        preloadImages();
        updateProgressUI(0);

        var first = intros[0];
        var firstIsBrand = (first.layout === 'brand' || (!first.body && !first.kicker));
        applyStageTheme(firstIsBrand ? 'dark' : 'light');
        if (introBrand) introBrand.hidden = !firstIsBrand;
        if (introNotes) introNotes.hidden = !firstIsBrand;
        if (introKeywords) introKeywords.hidden = !firstIsBrand;
        if (introCopy)  introCopy.hidden  = firstIsBrand;
        if (introCta) introCta.hidden = true;
        introKicker.textContent = '';
        introBody.textContent = '';
        captionElement.textContent = first.caption;

        // 初始化六边形尺寸（SVG 自带宽高比，无需 JS 干预）
        // initHexagonSizing();

        window.addEventListener('scroll', handleScroll, { passive: true });

        // 初始执行一次滚动处理以设置正确的初始状态
        setTimeout(function () {
            window.scrollTo(0, 0);
            handleScroll();
        }, 50);

        // 初始化左侧抽屉
        initNavDrawer();

        // 初始化产品按钮下拉
        initNavDropdown();

        // 初始化导航栏颜色采样
        initNavColorSampling();

    }

    init();

})();